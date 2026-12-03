"""Turn the same BeeVenom page in several languages (live ConvertBuilder pages, one Code element each)
into one template + a texts file.

  python3 beevenom/tools/extract.py <product> sk=<url> sl=<url> hu=<url>

Writes beevenom/src/<product>/template.html and texts.json. The template has {{tNNN}} for every
piece that differs between the languages and {{lang}} where only the language code differs
(e.g. image names bvkrem-sk-24.webp). The first language is the reference for the template.
The script stops if the rebuilt pages are not the same as the live ones (whitespace aside).
"""
import difflib, gzip, json, os, re, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (BeeVenom extract)", "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
        if r.headers.get("Content-Encoding") == "gzip":
            data = gzip.decompress(data)
    return data.decode("utf-8")


def code_doc(page):
    """The full HTML document in the page's biggest Code / Code Pro element, with the page's own CSS
    (Code Pro puts its CSS tab in the page head) in front of it as a <style data-bv="page-css">."""
    docs = []
    for m in re.finditer(r'<div class="(code-widget-content|code-pro-content)[^"]*">', page):
        s = re.compile(r"<!doctype", re.I).search(page, m.end())
        if not s:
            continue
        e = page.find("</html>", s.start())
        docs.append(page[s.start():e + len("</html>")])
    if not docs:
        raise SystemExit("no Code element with a full HTML document on the page")
    doc = max(docs, key=len)
    g = page.find('id="global-styles"')
    head_end = page.find("</head>")
    css = ""
    if 0 < g < head_end:
        m = re.compile(r'<style type="text/css">(.*?)</style>', re.S).search(page, page.find("</style>", g), head_end)
        if m and m.group(1).strip():
            css = '<style data-bv="page-css">' + m.group(1) + "</style>\n"
    return css + doc


def tokens(line):
    out = []
    for p in re.split(r"(<[^>]*>)", line):
        if p.startswith("<"):
            out += [x for x in re.split(r'("[^"]*")', p) if x != ""]
        elif p != "":
            out.append(p)
    return out


def main():
    product = sys.argv[1]
    pairs = [a.split("=", 1) for a in sys.argv[2:]]
    langs = [k for k, _ in pairs]
    docs = {}
    for k, src in pairs:
        docs[k] = code_doc(fetch(src) if src.startswith("http") else open(src, encoding="utf-8").read())
    lines = {k: docs[k].split("\n") for k in langs}
    ref = langs[0]
    texts, tpl = {}, []
    seq = [0]
    seen = {}

    def key(vals):
        # an attribute value: the quotes stay in the template, only the text inside goes to texts.json
        if all(len(v) >= 2 and v[0] == '"' and v[-1] == '"' for v in vals.values()):
            return '"' + key({k: v[1:-1] for k, v in vals.items()}) + '"'
        # only the language code differs: lang="sk", bvkrem-sk-24.webp / -sl- / -hu-
        if all(vals[k] == k for k in langs):
            return "{{lang}}"
        norm = {vals[k].replace(f"-{k}-", "-{{lang}}-").replace(f"/{k}/", "/{{lang}}/") for k in langs}
        if len(norm) == 1:
            v = norm.pop()
            if "{{lang}}" in v:
                return v
        sig = tuple(vals[l] for l in langs)
        if sig not in seen:
            seq[0] += 1
            seen[sig] = f"t{seq[0]:03d}"
            texts[seen[sig]] = {l: vals[l] for l in langs}
        return "{{" + seen[sig] + "}}"

    def line(row):
        if len(set(row.values())) == 1 or len({v.strip() for v in row.values()}) == 1:
            return row[ref]
        toks = {k: tokens(v) for k, v in row.items()}
        if len({len(t) for t in toks.values()}) != 1:
            return key(row)
        out = []
        for j in range(len(toks[ref])):
            vals = {k: toks[k][j] for k in langs}
            out.append(vals[ref] if len(set(vals.values())) == 1 else key(vals))
        return "".join(out)

    # lines that are the same in every language anchor the template; what lies between two anchors is
    # compared line by line when every language has as many lines there, otherwise it is one text
    maps = {}
    for k in langs[1:]:
        sm = difflib.SequenceMatcher(None, lines[ref], lines[k], autojunk=False)
        maps[k] = {a + t: b + t for a, b, size in sm.get_matching_blocks() for t in range(size)}
    anchors = [i for i in range(len(lines[ref])) if all(i in maps[k] for k in langs[1:])]
    prev = {k: -1 for k in langs}
    for i in anchors + [None]:
        cur = {k: (len(lines[k]) if i is None else (i if k == ref else maps[k][i])) for k in langs}
        gap = {k: lines[k][prev[k] + 1:cur[k]] for k in langs}
        if len({len(g) for g in gap.values()}) == 1:
            for j in range(len(gap[ref])):
                tpl.append(line({k: gap[k][j] for k in langs}))
        else:
            tpl.append(key({k: "\n".join(g) for k, g in gap.items()}))
        if i is not None:
            tpl.append(lines[ref][i])
        prev = cur
    template = "\n".join(tpl)

    def render(lang):
        s = template.replace("{{lang}}", lang)
        return re.sub(r"\{\{(t\d{3})\}\}", lambda m: texts[m.group(1)][lang], s)

    for k in langs:
        a = [x.strip() for x in render(k).split("\n") if x.strip()]
        b = [x.strip() for x in docs[k].split("\n") if x.strip()]
        if a != b:
            bad = next(i for i in range(len(a)) if a[i] != b[i])
            raise SystemExit(f"{k}: line {bad + 1} differs after rebuilding")
    d = os.path.join(ROOT, "beevenom", "src", product)
    os.makedirs(d, exist_ok=True)
    open(os.path.join(d, "template.html"), "w", encoding="utf-8").write(template + "\n")
    with open(os.path.join(d, "texts.json"), "w", encoding="utf-8") as f:
        json.dump(texts, f, ensure_ascii=False, indent=1)
        f.write("\n")
    print(f"{product}: {len(tpl)} lines, {len(texts)} texts, languages {', '.join(langs)} – rebuilt pages match the live ones")


if __name__ == "__main__":
    main()
