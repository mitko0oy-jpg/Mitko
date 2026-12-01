#!/usr/bin/env python3
"""Проверка на JSON файл със задачи за „200 задачи по математика“.

Употреба: python3 scripts/quiz-pdf/validate.py private/…/p1.json [p2.json …]
Изход 0 = без грешки (може да има предупреждения).
"""
import json, re, sys, os
from collections import Counter

LETTERS = ['А', 'Б', 'В', 'Г']
EXPECTED = {'p1': 25, 'p2': 25, 'p3': 25, 'p4': 25, 'p5': 26, 'p6': 26, 'nvo1': 24, 'nvo2': 24}
LEVELS = {25: (9, 9, 7), 26: (9, 10, 7)}
NVO_POINTS = [2, 2, 2, 3, 2, 3, 2, 3, 3, 2, 2, 3, 3, 3, 4, 4, 5, 4, 5, 4, 4, 12, 11, 12]

CYR = 'а-яА-ЯёЁѝЍ'
LAT = 'a-zA-Z'


def plain(s):
    """Текст без маркировка – за мерене на дължина."""
    s = re.sub(r'\{([^{}]*)\}', lambda m: m.group(1).replace('/', '⁄', 1), s)
    s = s.replace('^', '')
    return s


def check_text(where, s, errs, warns, soft=None, hard=None):
    if not isinstance(s, str) or not s.strip():
        errs.append(f'{where}: празен текст')
        return
    L = len(plain(s))
    if hard and L > hard:
        errs.append(f'{where}: {L} знака (максимум {hard})')
    elif soft and L > soft:
        warns.append(f'{where}: {L} знака (препоръчително до {soft})')
    # маркировка
    depth = 0
    for ch in s:
        if ch == '{':
            depth += 1
            if depth > 1:
                errs.append(f'{where}: вложени {{ }} (дроб в дроб) – не се поддържа')
                break
        elif ch == '}':
            depth -= 1
            if depth < 0:
                errs.append(f'{where}: затваряща }} без отваряща')
                break
    if depth > 0:
        errs.append(f'{where}: незатворена {{')
    for m in re.finditer(r'\{([^{}]*)\}', s):
        if '/' not in m.group(1):
            errs.append(f'{where}: {{{m.group(1)}}} няма „/“ – дробта трябва да е {{числител/знаменател}}')
    for m in re.finditer(r'\^(?!\{)', s):
        errs.append(f'{where}: „^“ без {{…}} – ползвай ², ³ или ^{{…}}')
    # тире-минус
    for m in re.finditer(r'-', s):
        a = s[m.start() - 1] if m.start() > 0 else ' '
        b = s[m.end()] if m.end() < len(s) else ' '
        if not (re.match(f'[{CYR}{LAT}]', a) and re.match(f'[{CYR}{LAT}]', b)):
            errs.append(f'{where}: „-“ (тире-минус) в „…{s[max(0, m.start() - 12):m.end() + 12]}…“ – ползвай „−“ или „–“')
            break
    if re.search(r'\d\.\d', s):
        errs.append(f'{where}: десетична точка – ползвай запетая')
    if re.search(r'\d[а-я]', s) and not re.search(r'\d(-?ти|-?ри|-?ви|-?ма)\b', s):
        m = re.search(r'\d[а-я]+', s)
        errs.append(f'{where}: кирилска буква веднага след цифра „{m.group(0)}“ (променливите са латински)')
    if re.search(r'(?:^|[\s(=+−·:])(?:[хауеосрХУ]|А(?!\s*\)))(?=\s*[²³=+−·:)<>≤≥]|$)', s):
        m = re.search(r'(?:^|[\s(=+−·:])([хауеосрХУ]|А(?!\s*\)))(?=\s*[²³=+−·:)<>≤≥])', s)
        if m:
            errs.append(f'{where}: вероятно кирилска променлива „{m.group(1)}“ в „…{s[max(0, m.start() - 10):m.end() + 10]}…“')
    if re.search(r'\d\s?(см|мм|дм|км|кг|мг|мин|сек|мл|см²|см³|м²|м³)\b', s) or re.search(r'\d\s?(м|г|л|ч)(?=[\s.,;)]|$)', s):
        errs.append(f'{where}: кирилска мерна единица – ползвай cm, m, kg, g, L, h…')
    for w in re.findall(f'[{CYR}{LAT}]+', s):
        if re.search(f'[{CYR}]', w) and re.search(f'[{LAT}]', w):
            errs.append(f'{where}: дума със смесени латински и кирилски букви „{w}“')
            break
    if '"' in s:
        warns.append(f'{where}: прави кавички " – ползвай „…“')
    if re.search(r'\bтеза\b', s, re.I):
        errs.append(f'{where}: думата „теза“ е забранена')
    if re.search(r'\bлв\.?\b|лева', s):
        warns.append(f'{where}: лева – валутата е евро (€)')
    if '**' in s or '\\frac' in s or '<' in s and '</' in s:
        errs.append(f'{where}: Markdown/LaTeX/HTML маркировка')


def check_steps(where, steps, errs, warns, lo, hi, need_pts=False):
    if not isinstance(steps, list) or not (lo <= len(steps) <= hi):
        errs.append(f'{where}: трябва {lo}–{hi} стъпки, има {len(steps) if isinstance(steps, list) else "?"}')
        return 0
    total = 0
    for j, st in enumerate(steps, 1):
        if not isinstance(st, dict):
            errs.append(f'{where}[{j}]: стъпката трябва да е обект {{b, t}}')
            continue
        check_text(f'{where}[{j}].b', st.get('b', ''), errs, warns, 60, 110)
        if st.get('t', '') != '':
            check_text(f'{where}[{j}].t', st.get('t', ''), errs, warns, 160, 260)
        if need_pts:
            p = st.get('pts')
            if not isinstance(p, (int, float)) or p <= 0 or (p * 2) != int(p * 2):
                errs.append(f'{where}[{j}]: pts трябва да е положително цяло или x,5')
            else:
                total += p
    return total


def validate(path):
    errs, warns = [], []
    try:
        data = json.load(open(path, encoding='utf-8'))
    except Exception as e:
        return [f'JSON грешка: {e}'], []
    part = data.get('part') or os.path.splitext(os.path.basename(path))[0]
    tasks = data.get('tasks')
    if not isinstance(tasks, list):
        return ['липсва масив "tasks"'], []
    exp = EXPECTED.get(part)
    if exp and len(tasks) != exp:
        errs.append(f'{part}: очакват се {exp} задачи, има {len(tasks)}')
    is_nvo = part.startswith('nvo')
    letters = Counter()
    seen_q = set()
    prev_level = 0
    levels = Counter()
    for i, t in enumerate(tasks, 1):
        w = t.get('id', f'#{i}')
        exp_id = f'{part}-{i:02d}'
        if t.get('id') != exp_id:
            errs.append(f'{w}: id трябва да е „{exp_id}“')
        card = t.get('card')
        if not isinstance(card, int) or not (4 <= card <= 49):
            errs.append(f'{w}: card трябва да е цяло число 4–49')
        typ = t.get('type', 'mc')
        if is_nvo:
            want = 'mc' if i <= 14 else ('short' if i <= 21 else 'full')
            if typ != want:
                errs.append(f'{w}: задача {i} от НВО трябва да е type „{want}“')
            if i <= len(NVO_POINTS) and t.get('points') != NVO_POINTS[i - 1]:
                errs.append(f'{w}: points трябва да е {NVO_POINTS[i - 1]} (модел на НВО)')
        else:
            lv = t.get('level')
            if lv not in (1, 2, 3):
                errs.append(f'{w}: level трябва да е 1, 2 или 3')
            else:
                levels[lv] += 1
                if lv < prev_level:
                    errs.append(f'{w}: задачите трябва да са подредени по level (1 → 2 → 3)')
                prev_level = lv
        q = t.get('q', '')
        key = plain(q).strip().lower()
        if key in seen_q:
            errs.append(f'{w}: повтарящо се условие')
        seen_q.add(key)
        if typ == 'mc':
            check_text(f'{w}.q', q, errs, warns, 300, 360)
            opts = t.get('options')
            if not isinstance(opts, list) or len(opts) != 4:
                errs.append(f'{w}: options трябва да са точно 4')
            else:
                norm = [re.sub(r'\s+', '', plain(o)).lower() for o in opts]
                if len(set(norm)) != 4:
                    errs.append(f'{w}: има еднакви отговори')
                for j, o in enumerate(opts):
                    check_text(f'{w}.options[{LETTERS[j]}]', str(o), errs, warns, 30, 44)
            c = t.get('correct')
            if c not in LETTERS:
                errs.append(f'{w}: correct трябва да е „А“, „Б“, „В“ или „Г“ (кирилица)')
            else:
                letters[c] += 1
            check_text(f'{w}.hint', t.get('hint', ''), errs, warns, 200, 260)
            check_steps(f'{w}.steps', t.get('steps'), errs, warns, 2, 5)
            check_text(f'{w}.answer', t.get('answer', ''), errs, warns, 90, 130)
            check_text(f'{w}.trap', t.get('trap', ''), errs, warns, 240, 320)
            for o in (t.get('options') or []):
                if plain(str(o)).strip() and plain(str(o)).strip() in plain(t.get('hint', '')) and len(plain(str(o)).strip()) > 3 and o == (t.get('options') or [None] * 4)[LETTERS.index(c) if c in LETTERS else 0]:
                    warns.append(f'{w}: подсказката може би издава верния отговор „{o}“')
        elif typ == 'short':
            check_text(f'{w}.q', q, errs, warns, 420, 520)
            for j, s in enumerate(t.get('sub') or []):
                check_text(f'{w}.sub[{j}]', s, errs, warns, 200, 260)
            check_text(f'{w}.answer', t.get('answer', ''), errs, warns, 60, 100)
            if t.get('scoring'):
                check_text(f'{w}.scoring', t['scoring'], errs, warns, 140, 200)
            check_text(f'{w}.hint', t.get('hint', ''), errs, warns, 200, 260)
            check_steps(f'{w}.steps', t.get('steps'), errs, warns, 2, 6)
            check_text(f'{w}.trap', t.get('trap', ''), errs, warns, 240, 320)
        elif typ == 'full':
            check_text(f'{w}.q', q, errs, warns, 450, 560)
            sub = t.get('sub')
            if not isinstance(sub, list) or not (2 <= len(sub) <= 4):
                errs.append(f'{w}: sub трябва да има 2–4 подточки')
            else:
                for j, s in enumerate(sub):
                    check_text(f'{w}.sub[{j}]', s, errs, warns, 220, 300)
            check_text(f'{w}.hint', t.get('hint', ''), errs, warns, 220, 300)
            check_text(f'{w}.answer', t.get('answer', ''), errs, warns, 160, 220)
            sol = t.get('solution')
            total = 0
            if not isinstance(sol, list) or not sol:
                errs.append(f'{w}: липсва solution')
            else:
                for k, sec in enumerate(sol):
                    if not isinstance(sec, dict) or 'steps' not in sec:
                        errs.append(f'{w}.solution[{k}]: трябва {{label, steps}}')
                        continue
                    total += check_steps(f'{w}.solution[{sec.get("label", k)}]', sec['steps'], errs, warns, 1, 8, need_pts=True)
                if abs(total - t.get('points', 0)) > 1e-9:
                    errs.append(f'{w}: сборът на pts е {total}, а points е {t.get("points")}')
        else:
            errs.append(f'{w}: непознат type „{typ}“')
    if not is_nvo and exp:
        want = LEVELS[exp]
        got = (levels[1], levels[2], levels[3])
        if got != want:
            errs.append(f'{part}: брой задачи по ниво (Знам, Разбирам, Мисля) трябва да е {want}, има {got}')
    n = sum(letters.values())
    if n >= 8:
        for L in LETTERS:
            share = letters[L] / n
            if share < 0.15 or share > 0.35:
                warns.append(f'{part}: верният отговор е „{L}“ в {letters[L]} от {n} задачи – разпредели по-равномерно')
    return errs, warns


if __name__ == '__main__':
    bad = 0
    for p in sys.argv[1:]:
        e, w = validate(p)
        print(f'== {p}: {len(e)} грешки, {len(w)} предупреждения')
        for x in e:
            print('  ГРЕШКА:', x)
        for x in w:
            print('  предупр.:', x)
        bad += len(e)
    sys.exit(1 if bad else 0)
