(() => {
  const form=document.getElementById("request");
  const button=document.getElementById("submit");
  const message=document.getElementById("error");
  const plan=form.elements.namedItem("plan");
  const params=new URLSearchParams(location.search);
  const preset=params.get("plan");
  if(/^[1-4]$/.test(preset||"")) plan.value=preset;
  const shops=form.elements.namedItem("shopCount"), quote=document.getElementById("quote");
  const count=params.get("shops");
  if(/^\d+$/.test(count||"") && Number.isSafeInteger(Number(count)))shops.value=String(Number(count));
  function refreshPlan() {
    const n=Number(shops.value),level=Number(plan.value);
    const chosen=plan.selectedOptions[0].textContent;
    document.getElementById("planName").textContent=level?chosen:"OrderDesk";
    quote.hidden=true;
    if(shops.validity.badInput||!Number.isSafeInteger(n)||n<0)return;
    const known=shops.value!=="";
    if(!level&&!known)return;
    const extra=n<=3?0:n<=5?10:n<=10?20:n<=20?35:50;
    const label=level?"„"+chosen+"“":"Всички планове";
    quote.textContent=n>50?"За над 50 магазина ще подготвим индивидуална оферта.":
      level?label+" · "+(known&&n? n+(n===1?" магазин":" магазина"):"до 3 магазина")+" · "+([0,19,39,79,99][level]+extra)+" € на месец по стандартна цена.":
      extra?"Доплащането за този брой магазини е "+extra+" € на месец към избрания план.":"Всеки план включва до 3 магазина.";
    quote.hidden=false;
  }
  refreshPlan();
  plan.addEventListener("change",refreshPlan);
  shops.addEventListener("input",refreshPlan);
  window.addEventListener("pageshow",refreshPlan);
  async function send(data) {
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);
    try {
      const response=await fetch("/api/interest",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data),signal:controller.signal});
      const result=await response.json().catch(()=>null);
      if(!response.ok||result?.ok!==true) throw new Error(result?.message || "Не успяхме да запишем заявката. Опитай отново.");
    } finally {clearTimeout(timer);}
  }
  function countView() {
    if(document.visibilityState!=="visible") return;
    document.removeEventListener("visibilitychange",countView);
    send({kind:"open"}).catch(()=>{});
  }
  document.addEventListener("visibilitychange",countView);
  countView();
  button.disabled=false;
  form.addEventListener("submit",async e=>{
    e.preventDefault();
    if(button.disabled)return;
    const fd=new FormData(form);
    const original=button.textContent;
    message.hidden=true;
    button.disabled=true;
    button.textContent="Изпращаме заявката…";
    try {
      await send({name:fd.get("name"),email:fd.get("email"),plan:Number(fd.get("plan")),shopCount:fd.get("shopCount")===""?null:Number(fd.get("shopCount")),notify:fd.has("notify"),website:fd.get("website"),source:params.get("from")||"direct"});
      form.reset();
      location.replace("/blagodarim/");
    } catch (error) {
      message.textContent=error instanceof TypeError || error.name==="AbortError"?"Провери връзката си и опитай отново.":error.message;
      message.hidden=false;
      button.disabled=false;
      button.textContent=original;
    }
  });
})();
