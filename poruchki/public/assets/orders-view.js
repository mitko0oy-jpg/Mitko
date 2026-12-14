// Optional presentation only. The existing controls own all filter and order state.
const byId = id => document.getElementById(id);
const toggle = byId('odDesign');
const compact = byId('odCompact');
const summary = byId('odSummary');
const key = 'orderdesk.orders.design.v1';
function read(k) {
  try { return localStorage.getItem(k) === '1'; } catch { return false; }
}
function remember(k, on) {
  try { localStorage.setItem(k, on ? '1' : '0'); } catch { /* current page only */ }
}
const metrics = [
  ['new','Нови','M4 5h16v14H4z M4 13h5l1 2h4l1-2h5'],
  ['duplicate','Дублирани','M8 8h12v12H8z M15 5V3H3v12h2'],
  ['prepared','Изготвени','M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10'],
  ['shipped','Изпратени','M2 17V5h12v12H8 M14 9h4l4 5v3h-2 M14 17h2 M8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M20 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0'],
  ['at_office','В офис','M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0'],
  ['soon','Връщат се скоро','M12 3L2 21h20z M12 10v4m0 3v.2']
];
function source(id) {
  return id === 'soon' ? byId(id) : byId('stages').querySelector('[data-stage="'+id+'"]');
}
function sync() {
  if (summary.hidden) return;
  for (const b of summary.children) {
    const input = source(b.dataset.metric);
    const count = input?.closest('label')?.querySelector('.n')?.textContent;
    b.disabled = !input || !count || input.disabled;
    b.querySelector('strong').textContent = count || '–';
    b.setAttribute('aria-pressed', String(!!input?.checked));
  }
}
for (const [id,label,path] of metrics) {
  const b = document.createElement('button');
  b.type = 'button';
  b.dataset.metric = id;
  b.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg><span>'+label+'</span><strong>–</strong>';
  b.onclick = () => { source(id)?.click(); sync(); };
  summary.append(b);
}
const observer = new MutationObserver(sync);
for (const id of ['stages','nSoon']) observer.observe(byId(id), {childList:true,subtree:true,characterData:true});
byId('side').addEventListener('change', sync);
function fold(on) {
  document.body.classList.toggle('od-compact',on);
  compact.setAttribute('aria-expanded',String(!on));
  compact.title = on ? 'Разгъни менюто' : 'Свий менюто';
  compact.setAttribute('aria-label',compact.title);
}
function apply(on) {
  document.body.classList.toggle('od-modern',on);
  toggle.textContent = on ? 'Стар дизайн' : 'Нов дизайн';
  summary.hidden = !on;
  compact.hidden = !on;
  fold(on && read(key+'.compact'));
  sync();
}
compact.onclick = () => {
  const on = !document.body.classList.contains('od-compact');
  fold(on);
  remember(key+'.compact',on);
};
toggle.onclick = () => {
  const on = !document.body.classList.contains('od-modern');
  apply(on);
  remember(key,on);
};
apply(read(key));
toggle.hidden = false;

function drawer() {
  return document.body.classList.contains('od-modern') && matchMedia('(min-width:1300px)').matches;
}
function closeDrawer() {
  byId('side').classList.remove('open');
  byId('filtersBtn').focus();
}
// Don't overwrite the classic view's folded preference when closing the overlay.
byId('closeSide').addEventListener('click', event => {
  if (!drawer()) return;
  event.stopImmediatePropagation();
  closeDrawer();
}, true);
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && drawer() && byId('side').classList.contains('open') &&
      !document.querySelector('dialog[open], .pop:not([hidden])')) closeDrawer();
});
