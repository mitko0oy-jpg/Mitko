// Run with node --test test/10-probni-izpita.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const js = readFileSync(new URL('../public/karti-nvo/10-probni-izpita.js', import.meta.url), 'utf8');
const item = (properties = {}) => ({
  textContent:'', innerHTML:'', hidden:false,
  setAttribute(k,v) {this[k]=v}, removeAttribute(k) {delete this[k]},
  appendChild(child) {this.child=child},
  insertAdjacentHTML(where,text) {this.innerHTML+=text},
  addEventListener(type, cb) {this[type]=cb},
  ...properties
});
function fixture(path) {
  const title=item({textContent:'105 минути за преразказ'}), desc=item();
  title.parentElement=item({querySelector:()=>desc});
  const print=item({textContent:'Поръчай книгата',replaceWith(el){this.replaced=el}});
  const header=item({textContent:'Поръчай печатното помагало',parentElement:item()});
  const cta=item(), summary=item(), shipping=item(), fields=[item(),item(),item()];
  const offer=item({querySelector:s=>({'.sum10 p':summary,'.sum10 small':shipping,'.sum10 a':cta}[s]),querySelectorAll:()=>fields});
  const paper=item({querySelector:s=>s.includes('poruchka10')?print:null});
  const hero=item({after(element){this.cards=element}});
  const elements={'.hero10':hero,'.order10':paper,'#poruchka10':item({querySelector:()=>header})};
  const root=item({querySelector:s=>elements[s]||null,querySelectorAll:s=>s==='.steps10 h3'?[title]:[]});
  const document={currentScript:{getAttribute:()=>path},getElementById:()=>root,
    createElement:tag=>tag==='section'?offer:item()};
  runInNewContext(js, {document,window:item()});
  return {title,desc,hero,offer,print,header,fields,cta,summary,shipping};
}
test('Module II includes reading in its 90 minutes',()=>{
  const {title,desc}=fixture(null);
  assert.match(title.textContent,/90 минути/);
  assert.match(desc.textContent,/15 минути.+75 минути/);
  assert.doesNotMatch(desc.textContent,/105/);
});
test('One optional book with each verified selection of decks; clear restores print',()=>{
  const {print,header,offer,hero,fields,cta,summary,shipping}=fixture(null);
  assert.equal(hero.cards,offer);
  assert.equal(cta.hidden,true);
  assert.equal(print.href,'#poruchka10');
  const expected=['','lit-1','ezik-1','duo','mat-1','lit-mat','ezik-mat','trio'];
  const total=['','32,80','32,80','47,80','32,80','47,80','47,80','57,70'];
  for(let m=7;m>=0;m--){
    fields.forEach((f,i)=>f.checked=!!(m & (1<<i)));
    offer.change();
    if (!m) {
      assert.equal(cta.href,undefined);
      assert.equal(cta.hidden,true);
      assert.equal(print.href,'#poruchka10');
      assert.equal(header.textContent,'Поръчай печатното помагало');
      continue;
    }
    assert.equal(cta.hidden,false);
    assert.equal(cta.href,'/komplekt/poruchka?p='+expected[m]+'&x=izpiti');
    assert.equal(cta.textContent.endsWith(total[m]+' €'),true);
    assert.equal(summary.textContent.includes('7,90 €'),true);
    assert.equal(shipping.textContent.includes('Безплатна'),m===7);
    assert.equal(print.href,'#karti10');
    assert.equal(header.textContent,'Само печатната книга');
  }
});
test('No PDF button without a dedicated local path',()=>{
  for(const path of [null,'','//example.org','/komplekt/poruchka','/10-probni-izpita','https://example.org','/x" bad']){
    assert.equal(fixture(path).print.replaced,undefined);
  }
  const {print,header}=fixture('/test-pdf-checkout');
  assert.match(print.replaced.innerHTML,/href="\/test-pdf-checkout"/);
  assert.match(print.replaced.innerHTML,/с карта или по банков път/);
  assert.match(header.parentElement.innerHTML,/9,90\s€/);
  assert.match(print.replaced.innerHTML,/без преразказ/);
});
