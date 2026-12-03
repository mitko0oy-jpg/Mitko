# Bee Venom cream – Shopify-style product block (hero) + 4-offer cards for SK / SL / HU.
# Output: pdp-<lang>.html (hero, replaces section.bv-hero) and cards-<lang>.html (replaces div.bv-packs)
import json, sys, os

OLD = "https://cdn.jsdelivr.net/gh/mitko0oy-jpg/Mitko@782d0c4dae22e29bd72987c179ecf8da901492eb/krem-lok/"
NEW = sys.argv[1] if len(sys.argv) > 1 else "./"   # base URL for the new files (1+1 photo, gift photo)
OUT = os.path.dirname(os.path.abspath(__file__))

L = {
 "sk": dict(
  kicker="🐝 Nová formula, ktorá preniká do hĺbky",
  brand="Bee Venom", h1="Krém na kĺby s včelím jedom",
  sub="Rozhýb <em>stuhnuté</em> kĺby",
  desc="Včelí jed, glukozamín, chondroitín, arnika a vitamín K2 – 5 aktívnych zložiek v 30 g na každodennú starostlivosť o namáhané kĺby.",
  bullets=["Pocítiš rozdiel už po prvom nanesení", "Na kolená, kríže, ramená aj členky",
           "Stačí malé množstvo – 1 kelímok ≈ 60 nanesení", "Platíš až pri prevzatí, 30 dní na vyskúšanie"],
  choose="Vyber si balík", note="Cena za balík {t} · {per} · platíš pri prevzatí",
  cta="Objednať teraz", ctasub="Bez platby vopred – platíš kuriérovi",
  trust=["💶 Platíš pri prevzatí", "🚚 Doručenie 3–5 dní", "🛡️ 30 dní na vyskúšanie"],
  gift="+ darček: náplasti na kĺby (12 ks)", gshort="+ darček: 12 náplastí na kĺby", free="zadarmo",
  hot="⭐ Najobľúbenejší", best="💰 Najvýhodnejší", pick="Vyberám tento balík",
  saving="Ušetríš {s}",
  packs=[("1 kelímok", "60 dávok · na vyskúšanie", "17,90 €", None, None, "17,90 € za kelímok", 1),
         ("1 + 1 zadarmo", "2 kelímky · 120 dávok", "19,90 €", "35,80 €", "−44%", "9,95 € za kelímok", 2),
         ("2 + 1 zadarmo", "3 kelímky · 180 dávok", "23,90 €", "53,70 €", "−55%", "7,97 € za kelímok", 3),
         ("3 + 2 zadarmo", "5 kelímkov · 300 dávok", "29,90 €", "89,50 €", "−67%", "5,98 € za kelímok", 5)],
  savings=[None, "15,90 €", "29,80 €", "59,60 €"],
  alt="Bee Venom krém na kĺby s včelím jedom", giftalt="Náplasti na kĺby – 12 ks",
 ),
 "sl": dict(
  kicker="🐝 Nova formula, ki prodre v globino",
  brand="Bee Venom", h1="Krema za sklepe s čebeljim strupom",
  sub="Razgibaj <em>otrdele</em> sklepe",
  desc="Čebelji strup, glukozamin, hondroitin, arnika in vitamin K2 – 5 aktivnih sestavin v 30 g za vsakodnevno nego obremenjenih sklepov.",
  bullets=["Občuti razliko že po prvem nanosu", "Za kolena, križ, ramena in gležnje",
           "Dovolj je majhna količina – 1 lonček ≈ 60 nanosov", "Plačaš ob prevzemu, 30 dni za preizkus"],
  choose="Izberi paket", note="Cena za paket {t} · {per} · plačaš ob prevzemu",
  cta="Naroči zdaj", ctasub="Brez plačila vnaprej – plačaš kurirju",
  trust=["💶 Plačaš ob prevzemu", "🚚 Dostava na naslov", "🛡️ 30 dni za preizkus"],
  gift="+ darilo: obliži za sklepe (12 kos)", gshort="+ darilo: 12 obližev za sklepe", free="brezplačno",
  hot="⭐ Najbolj priljubljen", best="💰 Najugodnejši", pick="Izberem ta paket",
  saving="Prihraniš {s}",
  packs=[("1 lonček", "60 odmerkov · za preizkus", "17,90 €", None, None, "17,90 € za lonček", 1),
         ("1 + 1 brezplačno", "2 lončka · 120 odmerkov", "19,90 €", "35,80 €", "−44%", "9,95 € za lonček", 2),
         ("2 + 1 brezplačno", "3 lončki · 180 odmerkov", "23,90 €", "53,70 €", "−55%", "7,97 € za lonček", 3),
         ("3 + 2 brezplačno", "5 lončkov · 300 odmerkov", "29,90 €", "89,50 €", "−67%", "5,98 € za lonček", 5)],
  savings=[None, "15,90 €", "29,80 €", "59,60 €"],
  alt="Bee Venom krema za sklepe s čebeljim strupom", giftalt="Obliži za sklepe – 12 kos",
 ),
 "hu": dict(
  kicker="🐝 Új formula, amely mélyen behatol",
  brand="Bee Venom", h1="Ízületi krém méhméreggel",
  sub="Mozgasd át <em>a merev</em> ízületeket",
  desc="Méhméreg, glükózamin, kondroitin, árnika és K2-vitamin – 5 hatóanyag 30 g-ban az igénybe vett ízületek mindennapi ápolásához.",
  bullets=["Érezd a különbséget már az első használat után", "Térdre, derékra, vállra és bokára",
           "Kis mennyiség is elég – 1 tégely ≈ 60 használat", "Átvételkor fizetsz, 30 napos kipróbálási idő"],
  choose="Válaszd ki a csomagod", note="Csomagár: {t} · {per} · átvételkor fizetsz",
  cta="Megrendelem most", ctasub="Előre fizetés nélkül – a futárnak fizetsz",
  trust=["💶 Átvételkor fizetsz", "🚚 Házhoz szállítás", "🛡️ 30 napos kipróbálás"],
  gift="+ ajándék: ízületi tapasz (12 db)", gshort="+ ajándék: 12 ízületi tapasz", free="ingyenes",
  hot="⭐ A legnépszerűbb", best="💰 A legkedvezőbb", pick="Ezt a csomagot választom",
  saving="{s} megtakarítás",
  packs=[("1 tégely", "60 adag · kipróbálásra", "6 490 Ft", None, None, "6 490 Ft tégelyenként", 1),
         ("1 + 1 ajándék", "2 tégely · 120 adag", "7 290 Ft", "12 980 Ft", "−44%", "3 645 Ft tégelyenként", 2),
         ("2 + 1 ajándék", "3 tégely · 180 adag", "8 690 Ft", "19 470 Ft", "−55%", "2 897 Ft tégelyenként", 3),
         ("3 + 2 ajándék", "5 tégely · 300 adag", "10 790 Ft", "32 450 Ft", "−67%", "2 158 Ft tégelyenként", 5)],
  savings=[None, "5 690 Ft", "10 780 Ft", "21 660 Ft"],
  alt="Bee Venom méhmérges ízületi krém", giftalt="Ízületi tapasz – 12 db",
 ),
}
URLS = ["/krem-checkout1", "/krem-checkout11", "/krem-checkout2", "/krem-checkout3"]
GIFT = [False, True, True, False]
DEFAULT = 2  # 2+1 preselected

CSS = r"""
#kp,#kp *,.kp-cards,.kp-cards *{box-sizing:border-box}
#kp{--kp-ink:#15291b;--kp-g:#2f8a16;--kp-g2:#e9f5df;--kp-o:#e8731a;--kp-o1:#f7861f;--kp-o2:#c24e06;--kp-line:#dfe9d6;--kp-mut:#5d6b5f;
 position:relative;font-family:Manrope,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:var(--kp-ink);
 background:radial-gradient(1200px 500px at 15% 0%,#eef8e4 0%,rgba(238,248,228,0) 60%),linear-gradient(180deg,#f6fbf1 0%,#fff 100%);padding:28px 0 44px}
#kp .kp-in{max-width:1180px;margin:0 auto;padding:0 20px;display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,1fr);gap:44px;align-items:start}
#kp .kp-in>*{min-width:0}
#kp .kp-gal{position:sticky;top:84px}
#kp .kp-main{position:relative;background:#fff;border-radius:26px;box-shadow:0 18px 50px rgba(21,41,27,.12);overflow:hidden;aspect-ratio:5/4;border:1px solid #eef3ea}
#kp .kp-main img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .35s ease}
#kp .kp-main img.on{opacity:1}
#kp .kp-main img.kp-fit{object-fit:contain;background:#fff}
#kp .kp-nav{position:absolute;top:50%;transform:translateY(-50%);width:42px;height:42px;border-radius:50%;border:0;background:rgba(255,255,255,.92);
 box-shadow:0 4px 14px rgba(0,0,0,.15);font-size:22px;line-height:42px;color:var(--kp-ink);cursor:pointer;z-index:2;padding:0}
#kp .kp-prev{left:12px}#kp .kp-next{right:12px}
#kp .kp-thumbs{display:flex;gap:8px;margin-top:12px;overflow-x:auto;scrollbar-width:none;padding-bottom:2px}
#kp .kp-thumbs::-webkit-scrollbar{display:none}
#kp .kp-th{flex:0 0 66px;height:66px;border-radius:12px;overflow:hidden;border:2px solid transparent;background:#fff;cursor:pointer;padding:0;box-shadow:0 2px 8px rgba(0,0,0,.06)}
#kp .kp-th img{width:100%;height:100%;object-fit:cover;display:block}
#kp .kp-th.on{border-color:var(--kp-o)}
#kp .kp-kick{display:inline-block;background:#fff;border:1px solid var(--kp-line);border-radius:999px;padding:6px 14px;font-size:12px;font-weight:700;letter-spacing:.02em;color:var(--kp-g);margin-bottom:12px}
#kp .kp-brand{font-weight:800;font-size:15px;letter-spacing:.08em;text-transform:uppercase;color:var(--kp-g);margin:0 0 4px}
#kp h1.kp-h1{font-size:40px;line-height:1.08;font-weight:800;margin:0 0 8px;letter-spacing:-.02em;color:var(--kp-ink)}
#kp .kp-sub{font-size:20px;font-weight:700;margin:0 0 14px;color:var(--kp-ink)}
#kp .kp-sub em{font-style:italic;color:var(--kp-g)}
#kp .kp-price{display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin:0 0 4px}
#kp .kp-price b{font-size:40px;font-weight:800;color:var(--kp-o);letter-spacing:-.02em;line-height:1}
#kp .kp-price s{font-size:20px;color:#8a948b;font-weight:600}
#kp .kp-off{background:#d63b2f;color:#fff;font-weight:800;font-size:14px;padding:4px 9px;border-radius:8px}
#kp .kp-note{font-size:13px;color:var(--kp-mut);margin:0 0 14px}
#kp .kp-desc{font-size:16px;line-height:1.55;color:#2c3a2f;margin:0 0 12px}
#kp .kp-ul{list-style:none;margin:0 0 20px;padding:0}
#kp .kp-ul li{position:relative;padding-left:28px;margin:7px 0;font-weight:700;font-size:15px}
#kp .kp-ul li:before{content:"✓";position:absolute;left:0;top:-1px;width:20px;height:20px;border-radius:6px;background:var(--kp-g2);color:var(--kp-g);font-size:13px;text-align:center;line-height:20px;font-weight:800}
#kp .kp-lbl{font-size:13px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:var(--kp-mut);margin:0 0 10px}
#kp .kp-opts{display:grid;gap:12px;margin:0 0 16px}
#kp .kp-opt{position:relative;display:grid;grid-template-columns:24px minmax(0,1fr) auto;gap:12px;align-items:center;background:#fff;border:2px solid var(--kp-line);
 border-radius:18px;padding:14px 16px;cursor:pointer;transition:border-color .2s,box-shadow .2s,background .2s;margin:0}
#kp .kp-opt input{position:absolute;opacity:0;pointer-events:none}
#kp .kp-dot{width:22px;height:22px;border-radius:50%;border:2px solid #b9c6b4;position:relative;background:#fff}
#kp .kp-opt.on{border-color:var(--kp-o);background:#fffaf4;box-shadow:0 8px 24px rgba(232,115,26,.14)}
#kp .kp-opt.on .kp-dot{border-color:var(--kp-o)}
#kp .kp-opt.on .kp-dot:after{content:"";position:absolute;inset:4px;border-radius:50%;background:var(--kp-o)}
#kp .kp-ot{font-weight:800;font-size:17px;line-height:1.2}
#kp .kp-os{font-size:13px;color:var(--kp-mut);margin-top:2px}
#kp .kp-or{text-align:right;white-space:nowrap}
#kp .kp-or b{display:block;font-size:19px;font-weight:800}
#kp .kp-or s{font-size:13px;color:#8a948b;margin-right:6px}
#kp .kp-or i{font-style:normal;background:#d63b2f;color:#fff;font-size:11px;font-weight:800;padding:2px 6px;border-radius:6px}
#kp .kp-gift{grid-column:2 / 4;display:flex;align-items:center;gap:10px;margin-top:2px;padding-top:10px;border-top:1px dashed var(--kp-line);font-size:13px;font-weight:800;color:var(--kp-g)}
#kp .kp-gift img{width:34px;height:34px;border-radius:8px;object-fit:cover;flex:0 0 34px}
#kp .kp-gift span{flex:1}
#kp .kp-gift em{font-style:normal;color:#8a948b;font-weight:700}
#kp .kp-rib{position:absolute;top:-11px;right:14px;font-size:11px;font-weight:800;letter-spacing:.03em;text-transform:uppercase;color:#fff;background:var(--kp-o);padding:3px 10px;border-radius:999px}
#kp .kp-rib.g{background:var(--kp-g)}
#kp .kp-cta{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;text-decoration:none;color:#fff!important;font-weight:800;font-size:19px;
 padding:18px 22px;border-radius:999px;background:linear-gradient(180deg,var(--kp-o1),var(--kp-o2));box-shadow:0 12px 28px rgba(194,78,6,.32);transition:transform .15s}
#kp .kp-cta:hover{transform:translateY(-1px)}
#kp .kp-cta small{display:block;font-size:12px;font-weight:700;opacity:.9}
#kp .kp-ctas{text-align:center;font-size:13px;color:var(--kp-mut);margin:8px 0 14px}
#kp .kp-trust{display:flex;flex-wrap:wrap;gap:8px 16px;justify-content:center;font-size:13px;font-weight:700;color:#2c3a2f}
@media (max-width:900px){
 #kp{padding:12px 0 32px}
 #kp .kp-in{grid-template-columns:minmax(0,1fr);gap:18px;padding:0 14px}
 #kp .kp-gal{position:relative;top:0}
 #kp .kp-main{border-radius:20px}
 #kp .kp-th{flex-basis:58px;height:58px}
 #kp h1.kp-h1{font-size:29px}
 #kp .kp-sub{font-size:17px}
 #kp .kp-price b{font-size:34px}
 #kp .kp-opt{padding:13px 12px;gap:10px}
 #kp .kp-ot{font-size:16px}
 #kp .kp-or b{font-size:17px}
 #kp .kp-cta{font-size:17px;padding:16px 18px}
}
.kp-cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:18px;margin:26px 0 8px;font-family:Manrope,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#15291b}
.kp-card{position:relative;background:#fff;border:2px solid #dfe9d6;border-radius:24px;overflow:visible;display:flex;flex-direction:column;box-shadow:0 10px 30px rgba(21,41,27,.08)}
.kp-card.hot{border-color:#e8731a;box-shadow:0 16px 38px rgba(232,115,26,.18)}
.kp-card .kp-ci{aspect-ratio:5/4;border-radius:22px 22px 0 0;overflow:hidden;background:#f3f8ee}
.kp-card .kp-ci img,.kp-card .kp-ci video{width:100%;height:100%;object-fit:cover;display:block}
.kp-card .kp-ci{position:relative}
.kp-card .kp-ci img{animation:kpKen 9s ease-in-out infinite alternate;transform-origin:50% 60%;will-change:transform}
.kp-card:nth-child(2) .kp-ci img{animation-delay:-2.2s}.kp-card:nth-child(3) .kp-ci img{animation-delay:-4.4s}.kp-card:nth-child(4) .kp-ci img{animation-delay:-6.6s}
.kp-card .kp-ci::after{content:"";position:absolute;inset:0;pointer-events:none;background:linear-gradient(115deg,rgba(255,255,255,0) 38%,rgba(255,255,255,.5) 50%,rgba(255,255,255,0) 62%) 0 0/260% 100% no-repeat;animation:kpShine 6s ease-in-out infinite}
.kp-card:nth-child(2) .kp-ci::after{animation-delay:1.5s}.kp-card:nth-child(3) .kp-ci::after{animation-delay:3s}.kp-card:nth-child(4) .kp-ci::after{animation-delay:4.5s}
@keyframes kpKen{0%{transform:scale(1) translate(0,0)}100%{transform:scale(1.09) translate(-1.5%,-1.2%)}}
@keyframes kpShine{0%,55%{background-position:160% 0}100%{background-position:-60% 0}}
@media (prefers-reduced-motion:reduce){.kp-card .kp-ci img,.kp-card .kp-ci::after{animation:none}}
.kp-card .kp-cb{padding:16px 16px 18px;display:flex;flex-direction:column;gap:6px;flex:1;text-align:center}
.kp-card h3{margin:0;font-size:22px;font-weight:800;line-height:1.15;color:#15291b}
.kp-card .kp-cs{font-size:14px;color:#5d6b5f;font-weight:600}
.kp-card .kp-cg{display:flex;align-items:center;justify-content:center;gap:8px;font-size:13px;font-weight:800;color:#2f8a16;margin:4px 0;text-align:left;line-height:1.25}
.kp-card .kp-cg img{width:30px;height:30px;border-radius:7px;object-fit:cover}
.kp-card .kp-sv{font-size:14px;font-weight:800;color:#2f8a16}
.kp-card .kp-cp{margin-top:auto;padding-top:8px}
.kp-card .kp-cp b{display:block;font-size:32px;font-weight:800;color:#e8731a;line-height:1.05}
.kp-card .kp-cp s{font-size:15px;color:#8a948b;font-weight:600}
.kp-card .kp-cu{font-size:13px;color:#5d6b5f;margin-top:2px}
.kp-card .kp-cbtn{display:block;margin-top:12px;text-decoration:none;color:#fff!important;font-weight:800;font-size:15px;padding:13px 10px;border-radius:999px;background:linear-gradient(180deg,#f7861f,#c24e06);box-shadow:0 8px 20px rgba(194,78,6,.25)}
.kp-card .kp-rib{position:absolute;top:-13px;left:50%;transform:translateX(-50%);white-space:nowrap;font-size:12px;font-weight:800;text-transform:uppercase;color:#fff;background:#e8731a;padding:4px 12px;border-radius:999px;z-index:2}
.kp-card .kp-rib.g{background:#2f8a16}
.kp-card .kp-badge{position:absolute;top:12px;right:12px;background:#2f8a16;color:#fff;font-weight:800;font-size:15px;padding:6px 10px;border-radius:999px;z-index:2}
@media (max-width:1000px){.kp-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:22px 14px}}
@media (max-width:560px){.kp-cards{grid-template-columns:1fr;gap:22px}.kp-card h3{font-size:21px}}
"""

JS = r"""
(function(){var r=document.getElementById('kp');if(!r)return;
var q=location.search||'';
function go(u){return u+(q?(u.indexOf('?')>-1?'&'+q.slice(1):q):'');}
var slides=[].slice.call(r.querySelectorAll('.kp-main img')),th=[].slice.call(r.querySelectorAll('.kp-th')),cur=0;
function show(i){if(!slides.length)return;cur=(i+slides.length)%slides.length;slides.forEach(function(s,k){s.classList.toggle('on',k===cur);});th.forEach(function(t,k){t.classList.toggle('on',k===cur);});
 var t=th[cur];if(t&&t.parentNode){var p=t.parentNode;p.scrollLeft=t.offsetLeft-p.clientWidth/2+t.clientWidth/2;}}
th.forEach(function(t,k){t.addEventListener('click',function(){show(k);});});
var pv=r.querySelector('.kp-prev'),nx=r.querySelector('.kp-next');pv&&pv.addEventListener('click',function(){show(cur-1);});nx&&nx.addEventListener('click',function(){show(cur+1);});
var sx=null,m=r.querySelector('.kp-main');if(m){m.addEventListener('touchstart',function(e){sx=e.touches[0].clientX;},{passive:true});
 m.addEventListener('touchend',function(e){if(sx===null)return;var d=e.changedTouches[0].clientX-sx;if(Math.abs(d)>40)show(cur+(d<0?1:-1));sx=null;},{passive:true});}
var opts=[].slice.call(r.querySelectorAll('.kp-opt')),cta=r.querySelector('.kp-cta'),pb=r.querySelector('.kp-price b'),ps=r.querySelector('.kp-price s'),po=r.querySelector('.kp-price .kp-off'),pn=r.querySelector('.kp-note');
function pick(o){opts.forEach(function(x){x.classList.toggle('on',x===o);var i=x.querySelector('input');if(i)i.checked=(x===o);});
 var d=o.dataset;pb.textContent=d.p;if(d.o){ps.textContent=d.o;ps.style.display='';po.textContent=d.d;po.style.display='';}else{ps.style.display='none';po.style.display='none';}
 pn.textContent=d.n;cta.setAttribute('href',go(d.u));var s=+d.s;if(!isNaN(s))show(s);}
opts.forEach(function(o){o.addEventListener('click',function(e){e.preventDefault();pick(o);});});
var on=r.querySelector('.kp-opt.on')||opts[0];if(on)pick(on);
[].forEach.call(document.querySelectorAll('.kp-cbtn'),function(a){a.setAttribute('href',go(a.getAttribute('href')));});
})();
"""

def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace('"', "&quot;")

def build(lang):
    t = L[lang]
    img = lambda n: f"{OLD}bvkrem-{lang}-{n}.webp"
    new11 = f"{NEW}bvkrem-{lang}-11.webp"
    gift = f"{NEW}gift-naplasti-{lang}.webp"
    gallery = [img("04"), img("24"), new11, img("25"), img("26"), img("33"), img("19"), img("37")]
    pack_slide = [1, 2, 3, 4]
    g = []
    g.append('<section id="kp" class="kp" aria-label="' + esc(t["alt"]) + '"><div class="kp-in">')
    # gallery
    g.append('<div class="kp-gal"><div class="kp-main">')
    for i, u in enumerate(gallery):
        cls = "on" if i == 0 else ""
        if u.endswith("-37.webp"):
            cls = (cls + " kp-fit").strip()
        load = 'fetchpriority="high"' if i == 0 else 'loading="lazy"'
        g.append(f'<img src="{u}" alt="{esc(t["alt"])}" {load} width="960" height="768"' + (f' class="{cls}"' if cls else '') + '>')
    g.append('<button type="button" class="kp-nav kp-prev" aria-label="‹">‹</button><button type="button" class="kp-nav kp-next" aria-label="›">›</button>')
    g.append('</div><div class="kp-thumbs">')
    for i, u in enumerate(gallery):
        g.append(f'<button type="button" class="kp-th{" on" if i==0 else ""}" aria-label="{i+1}"><img src="{u}" alt="" loading="lazy" width="66" height="66"></button>')
    g.append('</div></div>')
    # info
    p = t["packs"][DEFAULT]
    g.append('<div class="kp-info">')
    g.append(f'<span class="kp-kick">{esc(t["kicker"])}</span>')
    g.append(f'<p class="kp-brand">{esc(t["brand"])}</p><h1 class="kp-h1">{esc(t["h1"])}</h1>')
    g.append(f'<p class="kp-sub">{t["sub"]}</p>')
    g.append(f'<div class="kp-price"><b>{p[2]}</b><s>{p[3] or ""}</s><span class="kp-off">{p[4] or ""}</span></div>')
    g.append(f'<p class="kp-note">{esc(t["note"].format(t=p[0], per=p[5]))}</p>')
    g.append(f'<p class="kp-desc">{esc(t["desc"])}</p><ul class="kp-ul">' + "".join(f"<li>{esc(b)}</li>" for b in t["bullets"]) + "</ul>")
    g.append(f'<p class="kp-lbl">{esc(t["choose"])}</p><div class="kp-opts" role="radiogroup">')
    for i, (tt, ss, pr, old, off, per, n) in enumerate(t["packs"]):
        on = " on" if i == DEFAULT else ""
        note = t["note"].format(t=tt, per=per)
        data = f'data-u="{URLS[i]}" data-p="{pr}" data-o="{old or ""}" data-d="{off or ""}" data-n="{esc(note)}" data-s="{pack_slide[i]}"'
        g.append(f'<label class="kp-opt{on}" {data}><input type="radio" name="kp-pack"{" checked" if i==DEFAULT else ""}><span class="kp-dot"></span>')
        if i == 2:
            g.append(f'<span class="kp-rib">{esc(t["hot"])}</span>')
        if i == 3:
            g.append(f'<span class="kp-rib g">{esc(t["best"])}</span>')
        g.append(f'<span><span class="kp-ot">{esc(tt)}</span><span class="kp-os" style="display:block">{esc(ss)} · {esc(per)}</span></span>')
        right = f'<b>{pr}</b>' + (f'<s>{old}</s><i>{off}</i>' if old else "")
        g.append(f'<span class="kp-or">{right}</span>')
        if GIFT[i]:
            g.append(f'<span class="kp-gift"><img src="{gift}" alt="{esc(t["giftalt"])}" loading="lazy" width="34" height="34"><span>{esc(t["gift"])}</span><em>{esc(t["free"])}</em></span>')
        g.append('</label>')
    g.append('</div>')
    g.append(f'<a class="kp-cta" href="{URLS[DEFAULT]}">{esc(t["cta"])} <span aria-hidden="true">→</span></a>')
    g.append(f'<p class="kp-ctas">{esc(t["ctasub"])}</p>')
    g.append('<div class="kp-trust">' + "".join(f"<span>{esc(x)}</span>" for x in t["trust"]) + '</div>')
    g.append('</div></div></section>')
    hero = "<style>" + CSS + "</style>\n" + "".join(g) + "\n<script>" + JS + "</script>"

    # offer cards (replace div.bv-packs)
    c = ['<div class="kp-cards">']
    pimg = [img("24"), new11, img("25"), img("26")]
    for i, (tt, ss, pr, old, off, per, n) in enumerate(t["packs"]):
        hot = " hot" if i == 2 else ""
        c.append(f'<article class="kp-card{hot}">')
        if i == 2: c.append(f'<span class="kp-rib">{esc(t["hot"])}</span>')
        if i == 3: c.append(f'<span class="kp-rib g">{esc(t["best"])}</span>')
        if off: c.append(f'<span class="kp-badge">{off}</span>')
        c.append(f'<div class="kp-ci"><img src="{pimg[i]}" alt="{esc(t["alt"])} – {esc(tt)}" loading="lazy" width="960" height="768"></div>')
        c.append(f'<div class="kp-cb"><h3>{esc(tt)}</h3><div class="kp-cs">{esc(ss)}</div>')
        if GIFT[i]:
            c.append(f'<div class="kp-cg"><img src="{gift}" alt="{esc(t["giftalt"])}" loading="lazy" width="30" height="30"><span>{esc(t["gshort"])}</span></div>')
        if t["savings"][i]:
            c.append(f'<div class="kp-sv">✓ {esc(t["saving"].format(s=t["savings"][i]))}</div>')
        c.append(f'<div class="kp-cp"><b>{pr}</b>' + (f'<s>{old}</s>' if old else '') + f'<div class="kp-cu">{esc(per)}</div>')
        c.append(f'<a class="kp-cbtn" href="{URLS[i]}">{esc(t["pick"])}</a></div></div></article>')
    c.append('</div>')
    cards = "".join(c)
    return hero, cards

for lang in L:
    hero, cards = build(lang)
    open(os.path.join(OUT, f"pdp-{lang}.html"), "w").write(hero)
    open(os.path.join(OUT, f"cards-{lang}.html"), "w").write(cards)
    print(lang, len(hero), len(cards))
