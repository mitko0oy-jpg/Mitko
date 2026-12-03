"""Turn the same BeeVenom page in several languages (live ConvertBuilder pages, one Code element each)
into one template + a texts file.

  python3 beevenom/tools/extract.py <product> sk=<url> sl=<url> hu=<url>

Writes beevenom/src/<product>/template.html and texts.json. The template has {{tNNN}} for every
piece that differs between the languages and {{lang}} where only the language code differs
(e.g. image names bvkrem-sk-24.webp). The first language is the reference for the template.
The script stops if the rebuilt pages are not the same as the live ones (whitespace aside).
"""
import json, os, re, sys, urllib.request, gzip

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (BeeVenom extract)", "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = r.read()
        if r.headers.get("Content-Encoding") == "gzip":
            data = gzip.decompress(data)
    return data.decode("utf-8")


def code_doc(page):
    """The full HTML document stored in the page's single Code element."""
    a = page.find('<div class="code-widget-content')
    if a < 0:
        raise SystemExit("no Code element on the page")
    a = page.find(">", a) + 1
    s = page.find("<!DOCTYPE", a)
    e = page.find("</html>", s)
    if s < 0 or e < 0:
        raise SystemExit("the Code element is not a full HTML document")
    return page[s:e + len("</html>")]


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
    n = {len(v) for v in lines.values()}
    if len(n) != 1:
        raise SystemExit(f"the languages have different line counts: { {k: len(v) for k, v in lines.items()} }")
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

    for i in range(len(lines[ref])):
        row = {k: lines[k][i] for k in langs}
        if len(set(row.values())) == 1 or len({v.strip() for v in row.values()}) == 1:
            tpl.append(row[ref])
            continue
        toks = {k: tokens(v) for k, v in row.items()}
        if len({len(t) for t in toks.values()}) != 1:
            tpl.append(key(row))
            continue
        out = []
        for j in range(len(toks[ref])):
            vals = {k: toks[k][j] for k in langs}
            out.append(vals[ref] if len(set(vals.values())) == 1 else key(vals))
        tpl.append("".join(out))
    template = "\n".join(tpl)

    def render(lang):
        s = template.replace("{{lang}}", lang)
        return re.sub(r"\{\{(t\d{3})\}\}", lambda m: texts[m.group(1)][lang], s)

    for k in langs:
        a = [x.strip() for x in render(k).split("\n")]
        b = [x.strip() for x in docs[k].split("\n")]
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
