// Retry reads only. Never replay mutations or authentication failures.
export function temporary(e:any){
  const code=Number(e?.code||e?.status||0);
  if(e?.status===429||[190,102,10,200,294,400,401,403,404,100,4,17,32,613,80004,429].includes(code))return false;
  return e?.transient===true || [1,2,408,500,502,503,504].includes(code) ||
    ["TimeoutError","AbortError"].includes(e?.name) || /intermittent error|upstream_error|failed to fetch|fetch failed|не отговаря|временно недостъпен/i.test(e?.message||"");
}
export async function readAgain<T>(read:(remaining:number)=>Promise<T>,deadline:number,wait=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms))){
  for(let i=0;;i++){
    const left=deadline-Date.now();
    if(left<=0)throw Error("Изтече времето за четене. Запазени са последните данни.");
    try{return await read(left)}
    catch(e){
      const delay=(i?1300:400)+Math.floor(Math.random()*200);
      if(i>=2||!temporary(e)||deadline-Date.now()<delay+500)throw e;
      await wait(delay);
    }
  }
}
export function orderPage(d:any,skip:number,limit:number){
  const n=Number(d?.totalCount);
  if(!Array.isArray(d?.items)||d?.error||d?.success===false||!/^\d+$/.test(String(d?.totalCount))||
      !Number.isSafeInteger(n)||d.items.length!==Math.min(limit,Math.max(0,n-skip))||
      d.items.some((x:any)=>!x?.id)){
    throw Object.assign(Error("ConvertBuilder върна непълен списък. Запазени са старите поръчки."),{transient:true});
  }
  return {items:d.items,totalCount:n};
}
export function checkStats(rows:any[],known:{day:string}[],from:string,to:string){
  const days=new Set<string>();
  for(const r of rows){
    if(!r?.ad_id||typeof r.date_start!=="string"||r.date_start<from||r.date_start>to||
       r.spend==null||String(r.spend).trim()===""||!Number.isFinite(Number(r.spend))||Number(r.spend)<0)
      throw Error("Непълни редове от Meta. Предишните разходи са запазени.");
    if(Number(r.spend)>0)days.add(r.date_start);
  }
  if(known.some(x=>!days.has(x.day)))throw Error("Meta не върна разходи за ден с предишни плащания. Запазена е последната статистика.");
}
export function outdated(row:any,now=Date.now()){
  const time=Date.parse(row.synced_at||"");
  return !!row.last_error||!Number.isFinite(time)||now-time>3*3600000;
}
// Limit the affected connection only. A successful read clears its penalty.
export function readPenalty(err:any,previous:{count:number;until:number}|null,now=Date.now()){
  if(![4,17,32,613,80004,429].includes(Number(err?.code))&&err?.status!==429)return null;
  const count=previous&&now-previous.until<3*3600000?Math.min(4,previous.count+1):1;
  return {count,until:now+Math.min(60,10*2**(count-1))*60000};
}
