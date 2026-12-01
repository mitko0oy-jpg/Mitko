"""Проверка на връзките и криптиране (само печат) на готовия PDF."""
import sys, secrets, collections
from pypdf import PdfReader

src, out = sys.argv[1], sys.argv[2]
r = PdfReader(src)
idmap = {p.indirect_reference.idnum: i for i, p in enumerate(r.pages)}
named = r.named_destinations
edges = collections.defaultdict(set)
bad = 0
for i, p in enumerate(r.pages):
    for a in p.get('/Annots') or []:
        a = a.get_object()
        if a.get('/Subtype') != '/Link':
            continue
        d = a.get('/Dest')
        if d is None and a.get('/A') is not None:
            d = a['/A'].get_object().get('/D')
        tgt = None
        if isinstance(d, (list, tuple)) or hasattr(d, '__getitem__') and not isinstance(d, str):
            try:
                tgt = idmap.get(d[0].idnum)
            except Exception:
                tgt = None
        if tgt is None:
            nd = named.get(str(d))
            if nd is not None:
                tgt = idmap.get(nd.page.idnum)
        if tgt is None:
            print('НЕРАЗРЕШЕНА ВРЪЗКА на стр.', i + 1, d)
            bad += 1
        else:
            edges[i].add(tgt)
n = len(r.pages)
dead = [i + 1 for i in range(n) if not edges[i]]
seen, st = {0}, [0]
while st:
    u = st.pop()
    for v in edges[u]:
        if v not in seen:
            seen.add(v); st.append(v)
unreach = [i + 1 for i in range(n) if i not in seen]
print(f'страници {n}, връзки {sum(len(v) for v in edges.values())}, без изход {dead[:10]}, недостижими {len(unreach)} {unreach[:10]}')
if bad or dead or unreach:
    sys.exit('ГРЕШКИ във връзките')
import pymupdf
d = pymupdf.open(src)
d.set_metadata({'title': '200 задачи по математика – интерактивен PDF | Еду БЕЛ', 'author': 'Еду БЕЛ',
                'creator': 'Еду БЕЛ', 'producer': 'Еду БЕЛ', 'subject': 'Математика за 5.–7. клас и подготовка за НВО'})
d.save(out, garbage=3, deflate=True, encryption=pymupdf.PDF_ENCRYPT_AES_256, owner_pw=secrets.token_hex(16),
       user_pw='', permissions=pymupdf.PDF_PERM_PRINT | pymupdf.PDF_PERM_PRINT_HQ)
print('готово:', out)
