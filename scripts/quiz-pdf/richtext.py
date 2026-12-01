"""Малък двигател за текст с дроби, степени и резервен шрифт за математически знаци (ReportLab).

Маркировка: {числител/знаменател} – дроб; ^{…} – степен. Координатите са „отгоре надолу“ (y расте надолу),
а при рисуване се превръщат в PDF координати (H − y).
"""
import re
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

H = 640.0
FONT_DIR = None
MATH = 'NotoSansMath'
_cmaps = {}

FONTS = {
    'R': 'OpenSans', 'SB': 'OpenSans-SemiBold', 'B': 'OpenSans-Bold',
    'SR': 'NotoSerif', 'SBd': 'NotoSerif-Bold', 'SI': 'NotoSerif-Italic',
    'D': 'NotoSerifDisplay', MATH: MATH,
}
FILES = {
    'OpenSans': 'OpenSans_400Regular.ttf', 'OpenSans-SemiBold': 'OpenSans_600SemiBold.ttf',
    'OpenSans-Bold': 'OpenSans_700Bold.ttf', 'NotoSerif': 'NotoSerif_400Regular.ttf',
    'NotoSerif-Bold': 'NotoSerif_700Bold.ttf', 'NotoSerif-Italic': 'NotoSerif_400Regular_Italic.ttf',
    'NotoSerifDisplay': 'NotoSerifDisplay_400Regular.ttf', MATH: 'NotoSansMath_400Regular.ttf',
}


def register(font_dir):
    global FONT_DIR
    FONT_DIR = font_dir
    for name, f in FILES.items():
        pdfmetrics.registerFont(TTFont(name, f'{font_dir}/{f}'))
        _cmaps[name] = set(pdfmetrics.getFont(name).face.charToGlyph.keys())


def has(font, ch):
    return ord(ch) in _cmaps[font]


def runs(text, font):
    """Разделя текста на парчета с шрифт, който има всички знаци."""
    out = []
    cur, cur_f = '', None
    for ch in text:
        f = font if (has(font, ch) or ch in '  ') else (MATH if has(MATH, ch) else font)
        if f != cur_f and cur:
            out.append((cur, cur_f))
            cur = ''
        cur_f = f
        cur += ch
    if cur:
        out.append((cur, cur_f))
    return out


def width(text, font, size):
    return sum(pdfmetrics.stringWidth(t, f, size) for t, f in runs(text, font))


def draw_text(c, x, y, text, font, size, color=None, cs=0):
    """Рисува едноредов текст; y е базовата линия (отгоре надолу). Връща ширината."""
    if color is not None:
        c.setFillColor(color)
    x0 = x
    for t, f in runs(text, font):
        if cs:
            to = c.beginText(x, H - y)
            to.setFont(f, size)
            to.setCharSpace(cs)
            to.textOut(t)
            to.setCharSpace(0)
            c.drawText(to)
            x += pdfmetrics.stringWidth(t, f, size) + cs * len(t)
        else:
            c.setFont(f, size)
            c.drawString(x, H - y, t)
            x += pdfmetrics.stringWidth(t, f, size)
    return x - x0


# ---------------------------------------------------------------- атоми

class Atom:
    """Неделима част от реда: текст, дроб или степен."""
    __slots__ = ('kind', 'text', 'num', 'den', 'font', 'size', 'color', 'w', 'asc', 'desc')

    def __init__(self, kind, font, size, color, text='', num='', den=''):
        self.kind, self.font, self.size, self.color = kind, font, size, color
        self.text, self.num, self.den = text, num, den
        if kind == 'text':
            self.w = width(text, font, size)
            self.asc, self.desc = size * 0.76, size * 0.24
        elif kind == 'sup':
            fs = size * 0.64
            self.w = width(text, font, fs) + size * 0.04
            self.asc, self.desc = size * 0.40 + fs * 0.74, size * 0.24
        else:  # дроб
            fs = size * 0.74
            pad = size * 0.09
            self.w = max(width(num, font, fs), width(den, font, fs)) + 2 * pad + size * 0.04
            axis = size * 0.30
            self.asc = axis + size * 0.13 + fs * 0.74
            self.desc = -(axis - size * 0.12 - fs * 0.74) + fs * 0.22

    def draw(self, c, x, base):
        if self.kind == 'text':
            draw_text(c, x, base, self.text, self.font, self.size, self.color)
        elif self.kind == 'sup':
            fs = self.size * 0.64
            draw_text(c, x + self.size * 0.02, base - self.size * 0.40, self.text, self.font, fs, self.color)
        else:
            fs = self.size * 0.74
            axis = self.size * 0.30
            wn, wd = width(self.num, self.font, fs), width(self.den, self.font, fs)
            inner = self.w - self.size * 0.04
            cx = x + self.size * 0.02 + inner / 2
            draw_text(c, cx - wn / 2, base - axis - self.size * 0.13, self.num, self.font, fs, self.color)
            draw_text(c, cx - wd / 2, base - axis + self.size * 0.12 + fs * 0.74, self.den, self.font, fs, self.color)
            c.setStrokeColor(self.color)
            c.setLineWidth(max(0.6, self.size * 0.055))
            yb = H - (base - axis)
            c.line(x + self.size * 0.06, yb, x + self.size * 0.02 + inner - self.size * 0.04, yb)


TOKEN = re.compile(r'\{([^{}]*)\}|\^\{([^{}]*)\}|(\s+)|([^\s{^]+|\^)')


def parse(markup, font, size, color):
    """Връща списък от „думи“; всяка дума е списък от атоми (между думите има интервал)."""
    words, cur = [], []
    for m in TOKEN.finditer(markup):
        frac, sup, space, txt = m.groups()
        if space is not None:
            if cur:
                words.append(cur)
                cur = []
            continue
        if sup is not None and m.group(0).startswith('^'):
            cur.append(Atom('sup', font, size, color, text=sup))
        elif frac is not None:
            if '/' in frac:
                n, d = frac.split('/', 1)
                cur.append(Atom('frac', font, size, color, num=n.strip(), den=d.strip()))
            else:
                cur.append(Atom('text', font, size, color, text=frac))
        elif txt is not None:
            cur.append(Atom('text', font, size, color, text=txt))
    if cur:
        words.append(cur)
    return words


class Para:
    """Абзац, съставен от няколко части с различен стил: [(markup, font, size, color), …]."""

    def __init__(self, chunks, maxw, leading=None, align='left'):
        self.maxw, self.align = maxw, align
        size0 = chunks[0][2]
        self.leading = leading or size0 * 1.36
        words = []
        for markup, font, size, color in chunks:
            words.extend(parse(markup, font, size, color))
        self.words = words
        self.space = pdfmetrics.stringWidth(' ', FONTS['R'], size0)
        self._layout()

    def _layout(self):
        lines, cur, curw = [], [], 0.0
        for wd in self.words:
            ww = sum(a.w for a in wd)
            add = ww if not cur else self.space + ww
            if cur and curw + add > self.maxw:
                lines.append((cur, curw))
                cur, curw = [wd], ww
            else:
                cur.append(wd)
                curw += add
        if cur:
            lines.append((cur, curw))
        self.lines = []
        y = 0.0
        prev_desc = None
        for i, (ws, w) in enumerate(lines):
            atoms = [a for wd in ws for a in wd]
            asc = max(a.asc for a in atoms)
            desc = max(a.desc for a in atoms)
            if i == 0:
                base = max(asc, self.leading * 0.74)
            else:
                base = y + max(self.leading, prev_desc + asc + self.leading * 0.12)
            self.lines.append((ws, w, base))
            y, prev_desc = base, desc
        self.height = (y + max(prev_desc or 0, self.leading * 0.26)) if self.lines else 0
        self.first_base = self.lines[0][2] if self.lines else 0
        self.last_base = y

    def width_used(self):
        return max((w for _, w, _ in self.lines), default=0)

    def draw(self, c, x, top):
        for ws, w, base in self.lines:
            xx = x
            if self.align == 'center':
                xx = x + (self.maxw - w) / 2
            elif self.align == 'right':
                xx = x + self.maxw - w
            for k, wd in enumerate(ws):
                if k:
                    xx += self.space
                for a in wd:
                    a.draw(c, xx, top + base)
                    xx += a.w
        return self.height


def fit_para(chunks_fn, maxw, maxh, sizes):
    """Избира най-големия размер, при който абзацът се побира във височина maxh."""
    for s in sizes:
        p = chunks_fn(s)
        if p.height <= maxh:
            return p, s
    return p, sizes[-1]
