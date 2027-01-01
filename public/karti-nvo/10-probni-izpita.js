// EDU BEL · /10-probni-izpita. Load after the #bel10 block.
// data-pdf-checkout is the same-site checkout for the digital product only.
// Set it after verifying the file, card and bank transfer in ConvertBuilder.
// The existing physical checkout is always available, even if this script fails.
(function () {
  'use strict';
  const src = document.currentScript;
  const pdfPath = src && src.getAttribute('data-pdf-checkout');
  const media = 'https://cdn.jsdelivr.net/gh/mitko0oy-jpg/mitko@e17e8349391350ba68725a6a6145a62facb663ac/public/karti-nvo/media/';
  const decks = [
    ['Литература', 40, 'literatura'],
    ['Български език', 40, 'ezik'],
    ['Математика', 50, 'matematika']
  ];
  // Bit order matches decks. Same package names as store-config.js and /produkti.
  const packages = ['', 'lit-1', 'ezik-1', 'duo', 'mat-1', 'lit-mat', 'ezik-mat', 'trio'];
  const price = cents => (cents / 100).toFixed(2).replace('.', ',') + ' €';
  function offer(mask) {
    const count = decks.filter((_, i) => mask & (1 << i)).length;
    const book = count ? 790 : 990;
    const cards = [0, 2490, 3990, 4980][count];
    return { count, book, cards, total: book + cards,
      href: count ? '/komplekt/poruchka?p=' + packages[mask] + '&x=izpiti' : '#poruchka10' };
  }

  function mount() {
    const root = document.getElementById('bel10');
    if (!root || root.querySelector('#karti10')) return;
    const order = root.querySelector('.order10');
    const hero = root.querySelector('.hero10');
    const checkout = root.querySelector('#poruchka10');
    if (!order || !hero || !checkout) return;

    const step = Array.from(root.querySelectorAll('.steps10 h3')).find(h => /за преразказ/.test(h.textContent));
    if (step) {
      step.textContent = '90 минути за преразказ';
      const text = step.parentElement.querySelector('p');
      if (text) text.textContent = 'Вторият модул носи до 35 точки. След прослушването детето има 15 минути да прочете текста и още 75 минути да напише и провери преразказа си.';
    }

    const style = document.createElement('style');
    style.textContent = `
      #bel10 .pick10 {display:flex;flex-wrap:wrap;gap:12px;align-items:flex-start}
      #bel10 .pick10>div {flex:1 1 202px;min-width:0}
      #bel10 .pick10 .btn10 {width:100%;margin:0;justify-content:center;text-align:center;padding:15px 12px;gap:8px;box-sizing:border-box;font-size:16px}
      #bel10 .pick10 .pdf10 {background:#1d2340;color:white;box-shadow:0 4px 0 #111633}
      #bel10 .pick10 .note10 {font-size:14px;line-height:1.45;margin:12px 0 0}
      #bel10 .jump10 {display:flex;flex-wrap:wrap;gap:8px 22px;align-items:center;margin-top:16px}
      #bel10 .jump10 a,#bel10 .switch10 {display:inline-block;color:#0b4a40;text-decoration:underline;text-underline-offset:4px;font-size:15px;font-weight:650;margin:0}
      #bel10 .checkout10 .switch10 {color:white;margin-top:8px}
      #bel10 #karti10 {background:#eef1e7;border-block:1px solid #d5dacd;scroll-margin-top:15px;padding:32px 0 28px}
      #bel10 #karti10 h2 {font-size:clamp(25px,3vw,34px);line-height:1.14;letter-spacing:-.025em;color:#1d2340;margin:0 0 8px}
      #bel10 #karti10 p {margin:0;font:inherit;line-height:1.5;color:#42495d}
      #bel10 #karti10 .decks10 {display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:20px 0 16px}
      #bel10 #karti10 label {display:flex;align-items:center;gap:clamp(8px,1vw,16px);min-width:0;cursor:pointer;background:#fffdf9;border:2px solid #d2d7cd;border-radius:16px;padding:14px;box-sizing:border-box;line-height:1.25;color:#1d2340;font-size:clamp(16px,1.42vw,20px)}
      #bel10 #karti10 label:hover,#bel10 #karti10 label:has(:checked) {border-color:#0b4a40}
      #bel10 #karti10 label:has(:checked){background:#e2f5e9}
      #bel10 #karti10 label:focus-within,#bel10 #karti10 a:focus-visible {outline:3px solid #216492;outline-offset:3px}
      #bel10 #karti10 img {display:block;width:clamp(48px,5.8vw,82px);height:94px;object-fit:contain;flex:none}
      #bel10 #karti10 input {appearance:auto;position:static;opacity:1;display:block;width:22px;height:22px;margin:0 0 0 auto;accent-color:#0b4a40;flex:none;cursor:pointer}
      #bel10 #karti10 small {display:block;color:#535462;font-size:14px;line-height:1.5;margin-top:3px}
      #bel10 #karti10 .sum10 {display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px}
      #bel10 #karti10 .sum10 .btn10 {font-size:16px;margin:0;max-width:100%;box-sizing:border-box;white-space:normal;text-align:center}
      #bel10 #karti10 [hidden]{display:none!important}
      @media(max-width:860px) {
        #bel10 #karti10 .decks10{grid-template-columns:1fr;gap:9px;margin:14px 0}
        #bel10 #karti10 label{padding:9px 14px;gap:16px;font-size:18px}
        #bel10 #karti10 img{height:64px;width:54px}
        #bel10 #karti10 .sum10 .btn10{width:100%;justify-content:center;padding:14px 12px}
        #bel10 #karti10 {padding:24px 0}
      }
      @media(max-width:520px) {
        #bel10 .pick10>div {flex-basis:100%}
        #bel10 .pick10 .note10 {margin:8px 0 0;text-align:center}
        #bel10 .jump10 {justify-content:center}
      }`;
    root.appendChild(style);

    const paper = order.querySelector('a[href="#poruchka10"]');
    const sample = order.querySelector('a[href="#primer10"]');
    const links = document.createElement('div');
    links.className = 'jump10';
    links.innerHTML = '<a href="#karti10">Добави карти към книгата</a>';
    if (sample) {
      sample.removeAttribute('class');
      links.appendChild(sample);
    }
    const hasPdf = /^\/[a-z0-9][a-z0-9\/-]*$/.test(pdfPath || '') &&
      !['/10-probni-izpita', '/komplekt/poruchka'].includes(pdfPath.replace(/\/$/, ''));
    if (hasPdf && paper) {
      const cost = order.querySelector('.cost10 span');
      if (cost) cost.innerHTML = 'Избери формат<br>Печатна книга или PDF';
      const choices = document.createElement('div');
      choices.className = 'pick10';
      choices.innerHTML = `<div><a class="btn10" href="#poruchka10">Поръчай книгата</a>
        <p class="note10">118 страници · А4 · до изчерпване на наличностите<br>До офис 4,90 € · До адрес 5,90 €<br>Можеш да платиш при получаване.</p></div>
        <div><a class="btn10 pdf10" href="${pdfPath}">Вземи PDF</a>
        <p class="note10">72 страници за разпечатване · задачи 1–25, без преразказ<br>По имейл след плащане с карта или по банков път. Без такса за доставка.</p></div>`;
      order.querySelector('.note10')?.remove();
      paper.replaceWith(choices);
      const first = root.querySelector('.why10 p');
      if (first) first.textContent = 'Детето попълва отговорите направо в книгата. PDF файла разпечатваш вкъщи – целия или само един изпит.';
      // the PDF has the first part of the exam only (tasks 1–25), the retellings are in the printed book
      const retell = Array.from(root.querySelectorAll('.why10 h3')).find(h => /за преразказ/.test(h.textContent));
      if (retell) retell.textContent = '10 текста за преразказ в печатната книга';
      const marks = Array.from(root.querySelectorAll('.why10 h3')).find(h => /Ключ и критерии/.test(h.textContent));
      const marksText = marks && marks.parentElement.querySelector('p');
      if (marksText) marksText.textContent = 'Проверявате отговорите по ключа. В книгата има и опорни моменти и критерии, по които да оцените преразказа.';
      const faq = Array.from(root.querySelectorAll('details summary')).find(s => /Как ще получа/.test(s.textContent));
      if (faq) {
        faq.textContent = 'Как ще получа изпитите?';
        faq.parentElement.querySelector('p').innerHTML = '<strong>Печатна книга.</strong> С доставка до офис на Спиди или Еконт плащаш общо 14,80 €. До адрес със Спиди сумата е 15,80 €. Можеш да платиш и при получаване.';
        faq.parentElement.insertAdjacentHTML('beforeend', '<p><strong>Дигитален вариант (PDF).</strong> Плащаш 9,90 € с карта или по банков път. След потвърждение на плащането получаваш линк по имейл и разпечатваш изпитите. В PDF файла са задачите от 1 до 25 с листове за отговори, ключ и критерии. Преразказите са само в печатната книга.</p>');
      }
      checkout.querySelector('h2')?.parentElement.insertAdjacentHTML('beforeend', '<a class="switch10" href="' + pdfPath + '">Предпочиташ PDF? Вземи го за 9,90 €</a>');
    }
    order.appendChild(links);
    const section = document.createElement('section');
    section.id = 'karti10';
    section.setAttribute('aria-labelledby', 'karti10-title');
    section.innerHTML = `<div class="wrap10">
      <h2 id="karti10-title">Добави карти за НВО към печатната книга</h2>
      <p>С карти книгата струва <strong>7,90 €</strong> вместо 9,90 €. Избери по кои предмети да преговаря детето.</p>
      <div class="decks10" role="group" aria-labelledby="karti10-title">
      ${decks.map(([title, n, image], i) => `<label>
        <img src="${media}kutiya-${image}-mini.webp" width="72" height="94" alt="" loading="lazy">
        <span><b>${title}</b><small>${n} карти</small></span>
        <input type="checkbox" value="${i}" autocomplete="off"></label>`).join('')}
      </div>
      <div class="sum10">
        <div aria-live="polite" aria-atomic="true"><p></p><small></small></div>
        <a class="btn10" hidden></a>
      </div>
    </div>`;
    hero.after(section);
    const inputs = Array.from(section.querySelectorAll('input'));
    const summary = section.querySelector('.sum10 p');
    const shipping = section.querySelector('.sum10 small');
    const button = section.querySelector('.sum10 a');
    const buyPrint = order.querySelector('a[href="#poruchka10"]');
    const checkoutTitle = checkout.querySelector('h2');
    const oldTitle = checkoutTitle?.textContent;
    const oldLabel = buyPrint?.textContent;
    function update() {
      const mask = inputs.reduce((m, input, i) => input.checked ? m | (1 << i) : m, 0);
      const deal = offer(mask);
      if (buyPrint) {
        buyPrint.href = deal.count ? '#karti10' : '#poruchka10';
        buyPrint.textContent = deal.count ? 'Виж комплекта' : oldLabel;
      }
      if (checkoutTitle) checkoutTitle.textContent = deal.count ? 'Само печатната книга' : oldTitle;
      if (deal.count) {
        summary.textContent = 'Книга ' + price(deal.book) + ' + карти ' + price(deal.cards) + ' = ' + price(deal.total);
        shipping.textContent = deal.total >= 4980 ? 'Безплатна доставка' : 'Доставка до офис 4,90 € или до адрес 5,90 €';
        button.href = deal.href;
        button.textContent = 'Книга и карти за ' + price(deal.total);
        button.hidden = false;
      } else {
        summary.textContent = '1 тесте за 24,90 € · 2 за 39,90 € · 3 за 49,80 €';
        shipping.textContent = 'Картите са по избор. За поръчка само на книгата ползвай формата по-долу.';
        button.hidden = true;
        button.removeAttribute('href');
      }
    }
    section.addEventListener('change', update);
    window.addEventListener('pageshow', update);
    update();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, {once:true});
  else mount();
})();
