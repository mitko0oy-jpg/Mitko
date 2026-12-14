(() => {
  const form=document.getElementById("request");
  const button=document.getElementById("submit");
  const message=document.getElementById("error");
  const plan=form.elements.namedItem("plan");
  const params=new URLSearchParams(location.search);
  const preset=params.get("plan");
  if(/^[1-4]$/.test(preset||"")) plan.value=preset;
  function refreshPlan() {
    document.getElementById("planName").textContent=plan.value==="0"?"OrderDesk":plan.selectedOptions[0].textContent.split(" · ")[0];
  }
  refreshPlan();
  plan.addEventListener("change",refreshPlan);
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
      await send({name:fd.get("name"),email:fd.get("email"),plan:Number(fd.get("plan")),shops:Number(fd.get("shops")),notify:fd.has("notify"),website:fd.get("website"),source:params.get("from")||"direct"});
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
