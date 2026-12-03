// ConvertBuilder editor helpers (run inside https://<site>.convertbuilder.com/me/website)
window.__cb = {
  sleep: ms => new Promise(r => setTimeout(r, ms)),
  vis: e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; },
  async waitFor(fn, ms = 8000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = fn(); if (v) return v; await this.sleep(250); } return null; },
  setVal(el, v) {
    const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, v);
    ['input', 'change', 'keyup', 'blur'].forEach(t => el.dispatchEvent(new Event(t, { bubbles: true })));
  },
  headings(name) { return [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(h => h.textContent.trim() === name && this.vis(h) && h.getBoundingClientRect().x < 700); },
  async openPanel() {
    if (this.headings('Funnel Steps & Controls').length) return;
    const l = [...document.querySelectorAll('a')].find(a => a.textContent.indexOf('Funnel Steps & Controls') >= 0 && this.vis(a));
    l && l.click(); await this.sleep(3000);
  },
  async steps() { await this.openPanel(); return [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(x => this.vis(x) && x.getBoundingClientRect().x < 700).map(x => x.textContent.trim()).filter(t => t.length < 40); },
  // open the n-th (0-based) step with this name
  async openStep(name, nth = 0) {
    await this.openPanel();
    const h = await this.waitFor(() => this.headings(name)[nth], 6000);
    if (!h) return 'step not found: ' + name;
    h.scrollIntoView({ block: 'center' }); await this.sleep(300); h.click(); await this.sleep(3500);
    return 'opened ' + name + '#' + nth;
  },
  async pageDialog() {
    let lk = [...document.querySelectorAll('a')].find(a => a.textContent.indexOf('Отваряне на SEO') >= 0 && this.vis(a));
    if (!lk) {
      const seo = [...document.querySelectorAll('a')].find(a => a.textContent.trim() === 'SEO' && this.vis(a));
      if (!seo) return null;
      seo.click();
      lk = await this.waitFor(() => [...document.querySelectorAll('a')].find(a => a.textContent.indexOf('Отваряне на SEO') >= 0 && this.vis(a)), 6000);
    }
    if (!lk) return null;
    lk.click();
    return await this.waitFor(() => [...document.querySelectorAll('input[name=pageTitle]')].find(i => this.vis(i)), 6000);
  },
  field(n) { return [...document.querySelectorAll(`input[name=${n}],textarea[name=${n}]`)].find(i => this.vis(i)); },
  async saveDialog() {
    const sv = [...document.querySelectorAll('a,button,div,span')].filter(e => e.textContent.trim() === 'Запази' && this.vis(e) && e.children.length === 0);
    const pick = sv.find(e => { const r = e.getBoundingClientRect(); return r.top > 400 && r.left > 600 && r.left < 1000; });
    if (!pick) return false;
    pick.click(); await this.sleep(2500); return true;
  },
  // set page name / url / SEO title / description on the open step
  async setPage({ name, url, title, desc } = {}) {
    const ti = await this.pageDialog(); if (!ti) return 'no page dialog';
    const before = { name: (this.field('pageName') || {}).value, url: (this.field('pageUrl') || {}).value, title: ti.value };
    if (name != null && this.field('pageName')) this.setVal(this.field('pageName'), name);
    if (url != null && this.field('pageUrl')) this.setVal(this.field('pageUrl'), url);
    if (title != null) this.setVal(ti, title);
    if (desc != null && this.field('description')) this.setVal(this.field('description'), desc);
    await this.sleep(300);
    const ok = await this.saveDialog();
    return JSON.stringify({ before, saved: ok });
  },
  async publish() {
    const b = await this.waitFor(() => [...document.querySelectorAll('button')].find(x => /непубликуван/.test(x.textContent) && this.vis(x)), 5000);
    if (!b) return 'nothing to publish';
    b.click();
    const p = await this.waitFor(() => [...document.querySelectorAll('a,button')].find(x => /^Публикуване на/.test(x.textContent.trim()) && this.vis(x)), 10000);
    if (!p) return 'no publish button';
    const label = p.textContent.trim(); p.click(); await this.sleep(4000);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return 'published: ' + label;
  },
  async saveTop() {
    const s = [...document.querySelectorAll('a')].find(a => a.textContent.trim() === 'Запази' && this.vis(a) && a.getBoundingClientRect().top < 120);
    if (!s) return false; s.click(); await this.sleep(3000); return true;
  },
};
'cb ready';
