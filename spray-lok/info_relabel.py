"""Localize the spray infographic (1400x930): 4 ingredient cards + bottle label.

Usage: python3 info_relabel.py <src.webp> <out.webp> <lang>
"""
import sys
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, __file__.rsplit("/", 1)[0])
from relabel import fit_font, draw_center, draw_title  # noqa: E402

MONT = "/usr/share/fonts/truetype/google-fonts/ofl/montserrat/Montserrat[wght].ttf"
OPEN = "/usr/share/fonts/truetype/google-fonts/ofl/opensans/OpenSans[wdth,wght].ttf"

TX = {
    "sl": {
        "cards": [
            ("Čebelji strup", "Močna aktivna sestavina za udobje v sklepih in mišicah. Pomaga zmanjšati napetost in spodbuja sprostitev."),
            ("Arnika", "Pomaga pomiriti obremenjena in občutljiva mesta. Primerna po gibanju in fizičnem naporu."),
            ("Mentol", "Prijetno hladi ter prinaša hitro osvežitev in udobje točno tam, kjer ga potrebuješ."),
            ("MSM", "Podpira lahkotnost in svobodo gibanja. Pogosto uporabljena sestavina za udobje sklepov."),
        ],
        "b1": "PRŠILO", "b2": "ZA SKLEPE", "b3": "S ČEBELJIM STRUPOM",
        "chk": ["Hitro se vpije", "Nemastna formula", "Udobje pri gibanju"],
    },
    "hu": {
        "cards": [
            ("Méhméreg", "Erős hatóanyag az ízületek és az izmok kényelméért. Segít oldani a feszültséget és támogatja az ellazulást."),
            ("Árnika", "Segít megnyugtatni az igénybe vett, érzékeny területeket. Ideális mozgás és fizikai terhelés után."),
            ("Mentol", "Kellemesen hűsít, gyors felfrissülést és kényelmet ad pontosan ott, ahol szükséged van rá."),
            ("MSM", "Támogatja a könnyed, szabad mozgást. Gyakran használt összetevő az ízületi kényelemért."),
        ],
        "b1": "SPRAY", "b2": "ÍZÜLETEKRE", "b3": "MÉHMÉREGGEL",
        "chk": ["Gyorsan felszívódik", "Nem zsíros formula", "Kényelem mozgás közben"],
    },
}

# (cx, title_box, para_box)  boxes: x0,y0,x1,y1
CARDS = [
    (283, (190, 222, 376, 266), (155, 281, 412, 388)),
    (1118, (1040, 226, 1196, 263), (990, 285, 1246, 370)),
    (281, (200, 661, 360, 697), (160, 710, 405, 813)),
    (1119, (1060, 663, 1180, 698), (992, 715, 1246, 800)),
]


def vfont(path, size, axes):
    f = ImageFont.truetype(path, size)
    f.set_variation_by_axes(axes)
    return f


def wrap(text, f, maxw):
    words, lines, cur = text.split(), [], ""
    for w in words:
        t = (cur + " " + w).strip()
        if f.getlength(t) <= maxw:
            cur = t
        else:
            lines.append(cur)
            cur = w
    if cur:
        lines.append(cur)
    return lines


def mask_dark(arr, box, thr=150):
    x0, y0, x1, y1 = box
    sub = arr[y0:y1, x0:x1].astype(int)
    lum = 0.299 * sub[..., 0] + 0.587 * sub[..., 1] + 0.114 * sub[..., 2]
    m = np.zeros(arr.shape[:2], np.uint8)
    m[y0:y1, x0:x1] = (lum < thr).astype(np.uint8) * 255
    return m


def mask_title(arr, box):
    x0, y0, x1, y1 = box
    sub = arr[y0:y1, x0:x1].astype(int)
    lum = 0.299 * sub[..., 0] + 0.587 * sub[..., 1] + 0.114 * sub[..., 2]
    orange = (sub[..., 0] > 180) & (sub[..., 2] < 120) & (sub[..., 0] - sub[..., 2] > 90)
    m = np.zeros(arr.shape[:2], np.uint8)
    m[y0:y1, x0:x1] = ((lum < 150) | orange).astype(np.uint8) * 255
    return m


def main(src, out, lang):
    T = TX[lang]
    im = Image.open(src).convert("RGB")
    arr = np.array(im)
    mask = np.zeros(arr.shape[:2], np.uint8)
    for cx, tb, pb in CARDS:
        mask |= mask_dark(arr, tb, 205)
        mask |= mask_dark(arr, pb, 222)
    # bottle label
    mask |= mask_dark(arr, (650, 413, 745, 440))
    mask |= mask_title(arr, (596, 442, 806, 489))
    mask |= mask_dark(arr, (606, 489, 792, 514))
    mask |= mask_dark(arr, (619, 528, 790, 600))
    mask = cv2.dilate(mask, np.ones((3, 3), np.uint8), 3)
    bgr = cv2.inpaint(cv2.cvtColor(arr, cv2.COLOR_RGB2BGR), mask, 5, cv2.INPAINT_TELEA)
    im = Image.fromarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
    d = ImageDraw.Draw(im)

    title_col = (38, 24, 14)
    para_col = (52, 40, 30)
    for (cx, tb, pb), (title, para) in zip(CARDS, T["cards"]):
        # title: cap height ~ 25px, baseline at tb bottom-4
        ft = vfont(MONT, 32, [700])
        while ft.getlength(title) > 230 and ft.size > 22:
            ft = vfont(MONT, ft.size - 1, [700])
        tw = ft.getlength(title)
        d.text((cx - tw / 2, tb[3] - 5), title, font=ft, fill=title_col, anchor="ls")
        # paragraph: try 19px, shrink until <= 4 lines and fits height
        size = 19
        while True:
            fp = vfont(OPEN, size, [400, 100])
            lines = wrap(para, fp, pb[2] - pb[0] - 14)
            pitch = int(size * 1.36)
            if len(lines) * pitch <= (pb[3] - pb[1]) + 4 or size <= 14:
                break
            size -= 1
        y = pb[1] + size  # first baseline
        for ln in lines:
            lw = fp.getlength(ln)
            d.text((cx - lw / 2, y), ln, font=fp, fill=para_col, anchor="ls")
            y += pitch

    # bottle label (centre x ~ 700)
    o = arr[450:483, 605:800].reshape(-1, 3).astype(int)
    o = o[(o[:, 0] > 180) & (o[:, 2] < 120)]
    o_top = tuple(int(v) for v in np.percentile(o, 85, axis=0))
    o_bot = tuple(int(v) for v in np.percentile(o, 25, axis=0))
    dark = (40, 22, 12)
    f1 = fit_font(T["b1"], 140, 18, 700, 90)
    draw_center(im, T["b1"], f1, 698, 436, dark)
    f2 = fit_font(T["b2"], 200, 34, 800, 92)
    draw_title(im, T["b2"], f2, 700, 484, o_top, o_bot, (74, 40, 14), 2)
    f3 = fit_font(T["b3"], 180, 17, 700, 92)
    draw_center(im, T["b3"], f3, 698, 510, dark)
    fc = None
    for line in T["chk"]:
        f = fit_font(line, 162, 13, 400, 100)
        fc = f if fc is None or f.size < fc.size else fc
    for line, base in zip(T["chk"], (546, 570, 594)):
        d.text((623, base), line, font=fc, fill=dark, anchor="ls")
    im.save(out, quality=90)
    print("ok", out)


if __name__ == "__main__":
    main(*sys.argv[1:4])
