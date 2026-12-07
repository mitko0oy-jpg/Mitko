"""Adds a new language column to beevenom/src/gel/texts.json from a translation of the Czech column.

The Czech column (cs) is the source: it has one price per offer (no Black Friday split) and relative
checkout links. A translator gets the cs texts with the prices left in Czech crowns ("449&nbsp;Kč");
this script swaps every crown amount for the local price, fills the number-only keys (data attributes,
JavaScript), takes the photos from the Slovak column (the Czech ones have Czech captions) and writes
the column.

Usage:
  python3 beevenom/tools/new_lang.py <lang> <translation.json> <currency>
    lang         html lang code and column name, e.g. pl
    translation  {"t003": "<translated text>", ...} – the keys a translator got (see --source)
    currency     eur | pln | ron   (prices below)
  python3 beevenom/tools/new_lang.py --source <out.json>
    writes the keys and Czech texts a translator needs
  python3 beevenom/tools/new_lang.py --media <lang> <commit>
    once landing/beevenom-<lang>/media/ holds photos with the labels in that language (same file names as
    landing/beevenom-cs/media/) and is pushed in <commit>: the column takes them instead of the Slovak ones
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TEXTS = ROOT / "beevenom/src/gel/texts.json"

# Prices per currency. P1/P2/P3/P5 are the packs (1, 1+1, 2+1, 3+2 tubes). The struck prices are 2, 3
# and 5 single tubes; the percentages in the template (−10/−44/−55/−67 %) must match them.
# HERB/TIB/SPRAY are the add-ons (TIBBF/SPRAYBF only show during Black Friday), GIFT is the value of the
# 8 patches given with packs 2 and 3, SHIP the delivery, FREE the order total with free delivery.
PRICES = {
    "eur": dict(sym="€", code="EUR", P1=17.90, P2=19.90, P3=23.90, P5=29.90, GIFT=7.90, HERB=4.90, TIB=3.90,
                TIBBF=2.90, SPRAY=12.90, SPRAYBF=9.90, SPRAYX=24.90, SHIP=4.50, FREE=39.90),
    "pln": dict(sym="zł", code="PLN", P1=79.90, P2=89.90, P3=107.90, P5=129.90, GIFT=34.90, HERB=20.90, TIB=16.90,
                TIBBF=12.90, SPRAY=54.90, SPRAYBF=42.90, SPRAYX=104.90, SHIP=19.90, FREE=169.90),
    "ron": dict(sym="lei", code="RON", P1=89.90, P2=99.90, P3=119.90, P5=149.90, GIFT=39.90, HERB=24.90, TIB=18.90,
                TIBBF=14.90, SPRAY=64.90, SPRAYBF=49.90, SPRAYX=124.90, SHIP=22.90, FREE=199.90),
}


def concepts(p):
    """Every amount the page shows, by meaning."""
    c = dict(p)
    c.update(P1x2=2 * p["P1"], P1x3=3 * p["P1"], P1x5=5 * p["P1"],
             T2=p["P2"] / 2, T3=p["P3"] / 3, T5=p["P5"] / 5,  # price per tube
             D1=p["P1"] / 40, D2=p["P2"] / 80, D3=p["P3"] / 120, D5=p["P5"] / 200,  # per dose (40 doses a tube)
             SAVE3=3 * p["P1"] - p["P3"], SAVE5=5 * p["P1"] - p["P5"], TOTAL=p["P3"] + p["SHIP"])
    return c


# The Czech amounts and what they stand for (CZK prices: README "Чехия").
CZK = {"449": "P1", "499": "P2", "898": "P1x2", "599": "P3", "1347": "P1x3", "250": "T2", "200": "T3", "150": "T5",
       "749": "P5", "2245": "P1x5", "199": "GIFT", "129": "HERB", "97": "TIB", "75": "TIBBF", "339": "SPRAY",
       "259": "SPRAYBF", "119": "SHIP", "999": "FREE", "718": "TOTAL", "748": "SAVE3", "1496": "SAVE5",
       "11,20": "D1", "6,20": "D2", "4,99": "D3", "3,75": "D5"}
KEY_CONCEPT = {"t161": "SPRAYX"}  # 749 Kč here is the spray's struck price, not pack 3
# keys that hold a bare number (data attributes and JavaScript)
NUMBER_KEYS = {"t088": "P1", "t089": "P2", "t096": "P2", "t104": "P3", "t105": "P3", "t122": "P5", "t137": "HERB",
               "t138": "TIB", "t147": "TIBBF", "t156": "SPRAY", "t157": "SPRAYBF", "t097": "P1x2", "t106": "P1x3",
               "t123": "P1x5"}
# keys the translator never sees: code, styles, numbers – the Slovak ones apply (Slovak photos)
FROM_SK = {"t001", "t008", "t010", "t012", "t023", "t034", "t036", "t037", "t038", "t039", "t041", "t043", "t044",
           "t112", "t163", "t167", "t200", "t211", "t212", "t240", "t241", "t242", "t258", "t279", "t294", "t306",
           "t324", "t509", "t510", "t511", "t512", "t513"}
FROM_CS = {"t079"}
PRICE_KEYS = {"t076", "t077", "t078", "t093", "t094", "t101", "t102", "t110", "t116", "t117", "t118", "t126", "t131",
              "t132", "t133", "t142", "t143", "t144", "t145", "t150", "t151", "t160", "t161", "t162", "t516"}
SPECIAL = {"t002", "t498", "t499", "t500", "t501", "t514"} | set(NUMBER_KEYS)

AMT = re.compile(r"(\+&nbsp;|\+ )?(\d{1,3}(?:&nbsp;\d{3})*(?:,\d{2})?)(&nbsp;|\s|\xa0)Kč")
CS_MEDIA = re.compile(r"https://cdn\.jsdelivr\.net/gh/mitko0oy-jpg/Mitko@[0-9a-f]{40}/landing/beevenom-cs/media/[\w./-]+")


def money(v, sym, sep="&nbsp;"):
    return f"{v:.2f}".replace(".", ",") + sep + sym


def local_prices(text, key, c, sym):
    def sub(m):
        amount = m.group(2).replace("&nbsp;", "")
        name = KEY_CONCEPT.get(key) or CZK.get(amount)
        if not name:
            raise SystemExit(f"{key}: unknown Czech amount {m.group(0)!r}")
        return (m.group(1) or "") + money(c[name], sym, m.group(3))
    return AMT.sub(sub, text)


def slovak_photos(text, cs, sk):
    """The Czech photos and clips have Czech captions: take the Slovak ones, link by link in the same order."""
    if not CS_MEDIA.search(text):
        return text
    url = re.compile(r"https://[^\"'\s)]+")
    cs_urls, sk_urls = url.findall(cs), url.findall(sk)
    if len(cs_urls) != len(sk_urls):
        raise SystemExit(f"cannot match the Czech photos with the Slovak ones in {cs[:60]!r}")
    for a, b in zip(cs_urls, sk_urls):
        if CS_MEDIA.fullmatch(a):
            text = text.replace(a, b)
    return text


def own_photos(t, lang, commit):
    """Point the column at landing/beevenom-<lang>/media/<file> wherever the Czech column has that file."""
    folder = ROOT / f"landing/beevenom-{lang}/media"
    base = f"https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@{commit}/landing/beevenom-{lang}/media/"
    url = re.compile(r"https://[^\"'\s)]+")
    used = set()
    for k, v in t.items():
        cs, mine = v["cs"], v[lang]
        cs_urls = url.findall(cs)
        if not any(CS_MEDIA.fullmatch(u) for u in cs_urls):
            continue
        if len(cs_urls) != len(url.findall(mine)):
            raise SystemExit(f"{lang}: {k} has other links than the Czech column")
        it = iter(cs_urls)

        def sub(m):
            a = next(it)
            if not CS_MEDIA.fullmatch(a):
                return m.group(0)
            rel = a.split("/landing/beevenom-cs/media/", 1)[1]
            if not (folder / rel).is_file():
                return m.group(0)  # not made for this language (e.g. the add-ons): stays as it is
            used.add(rel)
            return base + rel
        v[lang] = url.sub(sub, mine)
    missing = sorted(p.name for p in folder.iterdir() if p.name not in used)
    if missing:
        raise SystemExit(f"{lang}: files the page does not use: {missing}")
    return len(used)


def source_keys(t):
    return [k for k in t if k not in FROM_SK | FROM_CS | PRICE_KEYS | SPECIAL]


def build(t, lang, tr, cur):
    p = PRICES[cur]
    c = concepts(p)
    sym = p["sym"]
    col = {}
    for k, v in t.items():
        sk, cs = v["sk"], v["cs"]
        if k in FROM_SK:
            col[k] = sk
        elif k in FROM_CS:
            col[k] = cs
        elif k in NUMBER_KEYS:
            col[k] = f"{c[NUMBER_KEYS[k]]:.2f}"
        elif k == "t002":
            col[k] = cs.replace('lang="cs"', f'lang="{lang}"')
        elif k in ("t498", "t501"):
            col[k] = sk.replace("€", sym)  # v.toFixed(2) with a comma, then the symbol
        elif k == "t499":
            col[k] = re.sub(r"4\.50", f"{p['SHIP']:.2f}", sk)
        elif k == "t500":
            col[k] = re.sub(r"39\.90", f"{p['FREE']:.2f}", sk)
        elif k == "t514":
            col[k] = str(round((1 - p["SPRAY"] / p["SPRAYX"]) * 100))
        elif k in PRICE_KEYS:
            col[k] = local_prices(cs, k, c, sym)
        else:
            if k not in tr:
                raise SystemExit(f"{lang}: the translation has no {k}")
            s = tr[k]
            if re.fullmatch(r"(https?://|/|mailto:)\S*", cs):
                s = cs  # links stay as in the Czech column (relative checkout links)
            s = local_prices(s, k, c, sym)
            s = slovak_photos(s, cs, sk)
            if k == "t011":
                s = s.replace('"priceCurrency": "CZK"', f'"priceCurrency": "{p["code"]}"')
                s = s.replace('"lowPrice": "449"', f'"lowPrice": "{p["P1"]:.2f}"')
                s = s.replace('"highPrice": "749"', f'"highPrice": "{p["P5"]:.2f}"')
            col[k] = s
        if "Kč" in col[k] or CS_MEDIA.search(col[k]):
            raise SystemExit(f"{lang}: {k} still has Czech prices or photos")
    return col


def main():
    t = json.loads(TEXTS.read_text(encoding="utf-8"))
    if sys.argv[1] == "--source":
        Path(sys.argv[2]).write_text(json.dumps({k: t[k]["cs"] for k in source_keys(t)}, ensure_ascii=False, indent=1),
                                     encoding="utf-8")
        return
    if sys.argv[1] == "--media":
        lang, commit = sys.argv[2:4]
        n = own_photos(t, lang, commit)
        TEXTS.write_text(json.dumps(t, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"{lang}: {n} photos and clips from landing/beevenom-{lang}/media")
        return
    lang, tr_file, cur = sys.argv[1:4]
    tr = json.loads(Path(tr_file).read_text(encoding="utf-8"))
    col = build(t, lang, tr, cur)
    for k in t:
        t[k][lang] = col[k]
    TEXTS.write_text(json.dumps(t, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{lang}: {len(col)} texts, prices in {cur}")


if __name__ == "__main__":
    main()
