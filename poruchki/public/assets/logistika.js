import {api,shell,esc as e,eur,today} from "./app.js";
const $=id=>document.getElementById(id),v=id=>$(id).value,n=id=>v(id)===""?null:Number(v(id)),m=x=>x==null?"—":eur(x,true);
const names={BG:"България",SK:"Словакия",SI:"Словения",HR:"Хърватия",CZ:"Чехия",HU:"Унгария",GR:"Гърция",RO:"Румъния"};
const name=k=>e(names[k]||k);
const table=(cols,rows)=>'<div class="scroll"><table class="tbl"><thead><tr>'+cols.map(c=>"<th>"+c+"</th>").join("")+'</tr></thead><tbody>'+rows.map(r=>"<tr>"+r.map(x=>"<td>"+x+"</td>").join("")+"</tr>").join("")+"</tbody></table></div>";
let data,busy=false;
const call=body=>api("/api/acc/freight",{method:"POST",body:{book:v("book"),...body,revision:data.revision}});
function render(){
  const prev=v("book");
  $("book").innerHTML=data.books.map(b=>`<option value="${e(b.name)}">${name(b.origin)} · №${e(b.name)}</option>`).join("");
  if(prev)$("book").value=prev;
  $("statusBox").textContent=data.books.length+" договора · "+data.rules.length+" записани маршрута";
  $("importer").open=!data.books.length;
  const keys=[...new Set(["SK","HU","CZ","SI","HR","GR","RO",...data.books.flatMap(b=>Object.keys(b.routes))])];
  $("routes").innerHTML=table(["Дестинация","Склад днес","От дата","Следваща промяна"],keys.map(k=>{
    const rules=data.rules.filter(r=>r.country===k).sort((a,b)=>a.from.localeCompare(b.from));
    const active=rules.filter(r=>r.from<=today()).pop(),next=rules.find(r=>r.from>today());
    const label=r=>name(data.books.find(b=>b.name===r.book)?.origin);
    return [name(k),active?label(active):data.books.some(b=>b.routes[k])?"Без активен склад":"Липсва тарифа",active?.from||"—",next?label(next)+" · "+next.from:"—"];
  }));
  const future=data.rules.filter(r=>r.from>today());
  for(const [i,r] of future.entries()){
    if(future.findIndex(x=>x.book===r.book&&x.from===r.from)!==i)continue;
    const countries=future.filter(x=>x.book===r.book&&x.from===r.from).map(x=>x.country);
    const line=document.createElement("p"),btn=document.createElement("button");
    line.textContent=r.from+" · №"+r.book+" · "+countries.join(", ")+" ";
    btn.className="btn";btn.type="button";btn.textContent="Отмени смяната";
    btn.onclick=()=>{
      btn.textContent="Потвърди отмяната";
      btn.onclick=()=>save({action:"cancel",book:r.book,from:r.from,countries});
    };
    line.append(btn);$("routes").append(line);
  }
  $("history").innerHTML=[...(data.canceled||[]),...data.books,...data.rules,...data.months,...data.overrides].sort((a,b)=>b.at.localeCompare(a.at)).map(r=>`<p>${e(new Date(r.at).toLocaleString("bg-BG"))} · ${e(r.who)} · №${e(r.book||r.name)} · ${r.from?(r.canceled?"Отменена смяна · ":"")+name(r.country)+" от "+e(r.from):r.month?e(r.month)+" · "+r.volume+" пратки · "+(r.fuel??"—")+"%":r.id?"Пратка "+e(r.id)+" · "+r.kg+" кг":"Импорт"}</p>`).join("");
  selectBook();
}
function selectBook(){
  const b=data.books.find(x=>x.name===v("book"));
  $("result").textContent="";$("countries").innerHTML="";
  if(!b)return;
  const entries=Object.entries(b.routes);
  $("country").innerHTML=entries.map(([k])=>`<option value="${e(k)}">${name(k)}</option>`).join("");
  $("countries").innerHTML=entries.map(([k])=>`<label>${name(k)}<input type="checkbox" value="${e(k)}"></label>`).join("");
  $("fromDay").min=b.start;$("fromDay").value="";
  $("rates").innerHTML=table(["До 1 кг","Куриер","Адрес","Пункт","Връщане","Гориво"],entries.map(([k,r])=>[name(k),e(r.name),m(r.address[0]),m(r.point[0]),Math.round(100*r.ret)+"%",r.fuel?"По месец":"Без добавка"]));
  $("tiers").innerHTML=`<details><summary>Обработка и абонамент · договор от ${e(b.start)}</summary>${table(["До пратки","Обработка","Абонамент"],b.tiers.map(t=>[t[0]===999999?"Над последния праг":t[0],m(t[1]),m(t[2])]))}<p>Включени артикули · ${b.included}. Следващ артикул · ${m(b.extra)}. Обработка на връщане · ${m(b.back)} + ${m(b.backExtra)} за допълнителен артикул.</p></details>`;
}
const parcel=()=>({qty:n("qty"),kg:n("kg"),point:v("service")==="point",card:$("cardPay").checked,sms:$("smsFee").checked});
async function save(fields){
  if(busy)return;
  busy=true;
  try{
    data=await call(fields);render();$("payload").value="";
    $("feedback").textContent="Записано успешно.";
  }catch(err){$("feedback").textContent=err.message;}
  finally{busy=false;}
}
function form(id,fn){$(id).onsubmit=async ev=>{ev.preventDefault();$("feedback").textContent="";try{await fn()}catch(err){$("feedback").textContent=err.message}}}
async function init(){
  const user=await shell("logistika");
  if(user.role!=="admin")throw Error("Само за администратор.");
  data=await api("/api/acc/freight");
  render();$("book").onchange=selectBook;
  $("period").value=today().slice(0,7);
  const id=new URLSearchParams(location.search).get("id");
  if(id){$("oid").value=id;$("custom").open=true}
  form("importForm",()=>save({action:"books",books:JSON.parse(v("payload"))}));
  form("rule",()=>save({action:"rule",from:v("fromDay"),countries:[...$("countries").querySelectorAll(":checked")].map(x=>x.value)}));
  form("monthForm",()=>save({action:"month",month:v("period"),volume:n("monthly"),fuel:n("percent")}));
  form("override",()=>save({action:"override",id:v("oid"),...parcel()}));
  let version=0;
  $("preview").oninput=$("book").oninput=()=>{version++;$("result").textContent=""};
  form("preview",async()=>{
    const ticket=++version;
    const r=await call({action:"preview",...parcel(),country:v("country"),volume:n("volume"),amount:n("cod"),cod:n("cod")>0,fuel:n("fuel")});
    if(ticket!==version)return;
    $("result").innerHTML=r.error?e(r.error):(r.missingFuel?'<p class="warn">Междинна сума без горивната добавка.</p>':"")+table(["Доставка","Обработка","НП","Общо при получаване","Общо при връщане","Абонамент на месец"],[[r.shipping,r.packing,r.fee,r.delivered,r.returned,r.monthly].map(m)]);
  });
}
init().catch(err=>$("statusBox").textContent=err.message);
