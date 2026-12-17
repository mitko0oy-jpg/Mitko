// This bridge never accepts a job, contact data, URL or a command from MySpeedy.
// It only loads the server's own eligible reservation in the signed-in desk tab.
(()=>{
  "use strict";
  if(window!==window.top || location.pathname!=="/nevzeti/" || chrome.extension?.inIncognitoContext)return;
  const uuid=s=>typeof s==="string"&&/^[a-f0-9-]{36}$/.test(s);
  let busy=false, gesture=0, active=null;
  document.addEventListener("click",event=>{
    if(event.isTrusted && event.target.closest?.('[data-reserve],[data-sp-action="resume"]')) gesture=Date.now();
  },true);
  async function server(body){
    const res=await fetch("/api/speedy-transfer",{method:body?"POST":"GET",credentials:"same-origin",redirect:"error",cache:"no-store",
      ...(body?{headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})});
    const data=await res.json();
    if(!res.ok)throw new Error(data.message||"Влез отново в OrderDesk.");
    return data;
  }
  document.addEventListener("od-speedy-open",async event=>{
    if(busy||Date.now()-gesture>45000)return;
    let token;
    try{token=JSON.parse(event.detail).token}catch{return}
    if(!uuid(token))return;
    busy=true;gesture=0;
    let result={ok:false,message:"Резервацията не е потвърдена. Обнови списъка и провери отново."};
    try{
      const data=await server();
      const hold=data.holds.find(h=>h.token===token);
      if(hold){
        active=token;
        result=await chrome.runtime.sendMessage({type:"start",number:hold.trackingNo,token});
      }
    }catch{result.message="Провери разширението и влез отново в OrderDesk."}
    finally{
      busy=false;
      document.dispatchEvent(new CustomEvent("od-speedy-result",{detail:JSON.stringify({token,ok:!!result?.ok,message:result?.message})}));
    }
  });
  chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
    if(sender.id!==chrome.runtime.id||sender.tab||msg?.type!=="draft"||!uuid(msg.token)||msg.token!==active)return;
    server({action:"draft",token:msg.token}).then(data=>reply({ok:true,job:data.job}),e=>reply({ok:false,message:e.message}));
    return true;
  });
  document.documentElement.dataset.odSpeedy="1";
  document.dispatchEvent(new Event("od-speedy-ready"));
})();
