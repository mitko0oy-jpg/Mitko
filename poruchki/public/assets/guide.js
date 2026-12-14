import {api, esc, ICONS} from "./app.js";
import {pages} from "./guide-pages.js";

const $=id=>document.getElementById(id);
let level=0, index=0, focus=0, role="", first=false, loaded=false, open=true;
const position=()=>Math.max(0,pages.findIndex(p=>p.id===location.hash.slice(1)));
function frame(p,large=false) {
  return `<div class="g-frame"><img src="/assets/guide/${p.id}.${["dashboard","carts"].includes(p.id)?"svg":"webp"}" width="1200" height="760" alt="${esc(p.path)} с примерни данни">
    ${p.tips.map(([label,_,x,y,w,h],i)=>`<button type="button" class="spot" data-tip="${i}" style="left:${x/12}%;top:${y/7.6}%;width:${w/12}%;height:${h/7.6}%" aria-label="${esc(label)}"><b>${i+1}</b></button>`).join("")}
    ${large?"":'<button class="zoom-hit" aria-label="Увеличи снимката" type="button"></button>'}</div>`;
}
function highlight(n) {
  focus=n;
  document.querySelectorAll("[data-tip]").forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.tip)===n)));
}
function buttons() {
  const admin=role==="admin"&&level===4, guest=!role;
  $("skip").textContent=first?"Към настройката →":guest?"Вход →":"Към OrderDesk →";
  $("next").textContent=index<pages.length-1?"Напред →":admin?"Към настройката →":guest&&open?"Регистрация →":"Готово →";
  $("prev").disabled=index===0;
}
function render(i) {
  index=i;
  const p=pages[i];
  $("slide").innerHTML=`<div class="g-intro" aria-live="polite">
      <div class="g-path">${ICONS[p.icon]}${esc(p.path)}</div>
      <h1>${esc(p.title)}</h1><p>${esc(p.intro)}</p></div>
    <div class="g-demo">
      ${frame(p)}
      <div class="g-caption"><span>Примерни данни</span><button type="button" id="bigger">⤢ &nbsp;Увеличи</button></div>
    </div>
    <div class="g-tips">${p.tips.map(([name,detail],n)=>`<button type="button" data-tip="${n}"><b>${n+1}</b><span><strong>${esc(name)}</strong>${esc(detail)}</span></button>`).join("")}</div>`;
  $("counter").textContent=`${i+1} от ${pages.length}`;
  $("meter").innerHTML=pages.map((_,n)=>`<i class="${n<=i?"filled":""}"></i>`).join("");
  buttons();
  highlight(0);
  $("bigger").onclick=$("slide").querySelector(".zoom-hit").onclick=()=>{
    $("zoomTitle").textContent=p.path;
    $("enlarge").innerHTML=frame(p,true);
    $("zoom").showModal();
    highlight(focus);
    $("enlarge").querySelector('[aria-pressed="true"]').scrollIntoView({block:"nearest",inline:"center"});
  };
}
function go(i) {
  if(i<0||i>=pages.length)return;
  history.replaceState(null,"","#"+pages[i].id);
  render(i);
  window.scrollTo(0,0);
}
$("topics").innerHTML=ICONS.guide+"Всички теми";
$("topics").onclick=()=>{
  $("chapters").innerHTML=pages.map((p,n)=>`<button type="button" data-index="${n}" aria-current="${n===index?"step":"false"}">${ICONS[p.icon]}<span>${esc(p.path)}</span></button>`).join("");
  $("contents").showModal();
};
document.addEventListener("click",e=>{
  const b=e.target.closest("button");
  if(b?.hasAttribute("data-tip"))highlight(Number(b.dataset.tip));
  if(b?.hasAttribute("data-index")){ $("contents").close();go(Number(b.dataset.index)); }
  if(b?.closest(".g-head"))b.closest("dialog").close();
  if(e.target.matches("dialog"))e.target.close();
});
const ready=api("/api/auth/me").then(async me=>{
  role=me.user?.role||"";
  open=me.registrationOpen===true;
  level=me.user?.plan?.level || 0;
  if(role==="admin" && level===4)first=!!(await api("/api/onboarding/entry")).guide;
  loaded=true;
}).catch(()=>{}).finally(buttons);
async function finish(end) {
  $("next").disabled=$("skip").disabled=true;
  try {
    await ready;
    if(!loaded)throw new Error("Провери връзката си и презареди инструкциите.");
    if(first)await api("/api/onboarding/guide",{method:"POST",body:{}});
    location.assign(!role?(end&&open?"/registracia/":"/vhod/"):role==="partner"?"/poruchki/":role==="admin"&&level===4&&(first||end)?"/asistent/":level===1?"/poruchki/":"/");
  } catch(e) {
    $("g-error").hidden=false;
    $("g-error").textContent=e.message;
    $("next").disabled=$("skip").disabled=false;
  }
}
$("skip").onclick=()=>finish(false);
$("prev").onclick=()=>go(index-1);
$("next").onclick=()=>index===pages.length-1?finish(true):go(index+1);
addEventListener("keydown",e=>{
  if(document.querySelector("dialog[open]")||e.altKey||e.ctrlKey||e.metaKey)return;
  if(e.key==="ArrowLeft")go(index-1);
  if(e.key==="ArrowRight")go(index+1);
});
let touch;
$("slide").addEventListener("touchstart",e=>touch=e.touches.length===1?e.touches[0]:null,{passive:true});
$("slide").addEventListener("touchend",e=>{
  if(!touch)return;
  const dx=e.changedTouches[0].clientX-touch.clientX, dy=e.changedTouches[0].clientY-touch.clientY;
  if(Math.abs(dx)>65&&Math.abs(dx)>Math.abs(dy)*2)go(index+(dx<0?1:-1));
  touch=null;
},{passive:true});
addEventListener("hashchange",()=>render(position()));
render(position());
