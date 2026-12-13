// One atomic record for owner decisions and active rules, separate from the daily digest.
export const stateKey="training/bg/night/v1";
export const labels={feedback:"Обратна връзка",confirm:"Потвърждение",pickup:"Невзети пратки",inbound:"Входящи"};
export const readNight=async store=>await store.get(stateKey,{type:"json"})||{};
export async function changeNight(store,fn){
  for(let i=0;i<5;i++){
    const old=await store.getWithMetadata(stateKey,{type:"json"});
    const state=old?.data||{};
    const value=fn(state);
    if((await store.setJSON(stateKey,state,old?{onlyIfMatch:old.etag}:{onlyIfNew:true})).modified)return value;
  }
  throw Error("concurrent change");
}
export function rulesFor(state,kind,extra){
  const rules=Object.values(state.active||{}).filter(x=>x.kind===kind && x.scenario!==extra?.scenario);
  if(extra)rules.push(extra);
  if(!rules.length)return "";
  return "\n\n# Допълнителни правила само в посочените ситуации. При противоречие важат основните правила.\n"+rules.map(x=>"- "+x.lesson).join("\n");
}
export function publicNight(s){
  return {enabled:!s.paused,active:Object.keys(s.active||{}).length,last:s.last?.summary||"",day:s.last?.day||"",status:s.last?.status||""};
}
export function nightText(s){
  const r=s.last;
  const code=r?.id;
  const lines=["🌙 България · вечерна тренировка",r?.summary||"Още няма завършена тренировка."];
  if(r?.status==="pending")lines.push("Предложение за всички гласове в задачата",r.lesson,
    "Одобри /priema_"+code+" или откажи /otkaz_"+code,"Важи до следващия отчет, най-много 48 часа. До одобрение няма промяна.");
  else if(r?.status==="approved")lines.push("Урокът е одобрен.");
  else if(r?.status==="rejected")lines.push("Предложението е отказано.");
  else if(r?.status==="removed")lines.push("Урокът е премахнат.");
  if(s.paused)lines.push("Тренировките са спрени. /tren_on");
  return lines.join("\n");
}
export async function nightCommand(store,cmd,at=Date.now()){
  if(cmd==="/tren"){
    const state=await readNight(store);
    return [nightText(state),state.paused?"":"График 21:30 · /tren_off за пауза","Активни уроци",
      ...Object.values(state.active||{}).map(x=>labels[x.kind]+" · "+x.lesson+" /maham_"+x.id)].filter(Boolean).join("\n");
  }
  return changeNight(store,s=>{
    if(cmd==="/tren_off"||cmd==="/tren_on"){
      s.paused=cmd==="/tren_off";
      return s.paused?"Вечерните тренировки са спрени. /tren_on за възобновяване.":"Вечерните тренировки са включени.";
    }
    const match=/^\/(priema|otkaz|maham)_(\d{8})$/.exec(cmd);
    if(!match)return "Виж /tren";
    const [,op,id]=match;
    const r=s.last;
    if(op==="maham"){
      const x=Object.values(s.active||{}).find(t=>t.id===id);
      if(!x)return "Няма такъв активен урок.";
      delete s.active[x.scenario];
      if(r?.id===id)r.status="removed";
      return "Премахнат урок · "+x.lesson;
    }
    if(!r||id!==r.id||r.status!=="pending"||at-r.at>48*3600000)return "Това предложение вече не е активно. /tren";
    if(op==="otkaz"){r.status="rejected";return "Отказано. Сценарият остава същият."}
    s.active||={};
    const {scenario,lesson,kind}=r;
    s.active[scenario]={id,scenario,lesson,kind};
    r.status="approved";
    return "Одобрено · "+labels[kind]+" · "+lesson+"\nОтмени с /maham_"+id;
  });
}
