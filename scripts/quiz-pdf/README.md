# Интерактивен PDF „200 задачи по математика“

Генератор на интерактивна тетрадка в стила на „600 въпроса и задачи“. Тетрадката е PDF с бутони без JavaScript и работи и без интернет.
Всяка задача е поредица от страници: условие → „Вярно!“ с решение, или подсказка → втори опит → решение.
Разделът за НВО следва модела от 2026 г. Той има задачи с избор, кратък отговор и пълно решение с точки по стъпки.

**Съдържанието не е в git.** JSON файловете (`p1`–`p6`, `nvo1`, `nvo2`) живеят извън хранилището, например в `private/matematika-200/content/`.

```
pip install reportlab pypdf pymupdf
bash scripts/quiz-pdf/fetch_fonts.sh private/fonts
python3 scripts/quiz-pdf/validate.py private/matematika-200/content/*.json
python3 scripts/quiz-pdf/build_pdf.py private/matematika-200/content private/fonts private/matematika-200/raw.pdf
python3 scripts/quiz-pdf/finalize.py private/matematika-200/raw.pdf private/matematika-200/EDU_BEL_Matematika_200_zadachi.pdf
```

- `validate.py` проверява схемата, дължините, знаците (−, –, „…“, запетая, латински променливи и единици), нивата и разпределението на верните букви.
- `build_pdf.py` подрежда страниците и рисува (ReportLab). Маркировка в текста: `{a/b}` е дроб, `^{…}` е степен.
- `finalize.py` проверява, че всяка връзка води до съществуваща страница и всяка страница е достижима. После криптира файла (AES-256: печат – да, копиране – не).
- Шрифтове: Open Sans, Noto Serif, Noto Serif Display и Noto Sans Math (OFL), изтеглят се от npm (`@expo-google-fonts`).
