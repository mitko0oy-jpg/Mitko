import {api,esc as e,shell} from "./app.js";

const $=id=>document.getElementById(id);
const base="/api/onboarding";
const send=(name,body)=>api(base+"/"+name,{method:"POST",body});
const label={site:"Магазин",profile:"Пазар и плащане",store:"Връзка с магазина",choose:"Услуги",review:"Преглед"};
const pay={both:"С карта и при доставка",cod:"Само при доставка",card:"Само с карта"};
const platforms={convertbuilder:"ConvertBuilder",shopify:"Shopify",woocommerce:"WooCommerce",other:"Друга платформа"};
const statusLabel={configured:"Вече е настроено",missing:"Чака достъп",restricted:"Нужна е отделна настройка",attention:"За проверка",error:"Има грешка"};
const btn=(a,t,cl="")=>`<button type="button" class="btn ${cl}" data-action="${a}">${e(t)}</button>`;
const link=(href,t)=>`<a href="${e(href)}" target="_blank" rel="noopener noreferrer">${e(t)} ↗</a>`;
const field=(key,t,v="",type="text",max=200)=>`<label>${e(t)}<input name="${key}" type="${type}" required maxlength="${max}" value="${e(v)}" spellcheck="false" autocomplete="${type==="password"?"new-password":"off"}"></label>`;
const select=(key,t,list,v)=>`<label>${e(t)}<select required name="${key}">${Object.entries(list).map(([k,s])=>`<option value="${e(k)}" ${k===v?"selected":""}>${e(s)}</option>`).join("")}</select></label>`;
const box=t=>`<div class="ob-box">${t}</div>`;
let state,d,providerMap,detected=[],busy=false,questionID=0;
const selected=()=>state.shops.find(x=>x.id===d.shop);
const market=()=>state.markets.find(x=>x.id===d.market);
const status=id=>id==="bigarena"?(selected()?.bigarena||"missing"):state.statuses[id]||"missing";
const ordered=()=>state.providers.slice().sort((a,b)=>rank(a)-rank(b));
function rank(p){
  if(p.group!=="Доставка")return 5;
  if(detected.includes(p.id))return 0;
  return (d.market==="BG"?["speedy","econt","bigarena","nextlevel"]:["bigarena","nextlevel","speedy","econt"]).indexOf(p.id)+1;
}
const tasks=()=>ordered().map(p=>p.id).filter(k=>d.services.includes(k));
const route=()=>["site","profile",...(d.domain?["store"]:[]),"choose",...tasks(),"review"];
const nextTask=()=>tasks().find(k=>status(k)!=="configured"&&!d.skipped.includes(k))||"review";
const blank=()=>({step:"site",shop:"",domain:"",label:"",market:"",currency:"EUR",payment:"",platform:"",services:[],skipped:[],finished:false});
const note=(id,msg="")=>{$(id).hidden=!msg;$(id).textContent=msg;};
const postSave=async()=>{const r=await send("progress",d);d=r.progress;};
async function refresh(){
  state=await api(base);
  providerMap=Object.fromEntries(state.providers.map(p=>[p.id,p]));
  for(const p of state.providers)label[p.id]=p.name;
}
function useStore(s){
  d={...blank(),shop:s.id,domain:s.domain,label:s.label,market:s.market,currency:s.currency,platform:s.platform};
  detected=[];
}
async function run(fn,msg="Обновявам настройките…"){
  if(busy)return;
  busy=true;
  const previous=structuredClone(d);
  note("error");note("loading",msg);
  $("workspace").inert=true;$("leave").disabled=true;
  try {await fn();}
  catch(err){
    d=previous;
    note("error",err.message||"Връзката прекъсна. Обнови и опитай отново.");
    $("error").scrollIntoView({block:"nearest"});
  }finally{busy=false;$("workspace").inert=false;$("leave").disabled=false;note("loading");}
}
function headline(title,desc){
  const steps=route();
  return `<div><div class="ob-kicker">Стъпка ${steps.indexOf(d.step)+1} от ${steps.length} · ${e(label[d.step])}</div><h2>${e(title)}</h2></div><p>${e(desc)}</p>`;
}
const actions=(next,skip="")=>`<div class="ob-actions">${d.step==="site"?"":btn("back","Назад","ob-light")}${skip?btn("skip",skip):""}${next?`<button class="btn primary" type="submit">${e(next)} →</button>`:""}</div>`;
function shopPage(){
  const shops=state.shops;
  return headline("Кой магазин да настроим?","Въведи адреса, който виждат клиентите. Ще прегледам публичната страница и ще предложа настройки за проверка.")+
    (shops.length?select("existing","Магазини на фирмата",{"":"Добави нов магазин",...Object.fromEntries(shops.map(s=>[s.id,s.label+" · "+s.domain+(s.active?"":" (спрян)")]))},d.shop):"")+
    `<div id="address" ${d.shop?"hidden":""}><label>Адрес на магазина<input name="domain" maxlength="500" inputmode="url" autocomplete="url" placeholder="myshop.bg" value="${e(d.shop?"":d.domain)}"></label></div>`+
    actions(d.shop?"Провери връзките":"Провери сайта","Без сайт засега");
}
function profile(){
  const current=selected();
  const options=Object.fromEntries(state.markets.map(m=>[m.id,m.name]));
  return headline("Къде и как продаваш?",current?"Показвам данните на избрания магазин. Промени по него се правят от „Магазини“.":"Провери предложенията. Избери пазара на купувачите и валутата, в която са цените в магазина.")+
    (current?box(`<b>${e(current.label)}</b> · ${e(current.domain)} · ${e(current.currency)}`):!d.domain?"":field("label","Име на магазина",d.label,"text",70)+select("platform","Платформа",{"":"Избери платформа",...platforms},d.platform))+
    `<div class="ob-grid">${select("market","Пазар",{"":"Избери държава",...options},d.market)}${current?"":select("currency","Валута",Object.fromEntries(state.currencies.map(c=>[c,c])),d.currency)}</div>`+
    select("payment","Как плащат купувачите?",{"":"Избери начин",...pay},d.payment)+
    `<small id="language">${market()?"Език на клиентите — "+e(market().lang):""}</small>`+actions("Продължи");
}
function shopSummary(s){
  return box(`<b>${e(s.label)}</b> · ${e(s.domain)}<br>${s.orders} поръчки · ${s.products} продукта<br>${!s.active?"Магазинът е спрян.":!s.keyed?"Липсва ключ.":s.failed?"Последната синхронизация е неуспешна.":s.synced_at?"Последно обновяване на "+e(new Date(s.synced_at).toLocaleString("bg-BG")):"Първият импорт предстои."}<br>${s.hook?"Настроено е известяване за нови поръчки.":"Няма потвърдено незабавно известяване."}`);
}
function store(){
  const s=selected();
  if(s)return headline("Връзка с магазина","Този магазин е добавен. Няма да заменя ключа или да включа спрян магазин.")+shopSummary(s)+
    (s.active&&s.keyed&&s.platform==="convertbuilder"?btn("retry","Провери и допълни липсващите връзки"):"")+
    link("/magazini/","Управление на магазина")+actions("Към услугите");
  if(!d.domain||d.platform!=="convertbuilder")return headline("Можеш да продължиш без импорт",!d.domain?"Когато имаш адрес, добави го от първата стъпка.":"Директен импорт има за ConvertBuilder. За "+(platforms[d.platform]||"този магазин")+" засега можеш да настроиш останалите услуги.")+
    box("Магазинът няма да се отчита като свързан. Няма да искам ключ за неподдържана платформа.")+actions("Към услугите");
  return headline("Свържи ConvertBuilder","Провери домейна преди да поставиш ключа. Той ще бъде изпратен само към избрания магазин и съхранен криптирано в OrderDesk.")+
    box(`<b>${e(d.domain)}</b> · ${e(market()?.name)} · ${e(d.currency)}`)+
    `<ol><li>Отвори сайта си в ${link("https://convertbuilder.com/","ConvertBuilder")}.</li><li>Избери Website Settings → Applications → API Key.</li><li>Копирай ключа в полето по-долу.</li></ol>`+
    field("key","API ключ на магазина","","password",300)+
    "<small>Ще проверя достъпа, ще добавя магазина, ще заявя известия за нови поръчки и ще заредя каталога и последните поръчки. След това важат обичайните настройки за синхронизация на фирмата.</small>"+actions("Свържи магазина","По-късно");
}
function choose(){
  const all=ordered();
  const prior=selected();
  return headline("Кои услуги ползваш?","Отбележи нужните услуги. Ще пропусна запазените връзки и ще поискам само липсващия достъп.")+
    (prior?shopSummary(prior):"")+
    [...new Set(all.map(p=>p.group))].map(group=>`<div class="ob-group">${e(group)}<div class="ob-options">${all.filter(p=>p.group===group).map(p=>{
      const done=status(p.id)==="configured";
      return `<label class="ob-option"><input type="checkbox" name="services" value="${e(p.id)}" ${done||d.services.includes(p.id)?"checked":""} ${done?"disabled":""}><span>${e(p.name)}<small class="${done?"ob-ok":""}">${e(statusLabel[status(p.id)])}</small></span></label>`;
    }).join("")}</div></div>`).join("")+actions("Продължи");
}
function service(p) {
  const x=status(p.id),shop=selected();
  const title=headline(p.name,shop?"Магазин „"+shop.label+"“ · "+shop.domain:"Настройка за фирмата");
  if(x==="restricted"){
    const detail=p.id==="calls"?"Гласовият агент все още няма отделна телефония за тази фирма. Нужни са номер, права за обаждания и одобрен сценарий.":"Връзката с Gmail засега е достъпна само за собственика на платформата.";
    return title+box(e(detail))+(p.id==="calls"?box("Препоръчана първа задача на "+e(market()?.lang)+" — "+(d.payment==="card"?"обслужване на входящи запитвания.":"потвърждение на поръчки при доставка.")+" Няма да се правят обаждания."):"")+actions("Остави за по-късно");
  }
  if(p.id==="bigarena"&&!shop?.active)return title+box("Свържи активен магазин, за да запишеш неговия токен. Няма да използвам ключ от друг магазин.")+btn("site","Избери магазин")+actions("Остави за по-късно");
  if(x!=="missing"||p.kind==="link"){
    return title+box(e(statusLabel[x])+(p.id==="meta"?` · ${state.metaCount} рекламни профила. Избери съответствието с магазина в „Връзка с Meta“.`:""))+
      (p.kind==="link"?`<p>${e(p.help)}</p>`:"")+link(p.href,"Отвори настройките на "+p.name)+btn("refresh","Обнови проверката")+actions(x==="configured"?"Продължи":"Остави за по-късно");
  }
  const fields=p.kind==="login"?field("login","Потребител за интеграцията")+field("password","Парола за интеграцията","","password",200):
    p.kind==="pair"?field("login","App ID")+field("password","App Secret","","password",500):field("token","Токен за "+p.name,"","password",2000);
  return title+box(e(p.help))+(p.id==="meta"?link("https://business.facebook.com/settings/","Отвори бизнес настройките"):p.id==="bigarena"?link("https://my.bigarena.net/","Отвори BigArena"):"")+fields+
    "<small>Данните за достъп се проверяват от услугата и се пазят криптирано. Не се изпращат към AI асистента.</small>"+actions("Провери и свържи","По-късно");
}
function review(){
  const shop=selected();
  const ids=tasks();
  const waiting=ids.filter(k=>status(k)!=="configured");
  return headline("Преглед на настройките",waiting.length?"Услуги, които остават за проверка — "+waiting.length+". Можеш да ги довършиш и по-късно.":"Проверих запазените настройки за избраните услуги.")+
    (shop?shopSummary(shop):box("Все още няма свързан магазин за тази настройка."))+
    `<div>${btn("site","Промени избора на магазин","ob-light")}${ids.map(k=>`<div class="ob-line">${btn(k,label[k],"ob-light")}<span class="${status(k)==="configured"?"ob-ok":""}">${e(statusLabel[status(k)])}${k==="meta"&&state.metaCount?" · "+state.metaCount+" профила":""}</span></div>`).join("")}</div>`+
    (ids.includes("meta")&&state.metaCount?link("/menidzhar/#vruzka","Прегледай рекламните профили и избери магазин"):"")+
    (ids.includes("calls")&&status("calls")==="configured"?link("/kol-centar/#supervisor","Тествай агентите с AI ръководителя"):"")+
    `<small>Тази настройка не стартира обаждания, реклами, съобщения или изпращане на пратки. Можеш да се върнеш от „Настройки → AI асистент за настройка“.</small>`+
    btn("refresh","Обнови проверката")+actions("Към таблото");
}
function render(hint=""){
  const steps=route();
  if(!steps.includes(d.step))d.step="site";
  const ix=steps.indexOf(d.step);
  $("route").innerHTML=steps.map((k,i)=>`<button type="button" data-action="${k}" aria-label="${e(label[k])}" ${k===d.step?'aria-current="step"':""} ${i>ix&&ix<=steps.indexOf("choose")?"disabled":""}><i>${i+1}</i><span>${e(label[k])}</span></button>`).join("");
  $("form").innerHTML=providerMap[d.step]?service(providerMap[d.step]):({site:shopPage,profile,store,choose,review})[d.step]();
  $("workspace").hidden=false;$("leave").hidden=false;
  $("question").value="";questionID++;
  note("hint",hint);note("answer");
  $("guard").textContent=state.ai?"Въпросът се изпраща до AI. Без пароли, ключове или лични данни.":"Ползваш вградените указания. Без пароли, ключове или лични данни.";
}
async function go(step,hint=""){
  d.step=step;d.finished=false;
  await postSave();
  render(hint);$("setup").scrollIntoView({block:"start"});
}
function record(){
  const f=new FormData($("form"));
  if(d.step==="choose")d.services=state.providers.filter(p=>f.getAll("services").includes(p.id)||status(p.id)==="configured").map(p=>p.id);
  if(d.step==="profile")for(const key of ["label","market","currency","payment","platform"])if(f.has(key))d[key]=f.get(key);
}
async function pick(skip){
  const f=new FormData($("form"));
  const chosen=state.shops.find(s=>s.id===f.get("existing"));
  if(!skip&&chosen){if(chosen.id!==d.shop)useStore(chosen);return go("profile");}
  if(skip){d=blank();detected=[];return go("profile","Можеш да добавиш сайт по-късно.");}
  const scan=await send("inspect",{domain:f.get("domain")});
  const match=state.shops.find(s=>s.domain===scan.domain);
  if(match){useStore(match);return go("profile","Този магазин вече е добавен.");}
  if(d.domain!==scan.domain||!d.label){
    d=blank();detected=scan.hints;
    Object.assign(d,{domain:scan.domain,label:scan.title||scan.domain,market:scan.market,platform:scan.platform,services:scan.hints});
    d.currency=market()?.currency||"EUR";
  }
  return go("profile",scan.read?"Прегледах началната страница. Провери разпознатите данни.":"Не успях да прочета страницата. Потвърди данните ръчно.");
}
async function submit(skip=false){
  const step=d.step;
  if(step==="site")return pick(skip);
  record();
  if(step==="profile")return go(d.domain?"store":"choose");
  if(step==="store"){
    if(!skip&&!d.shop&&d.platform==="convertbuilder"&&d.domain)return connectStore();
    return go("choose");
  }
  if(step==="choose"){d.skipped=[];return go(nextTask());}
  if(step==="review"){d.finished=true;await postSave();location.assign("/");return;}
  const provider=providerMap[step];
  let msg="";
  if(!skip&&status(step)==="missing"&&provider.kind!=="link"&&(step!=="bigarena"||selected()?.active)){
    const fields=Object.fromEntries(new FormData($("form")));
    $("form").querySelectorAll('input[type="password"]').forEach(el=>el.value="");
    await send("connect",{provider:step,shop:d.shop,...fields});
    await refresh();
    msg=label[step]+" — "+statusLabel[status(step)].toLowerCase()+".";
  }
  if(status(step)!=="configured")d.skipped.push(step);
  return go(nextTask(),msg);
}
async function connectStore(){
  const input=$("form").elements.namedItem("key");
  const key=input?.value;
  if(input)input.value="";
  const result=await send("store",d.shop?{shop:d.shop}:{domain:d.domain,market:d.market,label:d.label,currency:d.currency,platform:d.platform,key});
  d.shop=result.id;
  await refresh();
  return go("choose",["Достъпът до магазина е потвърден.",...result.warnings].join(" "));
}
$("form").addEventListener("change",ev=>{
  const el=ev.target;
  if(el.name==="market"){
    const m=state.markets.find(x=>x.id===el.value);
    if(m&&!d.shop)$("form").elements.currency.value=m.currency;
    $("language").textContent=m?"Език на клиентите — "+m.lang:"";
  }
  if(el.name==="existing"){
    $("address").hidden=!!el.value;
    $("form").querySelector('[type="submit"]').textContent=el.value?"Провери връзките →":"Провери сайта →";
  }
});
$("form").onsubmit=ev=>{
  ev.preventDefault();
  run(()=>submit(),d.step==="site"?"Проверявам публичните данни…":d.step==="store"?"Проверявам магазина и подготвям услугите…":"Проверявам настройките…");
};
let pendingCheck="";
$("workspace").addEventListener("click",ev=>{
  if(ev.target.closest('a[target="_blank"][href^="/"]'))pendingCheck=d.step;
  const a=ev.target.closest("[data-action]")?.dataset.action;
  if(!a)return;
  run(async()=>{
    if(a==="skip")return submit(true);
    if(a==="retry")return connectStore();
    if(a==="refresh"){await refresh();return render("Данните за връзките са обновени.");}
    record();
    if(a==="back")return go(route()[route().indexOf(d.step)-1]);
    if(route().includes(a))return go(a);
  });
});
// After returning from a service's own settings, refresh just its state.
// Never clear an unfinished credentials form or start a connection on focus.
window.addEventListener("focus",()=>{
  const step=pendingCheck;
  pendingCheck="";
  if(!step||busy||d.step!==step||$("form").querySelector("input,select"))return;
  run(async()=>{
    await refresh();
    render("Проверих отново настройките на фирмата.");
  });
});
$("leave").onclick=()=>run(async()=>{
  record();d.finished=false;
  if(d.step==="site"){
    const id=$("form").elements.existing?.value;
    if(id&&id!==d.shop)useStore(state.shops.find(s=>s.id===id));
    if(!id&&$("form").elements.domain.value.trim()){
      const raw=$("form").elements.domain.value.trim();
      if(raw!==d.domain){d=blank();d.domain=raw;}
    }
  }
  await postSave();location.assign("/");
});
$("ask").onsubmit=async ev=>{
  ev.preventDefault();
  const seq=++questionID;
  const question=$("question").value;
  if(!question.trim())return;
  note("answer","Проверявам…");
  try{
    const r=await send("help",{question,step:d.step,market:d.market,shop:d.shop,payment:d.payment});
    if(seq===questionID)note("answer",(r.ai?"AI асистент · ":"Указания · ")+r.answer);
  }catch(err){if(seq===questionID)note("answer",err.message);}
};
try{
  const user=await shell("asistent");
  if(user.role!=="admin")location.replace("/");
  else{
    $("business").textContent=user.company||user.name;
    await refresh();
    d=state.progress||blank();
    if(d.shop&&!selected())d=blank();
    if(!state.progress&&state.shops.length===1)useStore(state.shops[0]);
    if(d.finished)d.step="review";
    note("loading");render();
  }
}catch(err){note("loading");note("error",err.message+" Презареди страницата или се върни в таблото.");}
