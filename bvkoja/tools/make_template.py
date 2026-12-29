#!/usr/bin/env python3
"""Прави шаблона за чужбина от българската страница „Кошер“ (zdravets/src/pages/koja.html).

  python3 bvkoja/tools/make_template.py

Пише bvkoja/template.html (текстовете са {{t001}}…, настройките са {{cfg:…}}) и bvkoja/texts/bg.json
(българският текст на всеки ключ – само за справка при превода). Пуска се само когато българската
страница е променена по подредба; преводите са в bvkoja/texts/<език>.json.

Какво се маха за чужбина: телефонът (лентата горе, бутоните, долната лента), блокът за отзиви,
коледната украса и „Безплатна доставка до офис“ при 4 туби (прагът в магазините там е по-висок от цената на пакета)."""
import json, re, pathlib
from bs4 import BeautifulSoup, NavigableString, Comment

ROOT = pathlib.Path(__file__).resolve().parents[2]
raw = (ROOT / "zdravets/src/pages/koja.html").read_text(encoding="utf8")
soup = BeautifulSoup(raw, "html.parser")
for c in soup.find_all(string=lambda s: isinstance(s, Comment)):
    c.extract()

# ---- подредба за чужбина ----
for a in soup.select("a.kj-btn--call"):
    a.decompose()
for box in soup.select(".kj-btns"):
    box["class"] = box.get("class", []) + ["kj-btns--one"]
bar = soup.select_one(".kj-bar")
bar["class"] = bar.get("class", []) + ["kj-bar--one"]
call = soup.select_one(".kj-call a")
call["href"] = "#kj-oferti"
call.clear()
call.append("{{strip}}")
soup.select_one("section[data-kj-reviews]").decompose()
for s in soup.select("[data-kj-xmas], .kj-pick__perks .kj-ship"):
    s.decompose()
soup.find("link", rel="stylesheet").decompose()   # шрифтовете ги слага build-ът
soup.select_one(".kj-trust li b").string = "{{trust1}}"   # „3 500+ поръчки“ е число на Здравец Натура – в чужбина е друго каре

# пакетите: ключове p1–p4 (1–4 туби); „Купи“ води към страницата за поръчка с избрания пакет (?p=1…4, виж landing/bvkoja/kasa.js)
PACK = {"skin1": "p1", "skin2": "p2", "kj3": "p3", "kj4": "p4"}
for inp in soup.select('input[name="kj-pack"]'):
    k = PACK[inp["value"]]
    inp["value"] = k
    inp["data-kj-to"] = "{{cfg:url_order}}?p=%s" % k[1]
for img in soup.select("[data-kj-shot]"):
    k = PACK[img["data-kj-shot"]]
    img["data-kj-shot"] = k
    img["src"] = "{{cfg:img_%s}}" % k
buys = soup.select("[data-kj-buy]")
assert len(buys) == 2, "бутоните „Купи“ са под пакетите и в долната лента"
for buy in buys:
    del buy["data-pack"]; del buy["data-pack-to"]
soup.select_one(".kj-gift img")["src"] = "{{cfg:img_gift}}"
video = soup.select_one("video[data-kj-video]")
video["poster"] = "{{cfg:hero_poster}}"
video.find("source")["src"] = "{{cfg:hero_mp4}}"

# ---- текстовете ----
HAS_TEXT = re.compile(r"[^\W\d_]|€")
ATTRS = ["alt", "aria-label", "data-kj-name", "data-kj-label", "data-kj-sub", "data-kj-price"]
texts, n = {}, 0

def key(value):
    global n
    n += 1
    k = "t%03d" % n
    texts[k] = value
    return k

def walk(el):
    for a in ATTRS:
        v = el.get(a)
        if v and HAS_TEXT.search(v) and not v.startswith("{{"):
            el[a] = "{{%s}}" % key(v)
    direct = [c for c in el.children if isinstance(c, NavigableString) and HAS_TEXT.search(str(c)) and not str(c).strip().startswith("{{")]
    if direct:
        # атрибутите на вложените елементи (напр. alt) първо
        for sub in el.find_all(True):
            for a in ATTRS:
                v = sub.get(a)
                if v and HAS_TEXT.search(v) and not v.startswith("{{"):
                    sub[a] = "{{%s}}" % key(v)
        k = key(el.decode_contents(formatter="minimal").strip())
        el.clear()
        el.append("{{%s}}" % k)
        return
    for c in list(el.find_all(True, recursive=False)):
        walk(c)

root = soup.select_one(".kj")
walk(root)

out = root.decode(formatter="minimal")
(ROOT / "bvkoja/template.html").write_text(out + "\n", encoding="utf8")
(ROOT / "bvkoja/texts/bg.json").write_text(json.dumps(texts, ensure_ascii=False, indent=1) + "\n", encoding="utf8")
print(len(texts), "текста;", len(out), "знака в шаблона")
