#!/usr/bin/env python3
"""„200 задачи по математика“ – интерактивен PDF в стила на „600 въпроса и задачи“ (Еду БЕЛ).

python3 build_pdf.py <content_dir> <fonts_dir> <out.pdf>
Съдържанието (p1…p6.json, nvo1.json, nvo2.json) е извън git.
"""
import json, math, os, sys
from reportlab.pdfgen import canvas
from reportlab.lib.colors import HexColor

import richtext as rt
from richtext import Para, draw_text, width, H

W = 360.0
X0, X1 = 24.0, 336.0
CW = X1 - X0

C = {k: HexColor(v) for k, v in dict(
    bg='#F7F4EB', dark='#062C30', dark2='#113D40', gold='#E6C38A', cream='#FFFBED', card='#FFFEF8',
    line='#D3D9CD', muted='#526967', ink='#143A3B', teal='#1A5A57', chip='#E0EEE6', green='#19644F',
    greenSh='#A5C4AD', red='#934C3F', redSh='#E7CCC1', redText='#944D40', brown='#97703F', brownText='#8A6431',
    ansBox='#DFEDE5', trapBox='#F6E7D3', hintBox='#F2E7D8', shadow='#CCD3C6', hdrLine='#49706B',
    goldShadow='#865233', lightShadow='#D9DECE', darkLine='#3D625E', darkLine2='#527570', darkMuted='#CBDAD0',
    darkSub='#B6D2C9', darkFoot='#B4C4B7', darkBtn='#164246', darkBtnLine='#678079', white='#FFFFFF',
    tintTeal='#DFEDE6', tintBrown='#F2E2D3', tintIndigo='#E4E4F1', tintGold='#F4E8CC', indigo='#4C4F8B',
).items()}

R, SB, B = 'OpenSans', 'OpenSans-SemiBold', 'OpenSans-Bold'
SERIF_B, DISPLAY = 'NotoSerif-Bold', 'NotoSerifDisplay'
LETTERS = ['А', 'Б', 'В', 'Г']

CARDS = {
    4: 'Делимост, прости числа, НОД и НОК', 5: 'Обикновени и десетични дроби', 6: 'Рационални числа: знаци и ред',
    7: 'Степени и техните свойства', 8: 'Модул: разстояние до нулата', 9: 'Мерни единици и мащаб',
    10: 'Права и обратна пропорционалност', 11: 'Процент: част и цяло', 12: 'Две поредни промени на цената',
    13: 'Отстъпка, лихва и ДДС', 14: 'Едночлени, многочлени и стойност', 15: 'Формули за съкратено умножение',
    16: 'Разлагане на множители', 17: 'Линейно уравнение', 18: 'Уравнение-произведение', 19: 'Уравнение с модул',
    20: 'Линейни неравенства', 21: 'От текст към уравнение', 22: 'Задачи за движение', 23: 'Съвместна работа',
    24: 'Смеси и сплави', 25: 'Ъгли и успоредни прави', 26: 'Ъгли в триъгълник', 27: 'Неравенство на триъгълника',
    28: 'Признаци за еднакви триъгълници', 29: 'Равнобедрен и равностранен', 30: 'Правоъгълен: 30° и медиана',
    31: 'Симетрала и ъглополовяща', 32: 'Питагорова теорема', 33: 'Четириъгълници и многоъгълници',
    34: 'Лица и координатна система', 35: 'Окръжност и кръг', 36: 'Куб, призма и пирамида',
    37: 'Цилиндър, конус и кълбо', 38: 'Диаграми и средно аритметично', 39: 'Вероятност на събитие', 40: 'Множества',
    41: 'Пълно решение: алгебра', 42: 'Пълно решение: текстова задача', 43: 'Пълно решение: доказателство',
    44: 'Знаци и отрицателни числа', 45: 'Степени и формули', 46: 'Три решения, три грешки',
    47: 'Уравнения: изгубени решения', 48: 'Мерни единици', 49: 'Лице, периметър и радиус',
}

SECTIONS = [
    dict(key='g5', title='5. клас', short='5. КЛАС', parts=['p1', 'p2'], bar='teal', tint='tintTeal', icon='5',
         topics='Делимост, НОД и НОК · обикновени и десетични дроби · мерни единици · периметър и лице · куб и паралелепипед · данни и средно аритметично'),
    dict(key='g6', title='6. клас', short='6. КЛАС', parts=['p3', 'p4'], bar='brown', tint='tintBrown', icon='6',
         topics='Рационални числа · модул · степени · пропорции · проценти, отстъпки и ДДС · ъгли · окръжност и кръг · призма, пирамида, цилиндър, конус и кълбо · вероятност'),
    dict(key='g7', title='7. клас', short='7. КЛАС', parts=['p5', 'p6'], bar='indigo', tint='tintIndigo', icon='7',
         topics='Изрази и ФСУ · разлагане · уравнения и неравенства · движение, работа и смеси · триъгълници и еднаквост · равнобедрен и правоъгълен триъгълник · множества и вероятност'),
    dict(key='nvo', title='Подготовка за НВО', short='НВО', parts=['nvo1', 'nvo2'], bar='gold', tint='tintGold', icon='НВО',
         topics=''),
]
PARTS = {
    'p1': dict(num=1, grade='5. клас', title='Делимост и дроби', sec='g5'),
    'p2': dict(num=2, grade='5. клас', title='Мерки, фигури и данни', sec='g5'),
    'p3': dict(num=3, grade='6. клас', title='Рационални числа, степени и проценти', sec='g6'),
    'p4': dict(num=4, grade='6. клас', title='Фигури, тела и вероятности', sec='g6'),
    'p5': dict(num=5, grade='7. клас', title='Изрази, уравнения и неравенства', sec='g7'),
    'p6': dict(num=6, grade='7. клас', title='Текстови задачи и геометрия', sec='g7'),
    'nvo1': dict(num=1, grade='7. клас', title='Пробен изпит · Вариант 1', sec='nvo'),
    'nvo2': dict(num=2, grade='7. клас', title='Пробен изпит · Вариант 2', sec='nvo'),
}
LEVEL = {1: ('Знам', 1), 2: ('Разбирам', 2), 3: ('Мисля', 3)}
TITLES = ['Питагор', 'Майстор на задачите', 'Откривател', 'Смятач', 'Чирак']
NVO_TITLES = [('Шампион', 90), ('Отличник', 75), ('Стратег', 60), ('Боец', 40), ('Старт', 0)]


def pts_word(n):
    if n == 1:
        return '1 точка'
    if n == int(n):
        return f'{int(n)} точки'
    return f'{str(n).replace(".", ",")} точки'


def fmt_pts(n):
    return str(int(n)) if n == int(n) else str(n).replace('.', ',')


# ---------------------------------------------------------------- рисуване

class Doc:
    def __init__(self):
        self.pages = []  # (key, theme, fn)
        self.outline = []  # (title, key, level)

    def add(self, key, fn, theme='light'):
        self.pages.append((key, theme, fn))
        return key


def rect(c, x, y, w, h, fill=None, stroke=None, lw=0.65, r=0):
    if fill is not None:
        c.setFillColor(fill)
    if stroke is not None:
        c.setStrokeColor(stroke)
        c.setLineWidth(lw)
    if r:
        c.roundRect(x, H - y - h, w, h, r, stroke=1 if stroke is not None else 0, fill=1 if fill is not None else 0)
    else:
        c.rect(x, H - y - h, w, h, stroke=1 if stroke is not None else 0, fill=1 if fill is not None else 0)


def line(c, x0, y0, x1, y1, color, lw=0.65):
    c.setStrokeColor(color)
    c.setLineWidth(lw)
    c.line(x0, H - y0, x1, H - y1)


def arrow(c, x, y, color, lw=1.1):
    c.setLineCap(1)
    line(c, x, y, x + 10, y, color, lw)
    line(c, x + 6, y - 4, x + 10, y, color, lw)
    line(c, x + 6, y + 4, x + 10, y, color, lw)
    c.setLineCap(0)


def link(c, x, y, w, h, key):
    c.linkRect('', key, (x, H - y - h, x + w, H - y), relative=0, thickness=0)


def text_right(c, xr, y, s, font, size, color):
    draw_text(c, xr - width(s, font, size), y, s, font, size, color)


def text_center(c, xc, y, s, font, size, color):
    draw_text(c, xc - width(s, font, size) / 2, y, s, font, size, color)


def spaced(c, x, y, s, font, size, color, cs=1.6):
    draw_text(c, x, y, s, font, size, color, cs=cs)


def header(c, label):
    rect(c, 0, 0, W, 47, fill=C['dark'])
    # книга
    c.saveState()
    c.setStrokeColor(C['gold'])
    c.setLineWidth(1.1)
    c.transform(0.8, 0, 0, 0.8, 24, 622)
    p = c.beginPath()
    p.moveTo(0, -2); p.curveTo(4, 0, 8, 0, 12, -3); p.curveTo(16, 0, 20, 0, 24, -2); p.lineTo(24, -16)
    p.curveTo(20, -14, 17, -14, 12, -17); p.curveTo(7, -14, 4, -14, 0, -16); p.close()
    c.drawPath(p, stroke=1, fill=0)
    c.line(12, -3, 12, -17)
    c.restoreState()
    draw_text(c, 52, 31, 'EDU BEL', B, 10.6, C['cream'], cs=1.1)
    text_right(c, X1, 30, label, SB, 8.5, C['gold'])
    line(c, X0, 46, X1, 46, C['hdrLine'], 0.5)


def footer(c, n, total, dark=False):
    line(c, X0, 612, X1, 612, C['darkLine'] if dark else C['line'], 0.65)
    col = C['darkFoot'] if dark else C['muted']
    draw_text(c, X0, 628.5, '© EDU BEL  ·  edubel.bg', SB, 7.2, col)
    text_right(c, X1, 628.5, f'{n:03d} / {total}', R, 7.4, col)


def button(c, x, y, w, h, label, key, style='dark', size=12.2, arrow_on=True, r=7):
    if style == 'dark':
        rect(c, x, y, w, h, fill=C['dark'], r=r)
        fg = C['card']
    elif style == 'gold':
        rect(c, x, y, w, h, fill=C['gold'], r=r)
        fg = C['dark']
    elif style == 'darkghost':
        rect(c, x, y, w, h, fill=C['darkBtn'], stroke=C['darkBtnLine'], r=r)
        fg = C['cream']
    else:
        rect(c, x, y, w, h, fill=C['card'], stroke=C['line'], r=r)
        fg = C['ink']
    draw_text(c, x + 13, y + h / 2 + size * 0.36, label, SB, size, fg)
    if arrow_on:
        arrow(c, x + w - 23, y + h / 2, fg)
    link(c, x, y, w, h, key)


def big_button(c, y, label, key, style='dark', x=X0, w=CW, h=46, sub_arrow=True):
    """Бутон с „сянка“ като в екраните за обратна връзка."""
    if style == 'dark':
        rect(c, x, y + 3, w, h, fill=C['dark2'], r=9)
        rect(c, x, y, w, h, fill=C['dark'], r=9)
        fg = C['card']
    elif style == 'gold':
        rect(c, x, y + 3, w, h, fill=C['goldShadow'], r=9)
        rect(c, x, y, w, h, fill=C['gold'], r=9)
        fg = C['ink']
    else:
        rect(c, x, y + 3, w, h, fill=C['lightShadow'], r=9)
        rect(c, x, y, w, h, fill=C['card'], r=9)
        fg = C['ink']
    draw_text(c, x + 16, y + h / 2 + 4.8, label, SB, 13.5 if h >= 44 else 12.5, fg)
    if sub_arrow:
        arrow(c, x + w - 25, y + h / 2, fg, 1.3)
    link(c, x, y, w, h, key)


def subheader(c, left, right, frac):
    draw_text(c, X0, 63, left, SB, 9, C['muted'])
    text_right(c, X1, 63, right, SB, 9, C['muted'])
    rect(c, X0, 73.5, CW, 2.8, fill=C['line'])
    rect(c, X0, 73.5, max(4.0, CW * frac), 2.8, fill=C['teal'])


def chip(c, label, y=100, xr=X1):
    w = width(label, SB, 9) + 12
    rect(c, xr - w, y, w, 24, fill=C['chip'], r=6)
    draw_text(c, xr - w + 6, y + 16, label, SB, 9, C['teal'])
    return w


def icon_ok(c, x, y, d=48, lw=2.3):
    c.setFillColor(C['greenSh']); c.circle(x + d / 2, H - (y + 3 + d / 2), d / 2, stroke=0, fill=1)
    c.setFillColor(C['green']); c.circle(x + d / 2, H - (y + d / 2), d / 2, stroke=0, fill=1)
    k = d / 48
    c.setLineCap(1); c.setLineJoin(1)
    c.setStrokeColor(C['card']); c.setLineWidth(lw)
    p = c.beginPath()
    p.moveTo(x + 13 * k, H - (y + 24 * k)); p.lineTo(x + 21 * k, H - (y + 32 * k)); p.lineTo(x + 35 * k, H - (y + 16 * k))
    c.drawPath(p, stroke=1, fill=0)
    c.setLineCap(0); c.setLineJoin(0)


def icon_bad(c, x, y, d=48):
    c.setFillColor(C['redSh']); c.circle(x + d / 2, H - (y + 3 + d / 2), d / 2, stroke=0, fill=1)
    c.setFillColor(C['red']); c.circle(x + d / 2, H - (y + d / 2), d / 2, stroke=0, fill=1)
    c.setLineCap(1)
    line(c, x + 17, y + 17, x + 31, y + 31, C['card'], 2.0)
    line(c, x + 31, y + 17, x + 17, y + 31, C['card'], 2.0)
    c.setLineCap(0)


def icon_hint(c, x, y, d=48):
    c.setFillColor(C['lightShadow']); c.circle(x + d / 2, H - (y + 3 + d / 2), d / 2, stroke=0, fill=1)
    c.setFillColor(C['gold']); c.circle(x + d / 2, H - (y + d / 2), d / 2, stroke=0, fill=1)
    text_center(c, x + d / 2, y + d / 2 + 9.5, '?', SERIF_B, 26, C['dark'])


def card_frame(c, top, h, bar):
    rect(c, X0, top + 2, CW, h, fill=C['shadow'], r=9)
    rect(c, X0, top, CW, h, fill=C['card'], stroke=C['line'], lw=0.55, r=9)
    c.saveState()
    p = c.beginPath()
    p.roundRect(X0, H - top - h, CW, h, 9)
    c.clipPath(p, stroke=0, fill=0)
    rect(c, X0, top, CW, 4, fill=bar)
    c.restoreState()


# ---------------------------------------------------------------- блокове на решението

class Block:
    def __init__(self, h, fn, gap_before=0):
        self.h, self.fn, self.gap = h, fn, gap_before


def ink_para(markup, font=SB, size=11.1, color=None, w=256, leading=None):
    return Para([(markup, font, size, color or C['ink'])], w, leading=leading)


def answer_block(letter, text):
    lab_w = 98
    pa = Para(([(f'{letter})', B, 12.4, C['ink'])] if letter else []) + [(text, SB, 12.4, C['ink'])], 280 - lab_w,
              leading=16)
    h = max(16, pa.height) + 14

    def fn(c, x, y):
        draw_text(c, x, y + 10.5, 'ВЕРНИЯТ ОТГОВОР', B, 9, C['green'])
        pa.draw(c, x + lab_w, y - 1.5)
        line(c, x, y + h - 2, x + 280, y + h - 2, C['line'], 0.6)
    return Block(h, fn, 14)


def label_block(s, color):
    def fn(c, x, y):
        draw_text(c, x, y + 9.5, s, B, 9, color)
    return Block(14, fn, 10)


def step_block(i, st, pts=None):
    wtxt = 256 if pts is None else 226
    pb = Para([(st['b'], SB, 11.1, C['ink'])], wtxt, leading=14.6)
    pt = Para([(st['t'], R, 10, C['muted'])], 256, leading=13.6) if st.get('t') else None
    h = pb.height + (pt.height + 1.5 if pt else 0)
    h = max(h, 20)

    def fn(c, x, y):
        c.setFillColor(C['dark'])
        c.circle(x + 9, H - (y + 9.5), 9, stroke=0, fill=1)
        text_center(c, x + 9, y + 13, str(i), B, 9.5, C['gold'])
        pb.draw(c, x + 24, y)
        if pt:
            pt.draw(c, x + 24, y + pb.height + 1.5)
        if pts is not None:
            s = f'{fmt_pts(pts)} т.'
            w = width(s, B, 9) + 10
            rect(c, x + 280 - w, y + 1, w, 17, fill=C['tintGold'], r=5)
            draw_text(c, x + 280 - w + 5, y + 13, s, B, 9, C['brownText'])
    return Block(h, fn, 11)


def box_block(label, label_col, text, fill, bar=None, size=11.1, tfont=SB):
    pad = 8
    tx = 12 if bar is None else 14
    p = Para([(label, B, size, label_col), (text, tfont if bar is None else R, size, C['ink'])], 280 - tx - 10,
             leading=size * 1.36)
    h = p.height + 2 * pad

    def fn(c, x, y):
        rect(c, x, y, 280, h, fill=fill, r=7)
        if bar is not None:
            rect(c, x, y + 8, 3, h - 16, fill=bar)
        p.draw(c, x + tx, y + pad)
    return Block(h, fn, 12)


def review_block(card):
    p = Para([('Преговори:', B, 10.6, C['muted']), (f'Карта {card:02d} · {CARDS.get(card, "")}', SB, 10.6, C['muted'])],
             280, leading=14.2)

    def fn(c, x, y):
        p.draw(c, x, y)
    return Block(p.height, fn, 10)


def section_block(label):
    def fn(c, x, y):
        draw_text(c, x, y + 12, label, B, 12, C['brown'])
    return Block(16, fn, 14)


def solution_blocks(t, letter=None, answer_text=None, with_answer_line=True, card=True, trap=True):
    bl = []
    if with_answer_line:
        bl.append(answer_block(letter, answer_text))
    bl.append(label_block('РЕШЕНИЕ СТЪПКА ПО СТЪПКА', C['brown']))
    for i, st in enumerate(t['steps'], 1):
        bl.append(step_block(i, st))
    bl.append(box_block('Отговор:', C['green'], ' ' + t['answer'], C['ansBox']))
    if trap and t.get('trap'):
        bl.append(box_block('Уловката:', C['brownText'], ' ' + t['trap'], C['trapBox'], bar=C['brown'], size=10))
    if card:
        bl.append(review_block(t['card']))
    return bl


def paginate(blocks, first_avail, next_avail):
    """Разпределя блоковете по страници; връща списък от списъци."""
    pages, cur, used = [], [], 0
    avail = first_avail
    for b in blocks:
        need = b.h + (b.gap if cur else 0)
        if cur and used + need > avail:
            pages.append(cur)
            cur, used, avail = [], 0, next_avail
            need = b.h
        cur.append(b)
        used += need
    if cur:
        pages.append(cur)
    return pages


def draw_card_blocks(c, blocks, top, bar):
    pad_t, pad_b = 18, 16
    hh = sum(b.h + (b.gap if i else 0) for i, b in enumerate(blocks)) + pad_t + pad_b
    card_frame(c, top, hh, bar)
    y = top + pad_t
    for i, b in enumerate(blocks):
        if i:
            y += b.gap
        b.fn(c, 40, y)
        y += b.h
    return top + hh


CARD_TOP, CARD_BOTTOM = 158, 556
Q_TOP = 142
CARD_AVAIL = CARD_BOTTOM - CARD_TOP - 34


# ---------------------------------------------------------------- страници на задача с избор

class Ctx:
    pass


def q_layout(t, chip_label):
    """Подрежда условието и отговорите; връща (para, size, opts[(para, top, h)])."""
    opt_paras = [Para([(o, R, 14.1, C['ink'])], 252, leading=17) for o in t['options']]
    for min_h in (52, 46, 40):
        hs = [max(min_h, p.height + 18) for p in opt_paras]
        gap = 8 if min_h == 52 else 6
        total = sum(hs) + gap * 3
        top = 543 - total
        maxh = top - 12 - Q_TOP
        for s in (16.6, 15.6, 14.6, 13.6, 12.8, 12):
            qp = Para([(t['q'], SB, s, C['ink'])], 312, leading=s * 1.2)
            if qp.height <= maxh:
                tops, y = [], top
                for h in hs:
                    tops.append((y, h))
                    y += h + gap
                return qp, s, list(zip(opt_paras, tops))
    raise SystemExit(f'Не се побира: {t["id"]}')


def page_question(doc, ctx, t, second):
    key = f'{t["id"]}-q2' if second else f'{t["id"]}-q1'
    qp, _, opts = q_layout(t, '')
    ci = LETTERS.index(t['correct'])

    def fn(c):
        header(c, ctx.label)
        subheader(c, ctx.sub_left, ctx.counter, ctx.frac)
        draw_text(c, 23, 120, ctx.title, DISPLAY, 26, C['ink'])
        chip(c, 'Втори опит' if second else ctx.chip)
        qp.draw(c, X0, Q_TOP)
        for j, (op, (top, h)) in enumerate(opts):
            rect(c, X0, top, CW, h, fill=C['card'], stroke=C['line'], r=6)
            rect(c, 34, top + h / 2 - 13, 27, 26, fill=C['chip'], r=5)
            text_center(c, 47.5, top + h / 2 + 4.3, LETTERS[j], SB, 12, C['teal'])
            op.draw(c, 72, top + (h - op.height) / 2)
            if second:
                target = f'{t["id"]}-c2' if j == ci else f'{t["id"]}-s'
            else:
                target = f'{t["id"]}-c1' if j == ci else f'{t["id"]}-h'
            link(c, X0, top, CW, h, target)
        button(c, X0, 562, 110, 41, 'Части', ctx.parts_key, style='light', size=10.2, arrow_on=False)
        button(c, 146, 562, 190, 41, 'Пропусни', ctx.next_key, style='light', size=12.2)
    doc.add(key, fn)


def feedback_top(c, ctx, kind, sub):
    header(c, ctx.label)
    draw_text(c, X0, 63, ctx.fb_left, SB, 9.5, C['muted'])
    text_right(c, X1, 63, ctx.counter, SB, 9.5, C['muted'])
    rect(c, X0, 74, CW, 2.5, fill=C['line'])
    rect(c, X0, 74, max(4.0, CW * ctx.frac), 2.5, fill=C['teal'])
    if kind == 'ok':
        icon_ok(c, 25, 91)
        draw_text(c, 86, 117, 'Вярно!', SERIF_B, 28, C['green'])
        draw_text(c, 87, 141.5, sub, SB, 10.7, C['muted'])
    elif kind == 'bad':
        icon_bad(c, 25, 91)
        draw_text(c, 86, 117, 'Не е вярно', SERIF_B, 28, C['redText'])
        draw_text(c, 87, 141.5, sub, R, 10.1, C['muted'])
    else:  # заглавие без икона
        draw_text(c, X0, 117, kind, SERIF_B, 28 if len(kind) < 16 else 23, C['ink'])
        draw_text(c, X0, 141.5, sub, SB, 10.7, C['muted'])


def bottom_next(c, ctx, cont_key=None):
    if cont_key:
        big_button(c, 566, 'Решението продължава', cont_key, h=38)
    else:
        big_button(c, 572, ctx.next_label, ctx.next_key, w=241, h=36)
        draw_text(c, 284.9, 593, 'Части', SB, 10.5, C['muted'])
        link(c, 268, 570, 68, 40, ctx.parts_key)


def solution_pages(doc, ctx, key, blocks, kind, sub, bar, cont_title, cont_sub):
    pages = paginate(blocks, CARD_AVAIL, CARD_AVAIL)
    keys = [key] + [f'{key}-{k}' for k in range(2, len(pages) + 1)]
    for k, bl in enumerate(pages):
        nxt = keys[k + 1] if k + 1 < len(pages) else None

        def fn(c, bl=bl, k=k, nxt=nxt):
            if k == 0:
                feedback_top(c, ctx, kind, sub)
            else:
                feedback_top(c, ctx, cont_title, cont_sub)
            draw_card_blocks(c, bl, CARD_TOP, bar)
            bottom_next(c, ctx, nxt)
        doc.add(keys[k], fn)


def page_hint(doc, ctx, t, key, retry_key):
    hp = Para([('Подсказка:', B, 13.2, C['ink']), (' ' + t['hint'], R, 13.2, C['ink'])], 280, leading=18.4)

    def fn(c):
        feedback_top(c, ctx, 'bad', 'Прочети подсказката.')
        h = hp.height + 28
        rect(c, X0, CARD_TOP + 2, CW, h, fill=C['shadow'], r=9)
        rect(c, X0, CARD_TOP, CW, h, fill=C['hintBox'], stroke=C['line'], lw=0.55, r=9)
        hp.draw(c, 40, CARD_TOP + 14)
        tp = Para([('Реши задачата отново на лист, като използваш подсказката. Имаш още един опит.', R, 11.5,
                    C['muted'])], 300, leading=16)
        tp.draw(c, X0, CARD_TOP + h + 18)
        big_button(c, 556, 'Опитай пак', retry_key, style='gold')
    doc.add(key, fn)


def page_second_ok(doc, ctx, t, key, sol_key):
    def fn(c):
        header(c, ctx.label)
        draw_text(c, X0, 63, ctx.fb_left, SB, 9.5, C['muted'])
        text_right(c, X1, 63, ctx.counter, SB, 9.5, C['muted'])
        rect(c, X0, 74, CW, 2.5, fill=C['line'])
        rect(c, X0, 74, max(4.0, CW * ctx.frac), 2.5, fill=C['teal'])
        icon_ok(c, 146, 140, d=68, lw=3)
        text_center(c, W / 2, 256, 'Вярно от втория опит!', SERIF_B, 25.5, C['green'])
        text_center(c, W / 2, 280, 'Точки се дават само при първия опит.', SB, 12.5, C['muted'])
        Para([('Браво, че опита пак! Виж решението, за да провериш пътя си.', R, 11.5, C['muted'])], 280,
             leading=16).draw(c, 40, 306)
        big_button(c, 496, 'Виж решението', sol_key, style='light')
        big_button(c, 556, ctx.next_label, ctx.next_key)
    doc.add(key, fn)


def mc_task(doc, ctx, t):
    ci = LETTERS.index(t['correct'])
    letter, ans = t['correct'], t['options'][ci]
    page_question(doc, ctx, t, False)
    solution_pages(doc, ctx, f'{t["id"]}-c1', solution_blocks(t, letter, ans), 'ok',
                   f'+{pts_word(ctx.points)} при първи опит', C['green'], 'Решение – продължение',
                   f'{ctx.title} · Вярно!')
    page_hint(doc, ctx, t, f'{t["id"]}-h', f'{t["id"]}-q2')
    page_question(doc, ctx, t, True)
    page_second_ok(doc, ctx, t, f'{t["id"]}-c2', f'{t["id"]}-s')
    solution_pages(doc, ctx, f'{t["id"]}-s', solution_blocks(t, letter, ans), 'Решение', ctx.title, C['brown'],
                   'Решение – продължение', ctx.title)


# ---------------------------------------------------------------- НВО: кратък и пълен отговор

def statement_para(t, maxh, w=312):
    def mk(s):
        chunks = [(t['q'], SB, s, C['ink'])]
        p = Para(chunks, w, leading=s * 1.24)
        subs = [Para([(x, SB, s, C['ink'])], w, leading=s * 1.24) for x in t.get('sub') or []]
        return p, subs
    for s in (16.6, 15.6, 14.6, 13.6, 12.8, 12, 11.4, 10.8):
        p, subs = mk(s)
        total = p.height + sum(sp.height + s * 0.55 for sp in subs)
        if total <= maxh:
            return p, subs, s
    raise SystemExit(f'Условието не се побира: {t["id"]}')


def draw_statement(c, p, subs, s, top):
    p.draw(c, X0, top)
    y = top + p.height
    for sp in subs:
        y += s * 0.55
        sp.draw(c, X0, y)
        y += sp.height
    return y


def short_task(doc, ctx, t):
    tid = t['id']
    p, subs, s = statement_para(t, 545 - Q_TOP - 70)

    def task_fn(c):
        header(c, ctx.label)
        subheader(c, ctx.sub_left, ctx.counter, ctx.frac)
        draw_text(c, 23, 120, ctx.title, DISPLAY, 26, C['ink'])
        chip(c, ctx.chip)
        y = draw_statement(c, p, subs, s, Q_TOP)
        # поле за отговора
        fy = max(y + 18, 470)
        c.setDash(3, 3)
        rect(c, X0, fy, CW, 46, fill=C['card'], stroke=C['line'], lw=0.9, r=7)
        c.setDash()
        draw_text(c, 38, fy + 28, 'Отговор: запиши го на лист', R, 11.5, C['muted'])
        button(c, X0, 562, 110, 41, 'Части', ctx.parts_key, style='light', size=10.2, arrow_on=False)
        button(c, 146, 562, 190, 41, 'Провери отговора', f'{tid}-chk', style='dark', size=12.2)
    doc.add(f'{tid}-q1', task_fn)

    ap = Para([(t['answer'], SB, 17, C['ink'])], 280, leading=22)
    sp = Para([(t['scoring'], R, 11, C['ink'])], 280, leading=15) if t.get('scoring') else None

    def chk_fn(c):
        feedback_top(c, ctx, 'Провери отговора', f'{ctx.title} · кратък отговор · {pts_word(ctx.points)}')
        h = 18 + 14 + ap.height + 12 + ((22 + sp.height) if sp else 0) + 16
        card_frame(c, CARD_TOP, h, C['teal'])
        draw_text(c, 40, CARD_TOP + 28, 'ВЕРНИЯТ ОТГОВОР', B, 9, C['green'])
        ap.draw(c, 40, CARD_TOP + 36)
        y = CARD_TOP + 36 + ap.height + 12
        if sp:
            line(c, 40, y, 320, y, C['line'], 0.6)
            draw_text(c, 40, y + 18, 'ТОЧКИ', B, 9, C['brown'])
            sp.draw(c, 40, y + 22)
        q = Para([('Сравни със своя отговор. Еднакъв ли е?', SB, 13, C['ink'])], 300, leading=18)
        q.draw(c, X0, CARD_TOP + h + 22)
        big_button(c, 496, 'Да, същият е', f'{tid}-c1')
        big_button(c, 556, 'Не, различен е', f'{tid}-w', style='light')
    doc.add(f'{tid}-chk', chk_fn)

    blocks = solution_blocks(t, None, t['answer'])
    solution_pages(doc, ctx, f'{tid}-c1', blocks, 'ok', f'+{pts_word(ctx.points)} при пълен отговор', C['green'],
                   'Решение – продължение', f'{ctx.title} · Вярно!')
    hintb = box_block('Подсказка:', C['brownText'], ' ' + t['hint'], C['hintBox'], bar=C['brown'], size=10.5)
    blocks_w = [hintb] + solution_blocks(t, None, t['answer'])
    solution_pages(doc, ctx, f'{tid}-w', blocks_w, 'bad', 'Сравни решението със своето и открий разликата.',
                   C['redText'], 'Решение – продължение', ctx.title)


def full_task(doc, ctx, t):
    tid = t['id']
    p, subs, s = statement_para(t, 548 - Q_TOP)

    def task_fn(c):
        header(c, ctx.label)
        subheader(c, ctx.sub_left, ctx.counter, ctx.frac)
        draw_text(c, 23, 120, ctx.title, DISPLAY, 26, C['ink'])
        chip(c, ctx.chip)
        draw_statement(c, p, subs, s, Q_TOP)
        button(c, X0, 562, 84, 41, 'Части', ctx.parts_key, style='light', size=10.2, arrow_on=False)
        button(c, 116, 562, 96, 41, 'Подсказка', f'{tid}-h', style='light', size=10.2, arrow_on=False)
        button(c, 220, 562, 116, 41, 'Решение', f'{tid}-s', style='dark', size=12.2)
    doc.add(f'{tid}-q1', task_fn)

    hp = Para([('Подсказка:', B, 13.2, C['ink']), (' ' + t['hint'], R, 13.2, C['ink'])], 280, leading=18.4)

    def hint_fn(c):
        header(c, ctx.label)
        draw_text(c, X0, 63, ctx.fb_left, SB, 9.5, C['muted'])
        text_right(c, X1, 63, ctx.counter, SB, 9.5, C['muted'])
        rect(c, X0, 74, CW, 2.5, fill=C['line'])
        rect(c, X0, 74, max(4.0, CW * ctx.frac), 2.5, fill=C['teal'])
        icon_hint(c, 25, 91)
        draw_text(c, 86, 117, 'Подсказка', SERIF_B, 28, C['ink'])
        draw_text(c, 87, 141.5, f'{ctx.title} · пълно решение', SB, 10.7, C['muted'])
        h = hp.height + 28
        rect(c, X0, CARD_TOP + 2, CW, h, fill=C['shadow'], r=9)
        rect(c, X0, CARD_TOP, CW, h, fill=C['hintBox'], stroke=C['line'], lw=0.55, r=9)
        hp.draw(c, 40, CARD_TOP + 14)
        Para([('Напиши решението на лист с всички стъпки и обосновки. После го сравни с решението и си дай точки '
               'стъпка по стъпка.', R, 11.5, C['muted'])], 300, leading=16).draw(c, X0, CARD_TOP + h + 18)
        big_button(c, 496, 'Обратно към задачата', f'{tid}-q1', style='gold')
        big_button(c, 556, 'Виж решението и точките', f'{tid}-s', style='light')
    doc.add(f'{tid}-h', hint_fn)

    blocks = []
    note = Para([('Сравни решението си стъпка по стъпка. За всяка стъпка, която имаш с обосновка, запиши точките '
                  'вдясно. Всяко друго вярно решение също носи пълен брой точки.', R, 10, C['muted'])], 280,
                leading=13.6)
    blocks.append(Block(note.height, lambda c, x, y, note=note: note.draw(c, x, y)))
    n = 0
    for sec in t['solution']:
        if sec.get('label'):
            blocks.append(section_block(sec['label']))
        for st in sec['steps']:
            n += 1
            blocks.append(step_block(n, st, pts=st['pts']))
    blocks.append(box_block('Отговор:', C['green'], ' ' + t['answer'], C['ansBox']))
    blocks.append(review_block(t['card']))
    solution_pages(doc, ctx, f'{tid}-s', blocks, 'Решение и точки', f'{ctx.title} · до {pts_word(ctx.points)}',
                   C['brown'], 'Решение – продължение', f'{ctx.title} · до {pts_word(ctx.points)}')


# ---------------------------------------------------------------- общи страници

def para_items(c, items, top, num_col=C['brown']):
    y = top
    for k, (title, body) in enumerate(items, 1):
        draw_text(c, X0, y + 16, f'{k:02d}', DISPLAY, 15, num_col)
        draw_text(c, 55, y + 15, title, SB, 14, C['ink'])
        p = Para([(body, R, 11.7, C['ink'])], 281, leading=16.7)
        p.draw(c, 55, y + 22)
        y += 22 + p.height + 26
        if k < len(items):
            line(c, X0, y - 13, X1, y - 13, C['line'], 0.65)
    return y


def cover_art(c):
    c.saveState()
    gold, cream, teal = C['gold'], C['cream'], HexColor('#2E6E6A')
    cx, cy = 180, 345
    # орбити
    c.setStrokeColor(gold); c.setStrokeAlpha(0.28); c.setLineWidth(0.7)
    c.circle(cx, H - cy, 150, stroke=1, fill=0)
    c.setDash(1.5, 4); c.setStrokeAlpha(0.35)
    c.circle(cx, H - cy, 118, stroke=1, fill=0)
    c.setDash()
    # мрежа
    c.setStrokeColor(teal); c.setStrokeAlpha(0.35); c.setLineWidth(0.5)
    for gx in range(60, 301, 20):
        c.line(gx, H - 225, gx, H - 465)
    for gy in range(225, 466, 20):
        c.line(60, H - gy, 300, H - gy)
    c.setStrokeAlpha(1)
    # транспортир
    c.setFillColor(HexColor('#0C3A3E')); c.setStrokeColor(gold); c.setLineWidth(1.2)
    p = c.beginPath()
    p.moveTo(cx - 112, H - 445); p.arcTo(cx - 112, H - 445 - 112, cx + 112, H - 445 + 112, 180, -180)
    p.close()
    c.drawPath(p, stroke=1, fill=1)
    c.setLineWidth(0.6)
    for a in range(0, 181, 10):
        r1 = 112
        r2 = 96 if a % 30 == 0 else 104
        ra = math.radians(a)
        c.line(cx + r1 * math.cos(ra), H - 445 + r1 * math.sin(ra), cx + r2 * math.cos(ra), H - 445 + r2 * math.sin(ra))
    c.setStrokeAlpha(0.6)
    c.circle(cx, H - 445, 78, stroke=1, fill=0)
    c.setStrokeAlpha(1)
    # правоъгълен триъгълник 3-4-5
    ax, ay = 92, 445
    bx, by = 92 + 136, 445
    tx, ty = 92, 445 - 102
    c.setFillColor(HexColor('#123F43')); c.setFillAlpha(0.85)
    c.setStrokeColor(cream); c.setLineWidth(1.3)
    p = c.beginPath(); p.moveTo(ax, H - ay); p.lineTo(bx, H - by); p.lineTo(tx, H - ty); p.close()
    c.drawPath(p, stroke=1, fill=1)
    c.setFillAlpha(1)
    c.setLineWidth(0.9)
    c.line(ax + 11, H - ay, ax + 11, H - (ay - 11)); c.line(ax, H - (ay - 11), ax + 11, H - (ay - 11))
    draw_text(c, ax - 14, (ay + ty) / 2 + 5, 'a', 'NotoSerif-Italic', 15, cream)
    draw_text(c, (ax + bx) / 2 - 4, ay + 17, 'b', 'NotoSerif-Italic', 15, cream)
    draw_text(c, (bx + tx) / 2 + 6, (by + ty) / 2 - 4, 'c', 'NotoSerif-Italic', 15, cream)
    # окръжност с радиус
    ox, oy, r = 248, 300, 44
    c.setStrokeColor(gold); c.setLineWidth(1.4)
    c.circle(ox, H - oy, r, stroke=1, fill=0)
    c.setFillColor(gold); c.circle(ox, H - oy, 2.2, stroke=0, fill=1)
    c.setLineWidth(1)
    c.line(ox, H - oy, ox + r * math.cos(math.radians(35)), H - oy + r * math.sin(math.radians(35)))
    draw_text(c, ox + 14, oy - 12, 'r', 'NotoSerif-Italic', 13, gold)
    # пергел
    hx, hy = 150, 205
    c.setStrokeColor(gold); c.setLineWidth(2.2); c.setLineCap(1)
    c.line(hx, H - hy, hx - 42, H - 330)
    c.line(hx, H - hy, hx + 30, H - 328)
    c.setLineWidth(1.2)
    c.line(hx, H - hy, hx, H - (hy - 14))
    c.setFillColor(C['dark']); c.circle(hx, H - hy, 5, stroke=1, fill=1)
    c.setFillColor(cream); c.circle(hx + 30, H - 330, 2.4, stroke=0, fill=1)
    c.setLineCap(0)
    # символи
    c.setFillAlpha(0.9)
    draw_text(c, 262, 420, 'π', DISPLAY, 44, gold)
    draw_text(c, 54, 262, '%', SB, 26, gold)
    draw_text(c, 268, 232, 'x²', 'NotoSerif-Italic', 22, cream)
    c.setFillAlpha(1)
    c.restoreState()


def build(content_dir, font_dir, out):
    rt.register(font_dir)
    data = {}
    for pk in PARTS:
        with open(os.path.join(content_dir, f'{pk}.json'), encoding='utf-8') as f:
            data[pk] = json.load(f)['tasks']
    n_total = sum(len(v) for v in data.values())

    doc = Doc()
    sec_of = {s['key']: s for s in SECTIONS}

    # ---------- корица
    def cover(c):
        rect(c, 0, 0, W, H, fill=C['dark'])
        header(c, '5.–7. КЛАС')
        spaced(c, X0, 66, 'ИНТЕРАКТИВНА ТЕТРАДКА', B, 8, C['gold'])
        draw_text(c, 21, 128, str(n_total), DISPLAY, 67, C['gold'])
        draw_text(c, 24, 163, 'задачи по математика', DISPLAY, 25, C['cream'])
        cover_art(c)
        text_center(c, W / 2, 506, '5., 6. и 7. клас  ·  Подготовка за НВО', SB, 10.8, C['cream'])
        button(c, X0, 526, CW, 44, 'Започни', 'parents', style='gold', size=12.2)
        text_center(c, W / 2, 592, 'Работи и без интернет  ·  Задачи с подсказки и решения', R, 8.8, C['cream'])
    doc.add('cover', cover, 'dark')
    doc.outline.append(('Начало', 'cover', 0))

    def parents(c):
        header(c, 'ИНТЕРАКТИВНА ТЕТРАДКА')
        spaced(c, X0, 75, 'ПЪРВИ СТЪПКИ  /  01', B, 8, C['brown'])
        draw_text(c, 22, 116, 'За родителя', DISPLAY, 31, C['ink'])
        para_items(c, [
            ('Запазете файла', 'Изпратете го на телефона или таблета на детето. След като го запазите, то може да '
                               'решава и без интернет.'),
            ('Отворете с PDF четец', 'Ако бутоните не реагират в чата, отворете файла с PDF четец, например Adobe '
                                     'Acrobat Reader.'),
            ('Изберете раздел', 'Задачите са разделени за 5., 6. и 7. клас по темите от картите на Еду Бел. '
                                'Разделът „НВО“ съдържа два пробни изпита по модела за 7. клас.'),
            ('Отделяйте по 10 минути', 'Започнете с 5–10 задачи на ден. При първа грешка детето получава '
                                       'подсказка и втори опит.'),
        ], 140)
        button(c, X0, 566, CW, 42, 'Как се играе', 'howto', style='dark')
    doc.add('parents', parents)

    def howto(c):
        header(c, 'ИНТЕРАКТИВНА ТЕТРАДКА')
        spaced(c, X0, 75, 'ПЪРВИ СТЪПКИ  /  02', B, 8, C['brown'])
        draw_text(c, 22, 116, 'Как се играе', DISPLAY, 31, C['ink'])
        para_items(c, [
            ('Избери откъде да започнеш', 'Докосни клас и част. Бутонът „Части“ те връща към частите на раздела.'),
            ('Реши и избери отговор', 'Първо реши задачата на лист. После докосни един от четирите отговора.'),
            ('Брой точките от първия опит', 'Записвай 1, 2 или 3 точки за верен първи отговор. При грешка прочети '
                                            'подсказката и опитай пак.'),
            ('Провери решението', 'След втория опит виж решението и картата за преговор. В края на частта събери '
                                  'точките и виж титлата си.'),
        ], 140)
        button(c, X0, 566, CW, 42, 'Избери раздел', 'menu', style='dark')
    doc.add('howto', howto)

    # ---------- главно меню
    def menu(c):
        header(c, 'МАТЕМАТИКА')
        spaced(c, X0, 80, 'МАТЕМАТИКА ЗА 5.–7. КЛАС', B, 8, C['brown'])
        draw_text(c, 22, 120, 'Избери раздел', DISPLAY, 30, C['ink'])
        draw_text(c, 25, 150, f'{n_total} задачи – по класове и за НВО.', R, 11.5, C['muted'])
        y = 170
        for s in SECTIONS:
            n = sum(len(data[p]) for p in s['parts'])
            h = 80
            rect(c, X0, y, CW, h, fill=C['card'], stroke=C['line'], r=7)
            rect(c, X0, y, 3.5, h, fill=C[s['bar']])
            rect(c, 37, y + 17, 46, 46, fill=C[s['tint']], r=8)
            if s['icon'] == 'НВО':
                text_center(c, 60, y + 46, 'НВО', SB, 12.5, C['ink'])
            else:
                text_center(c, 60, y + 52, s['icon'], DISPLAY, 30, C['ink'])
            draw_text(c, 96, y + 37, s['title'], DISPLAY, 19, C['ink'])
            sub = (f'2 пробни изпита  ·  {n} задачи' if s['key'] == 'nvo' else f'{len(s["parts"])} части  ·  {n} задачи')
            draw_text(c, 96, y + 58, sub, R, 10.5, C['muted'])
            arrow(c, 306, y + h / 2, C['ink'])
            link(c, X0, y, CW, h, s['key'])
            y += h + 9
        spaced(c, X0, 541, 'НИВА НА ТРУДНОСТ', B, 7.3, C['brown'])
        draw_text(c, X0, 559, 'Знам  ·  1 т.       Разбирам  ·  2 т.       Мисля  ·  3 т.', SB, 10, C['ink'])
        button(c, X0, 572, CW, 32, 'Инструкции', 'howto', style='light', size=12.2)
    doc.add('menu', menu)
    doc.outline.append(('Избери раздел', 'menu', 0))

    # ---------- раздели и части
    max_pts = {}
    for pk, tasks in data.items():
        if pk.startswith('nvo'):
            max_pts[pk] = sum(t['points'] for t in tasks)
        else:
            max_pts[pk] = sum(LEVEL[t['level']][1] for t in tasks)

    gnum = {}
    k = 0
    for pk in ['p1', 'p2', 'p3', 'p4', 'p5', 'p6']:
        for t in data[pk]:
            k += 1
            gnum[t['id']] = k

    order = [s['key'] for s in SECTIONS]

    def section_page(s):
        def fn(c):
            header(c, 'МАТЕМАТИКА' if s['key'] != 'nvo' else 'ПОДГОТОВКА ЗА НВО')
            spaced(c, X0, 80, 'ИЗБЕРИ ЧАСТ' if s['key'] != 'nvo' else 'ИЗБЕРИ ВАРИАНТ', B, 8, C['teal'])
            draw_text(c, 22, 120, s['title'] if s['key'] != 'nvo' else 'НВО по математика', DISPLAY, 29, C['ink'])
            if s['key'] != 'nvo':
                draw_text(c, X0, 150, 'Започни от първата част.', R, 12, C['muted'])
            else:
                draw_text(c, X0, 150, 'Два пробни изпита по модела след 7. клас.', R, 12, C['muted'])
            y = 172
            for pk in s['parts']:
                pinfo = PARTS[pk]
                rect(c, X0, y, CW, 50, fill=C['card'], stroke=C['line'], r=6)
                rect(c, 33, y + 10, 32, 30, fill=C['tintTeal'], r=5)
                text_center(c, 49, y + 29.5, f'{pinfo["num"]:02d}', SB, 11, C['teal'])
                title = pinfo['title'] if s['key'] != 'nvo' else f'Вариант {pinfo["num"]}'
                ts = 12.0
                while width(title, SB, ts) > 220 and ts > 9.5:
                    ts -= 0.25
                draw_text(c, 75, y + 22, title, SB, ts, C['ink'])
                if s['key'] == 'nvo':
                    sub = f'24 задачи  ·  до {fmt_pts(max_pts[pk])} точки  ·  2 × 90 минути'
                else:
                    sub = f'{pinfo["grade"]}  ·  {len(data[pk])} задачи  ·  до {max_pts[pk]} точки'
                draw_text(c, 75, y + 38, sub, R, 9.5, C['muted'])
                arrow(c, 306, y + 25, C['ink'])
                link(c, X0, y, CW, 50, f'{pk}-intro')
                y += 58
            y += 14
            if s['key'] != 'nvo':
                spaced(c, X0, y + 8, 'ТЕМИ В РАЗДЕЛА', B, 7.5, C['brown'])
                tp = Para([(s['topics'], R, 11.2, C['ink'])], CW, leading=16)
                tp.draw(c, X0, y + 16)
                y += 16 + tp.height + 22
                cards = sorted({t['card'] for pk in s['parts'] for t in data[pk]})
                spaced(c, X0, y + 8, 'КАРТИ ЗА ПРЕГОВОР', B, 7.5, C['brown'])
                Para([('Под всяко решение пише коя карта да прегледаш: ' + ', '.join(f'{k:02d}' for k in cards) + '.',
                       R, 11.2, C['ink'])], CW, leading=16).draw(c, X0, y + 16)
            else:
                spaced(c, X0, y + 8, 'СТРУКТУРА НА ИЗПИТА', B, 7.5, C['brown'])
                rows = [('Първа част · 90 мин', 'Задачи 1–14: избор от 4 отговора', '2–3 т.'),
                        ('', 'Задачи 15–21: кратък отговор', '4–5 т.'),
                        ('Втора част · 90 мин', 'Задачи 22–24: пълно решение', '11–12 т.')]
                yy = y + 20
                for a, b_, pts in rows:
                    if a:
                        draw_text(c, X0, yy + 13, a, SB, 10.5, C['teal'])
                        yy += 18
                    draw_text(c, X0, yy + 13, b_, R, 11, C['ink'])
                    text_right(c, X1, yy + 13, pts, SB, 11, C['teal'])
                    line(c, X0, yy + 21, X1, yy + 21, C['line'])
                    yy += 26
                Para([('Общо 24 задачи и 100 точки – като на истинския изпит. Засичай времето за всяка част.',
                       R, 10.5, C['muted'])], CW, leading=14.5).draw(c, X0, yy + 6)
            spaced(c, X0, 524 if s['key'] != 'nvo' else 541, 'НИВА НА ТРУДНОСТ' if s['key'] != 'nvo' else '', B, 7.3,
                   C['brown'])
            if s['key'] != 'nvo':
                draw_text(c, X0, 543, 'Знам  ·  1 т.       Разбирам  ·  2 т.       Мисля  ·  3 т.', SB, 10, C['ink'])
            button(c, X0, 572, 190, 32, 'Всички раздели', 'menu', style='dark', size=12.2)
            button(c, 222, 572, 114, 32, 'Инструкции', 'howto', style='light', size=10.2, arrow_on=False)
        return fn

    def part_intro(pk, tasks, first_num, sec_key):
        pinfo = PARTS[pk]
        is_nvo = pk.startswith('nvo')
        nparts = 6

        def fn(c):
            rect(c, 0, 0, W, H, fill=C['dark'])
            header(c, 'МАТЕМАТИКА' if not is_nvo else 'ПОДГОТОВКА ЗА НВО')
            if is_nvo:
                spaced(c, X0, 82, f'ВАРИАНТ {pinfo["num"]} / 2', B, 8.5, C['gold'])
            else:
                spaced(c, X0, 82, f'ЧАСТ {pinfo["num"]:02d} / {nparts:02d}', B, 8.5, C['gold'])
            draw_text(c, 21, 172, f'{pinfo["num"]:02d}', DISPLAY, 85, C['gold'])
            ttl = pinfo['title'] if not is_nvo else 'Пробен изпит'
            tp = Para([(ttl, DISPLAY, 25, C['cream'])], CW, leading=30)
            tp.draw(c, X0, 192)
            draw_text(c, X0, 307, pinfo['grade'] if not is_nvo else '7. клас  ·  по модела на НВО', SB, 12,
                      C['darkSub'])
            line(c, X0, 327, X1, 327, C['darkLine2'])
            if not is_nvo:
                draw_text(c, X0, 356, f'{len(tasks)} задачи  ·  до {max_pts[pk]} точки', SB, 14, C['cream'])
                mins = round(len(tasks) * 1.6 / 5) * 5
                draw_text(c, X0, 379, f'№ {first_num}–{first_num + len(tasks) - 1}  ·  около {mins} минути', R, 11,
                          C['darkMuted'])
                rows = [('Знам', '1 точка'), ('Разбирам', '2 точки'), ('Мисля', '3 точки')]
                note = 'Записвай точки за верен отговор от първия опит. В края на частта ги събери, за да видиш титлата си.'
            else:
                draw_text(c, X0, 356, '24 задачи  ·  до 100 точки', SB, 14, C['cream'])
                draw_text(c, X0, 379, '2 части  ·  по 90 минути', R, 11, C['darkMuted'])
                rows = [('Задачи 1–14 · избор', '2–3 т.'), ('Задачи 15–21 · кратък отговор', '4–5 т.'),
                        ('Задачи 22–24 · пълно решение', '11–12 т.')]
                note = 'Засечи 90 минути за всяка част. Записвай точки само от първия опит, а при кратките и пълните отговори се оцени по ключа.'
            y = 402
            for a, b_ in rows:
                draw_text(c, X0, y + 12.5, a, R, 12, C['cream'])
                text_right(c, X1, y + 12.5, b_, SB, 11, C['gold'])
                line(c, X0, y + 17, X1, y + 17, C['darkLine'])
                y += 30
            Para([(note, R, 10.5, C['darkMuted'])], CW, leading=15).draw(c, X0, 495)
            button(c, X0, 557, 196, 43, 'Започни', f'{tasks[0]["id"]}-q1', style='gold', size=12.2)
            button(c, 231, 557, 105, 43, 'Части', sec_key, style='darkghost', size=10.2, arrow_on=False)
        return fn

    def nvo_part2_intro(pk, tasks, sec_key):
        pinfo = PARTS[pk]

        def fn(c):
            rect(c, 0, 0, W, H, fill=C['dark'])
            header(c, 'ПОДГОТОВКА ЗА НВО')
            spaced(c, X0, 82, f'ВАРИАНТ {pinfo["num"]}  ·  ВТОРА ЧАСТ', B, 8.5, C['gold'])
            draw_text(c, 21, 172, 'II', DISPLAY, 85, C['gold'])
            draw_text(c, X0, 222, 'Пълни решения', DISPLAY, 25, C['cream'])
            Para([('Първата част приключи. Запиши точките си от нея (до 65).', SB, 12, C['darkSub'])], CW,
                 leading=16).draw(c, X0, 280)
            line(c, X0, 327, X1, 327, C['darkLine2'])
            draw_text(c, X0, 356, '3 задачи  ·  до 35 точки', SB, 14, C['cream'])
            draw_text(c, X0, 379, '№ 22–24  ·  90 минути', R, 11, C['darkMuted'])
            topics = {22: 'алгебра', 23: 'текстова задача', 24: 'геометрия'}
            y = 402
            for t in tasks[21:]:
                n = int(t['id'].split('-')[1])
                tp = topics.get(n, 'задача')
                draw_text(c, X0, y + 12.5, f'Задача {n} · {tp}', R, 12, C['cream'])
                text_right(c, X1, y + 12.5, f'{fmt_pts(t["points"])} т.', SB, 11, C['gold'])
                line(c, X0, y + 17, X1, y + 17, C['darkLine'])
                y += 30
            Para([('Пиши решението на лист с всички стъпки и обосновки. После го сравни с решението и си дай точки '
                   'стъпка по стъпка – както проверителите на НВО.', R, 10.5, C['darkMuted'])], CW,
                 leading=15).draw(c, X0, 495)
            button(c, X0, 557, 196, 43, 'Започни', f'{tasks[21]["id"]}-q1', style='gold', size=12.2)
            button(c, 231, 557, 105, 43, 'Части', sec_key, style='darkghost', size=10.2, arrow_on=False)
        return fn

    def result_page(pk, sec_key, next_key, next_label):
        pinfo = PARTS[pk]
        is_nvo = pk.startswith('nvo')
        M = max_pts[pk]
        if is_nvo:
            rows = []
            hi = 100
            for name, lo in NVO_TITLES:
                rows.append((name, f'{lo}–{hi} т.'))
                hi = lo - 1
        else:
            cuts = [math.ceil(M * f) for f in (0.9, 0.75, 0.6, 0.4)]
            bounds = [(cuts[0], M), (cuts[1], cuts[0] - 1), (cuts[2], cuts[1] - 1), (cuts[3], cuts[2] - 1),
                      (0, cuts[3] - 1)]
            rows = [(TITLES[i], f'{a}–{b} т.') for i, (a, b) in enumerate(bounds)]

        def fn(c):
            header(c, 'МАТЕМАТИКА' if not is_nvo else 'ПОДГОТОВКА ЗА НВО')
            lab = f'ВАРИАНТ {pinfo["num"]}  ·  РЕЗУЛТАТ' if is_nvo else f'ЧАСТ {pinfo["num"]:02d} / 06  ·  РЕЗУЛТАТ'
            spaced(c, X0, 80, lab, B, 8, C['teal'])
            draw_text(c, 22, 131, 'Твоят резултат' if is_nvo else 'Твоята титла', DISPLAY, 33, C['ink'])
            draw_text(c, X0, 165, pinfo['title'], SB, 15, C['ink'])
            sub = ('Събери точките от двете части: първа (до 65) и втора (до 35).' if is_nvo
                   else 'Събери точките от верните първи отговори.')
            Para([(sub, R, 12, C['muted'])], CW, leading=16).draw(c, X0, 196 if is_nvo else 208)
            y = 244
            for i, (name, rng) in enumerate(rows):
                if i == 0:
                    rect(c, X0, y, CW, 48, fill=C['dark'], r=6)
                    draw_text(c, 38, y + 29, name, SB, 13, C['cream'])
                    text_right(c, 322, y + 29, rng, SB, 12, C['gold'])
                    y += 48
                else:
                    draw_text(c, 38, y + 30, name, SB, 13, C['ink'])
                    text_right(c, 322, y + 30, rng, SB, 12, C['teal'])
                    y += 51 if not is_nvo else 46
                    line(c, X0, y, X1, y, C['line'])
            if is_nvo:
                Para([('Втората част носи 35 т. Ако там губиш точки, упражнявай пълните решения – карти 41–43.', R,
                       10.5, C['muted'])], CW, leading=14.5).draw(c, X0, y + 10)
            button(c, X0, 562, 203, 41, next_label, next_key, style='dark', size=12.2)
            button(c, 238, 562, 98, 41, 'Части', sec_key, style='light', size=10.2, arrow_on=False)
        return fn

    # подреждане
    sec_index = 0
    part_seq = [pk for s in SECTIONS for pk in s['parts']]
    for si, s in enumerate(SECTIONS):
        doc.add(s['key'], section_page(s))
        doc.outline.append((s['title'], s['key'], 0))
        for pk in s['parts']:
            tasks = data[pk]
            pinfo = PARTS[pk]
            is_nvo = pk.startswith('nvo')
            first_num = gnum.get(tasks[0]['id'], 1)
            doc.add(f'{pk}-intro', part_intro(pk, tasks, first_num, s['key']), 'dark')
            doc.outline.append((pinfo['title'] if not is_nvo else f'Вариант {pinfo["num"]}', f'{pk}-intro', 1))
            n = len(tasks)
            for i, t in enumerate(tasks):
                ctx = Ctx()
                ctx.parts_key = s['key']
                ctx.counter = f'{i + 1:02d} / {n}'
                ctx.frac = (i + 1) / n
                if is_nvo:
                    num = i + 1
                    ctx.label = 'ПОДГОТОВКА ЗА НВО'
                    ctx.title = f'Задача {num}'
                    part_name = 'Първа част' if num <= 21 else 'Втора част'
                    ctx.sub_left = f'Вариант {pinfo["num"]}  ·  {part_name}'
                    ctx.fb_left = f'НВО · Вариант {pinfo["num"]} · {part_name}'
                    ctx.points = t['points']
                    typ = t.get('type', 'mc')
                    ctx.chip = {'mc': f'Избор · {fmt_pts(t["points"])} т.', 'short': f'Кратък отговор · {fmt_pts(t["points"])} т.',
                                'full': f'Пълно решение · {fmt_pts(t["points"])} т.'}[typ]
                else:
                    num = gnum[t['id']]
                    ctx.label = 'МАТЕМАТИКА'
                    ctx.title = f'Задача {num:03d}'
                    ctx.sub_left = f'Част {pinfo["num"]}  ·  {pinfo["grade"]}'
                    ctx.fb_left = f'{pinfo["grade"]} · {pinfo["title"]}'
                    lv, pts = LEVEL[t['level']]
                    ctx.points = pts
                    ctx.chip = f'{lv} · {pts} т.'
                if i + 1 < n:
                    ctx.next_key = f'{tasks[i + 1]["id"]}-q1'
                    ctx.next_label = 'Следваща задача'
                    if is_nvo and i + 1 == 21:
                        ctx.next_key = f'{pk}-part2'
                        ctx.next_label = 'Към втората част'
                else:
                    ctx.next_key = f'{pk}-result'
                    ctx.next_label = 'Към края на частта' if not is_nvo else 'Към резултата'
                typ = t.get('type', 'mc')
                if is_nvo and i == 21:
                    doc.add(f'{pk}-part2', nvo_part2_intro(pk, tasks, s['key']), 'dark')
                if typ == 'mc':
                    mc_task(doc, ctx, t)
                elif typ == 'short':
                    short_task(doc, ctx, t)
                else:
                    full_task(doc, ctx, t)
            # резултат
            idx = part_seq.index(pk)
            if idx + 1 < len(part_seq):
                nxt = part_seq[idx + 1]
                if PARTS[nxt]['sec'] != s['key']:
                    nk, nl = PARTS[nxt]['sec'], ('Към ' + sec_of[PARTS[nxt]['sec']]['title'] if PARTS[nxt]['sec'] != 'nvo' else 'Към НВО')
                else:
                    nk = f'{nxt}-intro'
                    nl = f'Към част {PARTS[nxt]["num"]}' if not nxt.startswith('nvo') else f'Към вариант {PARTS[nxt]["num"]}'
            else:
                nk, nl = 'final', 'Към края'
            doc.add(f'{pk}-result', result_page(pk, s['key'], nk, nl))

    def final(c):
        header(c, 'ИНТЕРАКТИВНА ТЕТРАДКА')
        spaced(c, X0, 88, 'МАЛКО ВСЕКИ ДЕН', B, 8, C['brown'])
        draw_text(c, X0, 126, 'За родителя', SERIF_B, 27, C['ink'])
        y = 160
        for ttl, body in [
            ('Навик, който помага', 'По 5–10 задачи на ден са достатъчни. След грешка прочетете заедно подсказката '
                                    'и решението.'),
            ('Какво включва материалът', f'{n_total} задачи: 50 за 5. клас, 50 за 6. клас, 52 за 7. клас и два '
                                         'пробни изпита по модела на НВО (48 задачи). Всяка задача има подсказка и '
                                         'решение.'),
            ('Картите на Еду Бел', 'Под всяко решение пише коя карта от тестето „50 карти по математика“ да '
                                   'прегледате. Още материали ще намерите на edubel.bg.'),
        ]:
            draw_text(c, X0, y + 15, ttl, SERIF_B, 14.5, C['ink'])
            p = Para([(body, R, 11.7, C['muted'])], CW, leading=17)
            p.draw(c, X0, y + 26)
            y += 26 + p.height + 22
        line(c, X0, y, X1, y, C['line'])
        Para([('За лична употреба в семейството. Копирането на задачите в други материали, сайтове и приложения и '
               'препродажбата са забранени.', R, 8.5, C['muted'])], CW, leading=12).draw(c, X0, y + 12)
        big_button(c, 556, 'Към разделите', 'menu')
    doc.add('final', final)

    # ---------- рисуване
    total = len(doc.pages)
    c = canvas.Canvas(out, pagesize=(W, H), pageCompression=1)
    c.setTitle('200 задачи по математика – интерактивен PDF | Еду БЕЛ')
    c.setAuthor('Еду БЕЛ')
    c.setCreator('Еду БЕЛ')
    c.setProducer('Еду БЕЛ')
    c.setSubject('Математика за 5.–7. клас и подготовка за НВО')
    keys = set()
    for i, (key, theme, fn) in enumerate(doc.pages, 1):
        assert key not in keys, key
        keys.add(key)
        rect(c, 0, 0, W, H, fill=C['bg'])
        c.bookmarkPage(key, fit='Fit')
        fn(c)
        footer(c, i, total, dark=(theme == 'dark'))
        c.showPage()
    for title, key, level in doc.outline:
        c.addOutlineEntry(title, key, level=level, closed=True)
    c.save()
    return doc, total


if __name__ == '__main__':
    content_dir, font_dir, out = sys.argv[1:4]
    doc, total = build(content_dir, font_dir, out)
    with open(os.path.splitext(out)[0] + '.pages.json', 'w') as f:
        json.dump({k: i for i, (k, _, _) in enumerate(doc.pages, 1)}, f)
    print('страници:', total)
