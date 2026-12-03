"""Replace the Slovak label text on the BeeVenom spray bottle image with another language.

Usage: python3 relabel.py <src.webp> <out.webp> <lang>
Coordinates are for the 900x1125 front shot (upsell-spray/sk/images/spray.webp).
"""
import sys
import numpy as np
import cv2
from PIL import Image, ImageDraw, ImageFont

ROBOTO = "/usr/share/fonts/truetype/google-fonts/ofl/roboto/Roboto[wdth,wght].ttf"

TEXT = {
    "sl": {
        "l1": "PRŠILO",
        "l2": "ZA SKLEPE",
        "l3": "S ČEBELJIM STRUPOM",
        "c": ["Hladilni občutek", "Za sklepe in mišice", "Podpira gibljivost sklepov"],
        "net": "Neto vsebina:",
    },
    "hu": {
        "l1": "SPRAY",
        "l2": "ÍZÜLETEKRE",
        "l3": "MÉHMÉREGGEL",
        "c": ["Hűsítő érzés", "Ízületekre és izmokra", "Segíti a mozgékonyságot"],
        "net": "Nettó térfogat:",
    },
}


def font(size, wght, wdth):
    f = ImageFont.truetype(ROBOTO, size)
    f.set_variation_by_axes([wght, wdth])
    return f


def fit_font(text, max_w, cap_h, wght, wdth_max=100, wdth_min=75):
    """Pick a size whose cap height matches cap_h, then narrow width / shrink to fit max_w."""
    # cap height of Roboto ~0.711 em
    size = max(8, int(round(cap_h / 0.711)))
    wdth = wdth_max
    while True:
        f = font(size, wght, wdth)
        w = f.getbbox(text)[2] - f.getbbox(text)[0]
        if w <= max_w:
            return f
        if wdth > wdth_min:
            wdth = max(wdth_min, wdth - 5)
        else:
            size -= 1
            if size < 8:
                return f


def erase(img_bgr, mask, radius=4):
    return cv2.inpaint(img_bgr, mask, radius, cv2.INPAINT_TELEA)


def text_mask(arr, box, kind):
    x0, y0, x1, y1 = box
    sub = arr[y0:y1, x0:x1].astype(int)
    lum = 0.299 * sub[..., 0] + 0.587 * sub[..., 1] + 0.114 * sub[..., 2]
    if kind == "dark":
        m = lum < 150
    else:  # orange title with dark outline
        orange = (sub[..., 0] > 180) & (sub[..., 2] < 120) & (sub[..., 0] - sub[..., 2] > 90)
        m = (lum < 150) | orange
    full = np.zeros(arr.shape[:2], np.uint8)
    full[y0:y1, x0:x1] = m.astype(np.uint8) * 255
    return full


def draw_center(img, text, f, cx, base_y, fill):
    d = ImageDraw.Draw(img)
    bb = f.getbbox(text)
    w = bb[2] - bb[0]
    d.text((cx - w / 2 - bb[0], base_y), text, font=f, fill=fill, anchor="ls")


def draw_title(img, text, f, cx, base_y, top_rgb, bot_rgb, stroke_rgb, stroke=2):
    W, H = img.size
    bb = f.getbbox(text)
    w = bb[2] - bb[0]
    x = cx - w / 2 - bb[0]
    # outline layer
    d = ImageDraw.Draw(img)
    d.text((x, base_y), text, font=f, fill=stroke_rgb, anchor="ls", stroke_width=stroke, stroke_fill=stroke_rgb)
    # gradient fill via mask
    m = Image.new("L", (W, H), 0)
    ImageDraw.Draw(m).text((x, base_y), text, font=f, fill=255, anchor="ls")
    ys = np.where(np.array(m).max(1) > 0)[0]
    top, bot = ys.min(), ys.max()
    grad = np.zeros((H, W, 3), np.uint8)
    for y in range(top, bot + 1):
        t = (y - top) / max(1, bot - top)
        grad[y, :] = [int(top_rgb[i] * (1 - t) + bot_rgb[i] * t) for i in range(3)]
    img.paste(Image.fromarray(grad), (0, 0), m)


def main(src, out, lang):
    T = TEXT[lang]
    im = Image.open(src).convert("RGB")
    arr = np.array(im)
    # sample colours from the original
    dark_px = arr[492:512, 405:488].reshape(-1, 3)
    dark_px = dark_px[(dark_px.sum(1)) < 250]
    dark = tuple(int(v) for v in np.median(dark_px, 0)) if len(dark_px) else (45, 30, 20)
    o = arr[527:558, 345:557].reshape(-1, 3).astype(int)
    o = o[(o[:, 0] > 180) & (o[:, 2] < 120)]
    o_top = tuple(int(v) for v in np.percentile(o, 85, axis=0))
    o_bot = tuple(int(v) for v in np.percentile(o, 25, axis=0))

    boxes = {
        "l1": (395, 488, 500, 516, "dark"),
        "l2": (336, 512, 566, 566, "title"),
        "l3": (336, 566, 566, 598, "dark"),
        "c0": (364, 610, 580, 636, "dark"),
        "c1": (364, 635, 580, 660, "dark"),
        "c2": (364, 659, 580, 686, "dark"),
        "net": (390, 1022, 515, 1044, "dark"),
    }
    mask = np.zeros(arr.shape[:2], np.uint8)
    for k, (x0, y0, x1, y1, kind) in boxes.items():
        mask |= text_mask(arr, (x0, y0, x1, y1), kind)
    mask = cv2.dilate(mask, np.ones((3, 3), np.uint8), 2)
    bgr = cv2.cvtColor(arr, cv2.COLOR_RGB2BGR)
    bgr = erase(bgr, mask, 5)
    im = Image.fromarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))

    cx = 450
    # line 1 (small caps label), baseline ~512
    f1 = fit_font(T["l1"], 150, 20, 700, 90)
    draw_center(im, T["l1"], f1, cx, 512, dark)
    # line 2 big title, baseline ~560, max width 215
    f2 = fit_font(T["l2"], 214, 35, 800, 92)
    draw_title(im, T["l2"], f2, cx, 560, o_top, o_bot, (74, 40, 14), 2)
    # line 3, baseline ~593, max width 214
    f3 = fit_font(T["l3"], 214, 20, 700, 92)
    draw_center(im, T["l3"], f3, cx, 593, dark)
    # checklist (left aligned at x=368), baselines 632, 656, 681
    d = ImageDraw.Draw(im)
    fc = None
    for line in T["c"]:
        f = fit_font(line, 205, 15, 400, 100)
        fc = f if fc is None or f.size < fc.size else fc
    for line, base in zip(T["c"], (632, 656, 681)):
        d.text((368, base), line, font=fc, fill=dark, anchor="ls")
    # net content label
    fn = fit_font(T["net"], 170, 17, 700, 95)
    draw_center(im, T["net"], fn, 451, 1042, (20, 14, 10))
    im.save(out, quality=92)
    print("ok", out, "dark", dark, "orange", o_top, o_bot)


if __name__ == "__main__":
    main(*sys.argv[1:4])
