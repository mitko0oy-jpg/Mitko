// Advisory only. These observations are not engine actions, drafts or approval tokens.
import type {adTrends,AdTrend} from "./ad-trends.mts";
import type {Entry} from "./entry-ads.mts";

type Trends=Awaited<ReturnType<typeof adTrends>>;
type Finance={orders:number;taken:number;returned:number;partial:boolean;estimated:number;unknown:number;
  cpa:number|null;forecast:number|null;stress:number|null;target:number|null};
type Ad={id:string;name:string;on:boolean;ageH:number;spend:number;purchases:number;offerKey:string;
  landingWeak?:boolean;estimated?:boolean;entry?:Entry;verdict?:{v:string};video?:boolean};
type Report={from:string;to:string;days:number;totalBudget:number;stale?:boolean;profit?:{incompleteOrders?:number;on?:boolean};
  goals:{dailyCap:number;targetOrdersDay:number;targetCpa:number;profitGoals:boolean;minOrdersToScale:number;learningHours:number;checkEveryHours:number};
  tree:Array<{on:boolean;adsets:Array<{id:string;name:string;on:boolean;ads:Ad[]}>}>;
  finance?:null|(Finance & {details:Array<Finance & {id:string}>})};
const priority=["tracking","landing","returns","fatigue","conversion","traffic","watch","protected","learning","wait","stable"] as const;
type Code=typeof priority[number];
const round=(x:number)=>Math.round(x*100)/100;
type Advice={code:Code;why:string;action:string;test:null|{control:string;variable:string;metric:string}};
const advise=(code:Code,why:string,action:string,test:Advice["test"]=null):Advice=>({code,why,action,test});

function assess(a:Ad, f:Finance|undefined, t:AdTrend|null, rep:Report, warning:string, singleOffer:boolean):Advice{
  const e=a.entry;
  if(rep.stale)return advise("wait","Данните от Meta или магазина са стари.","Провери последната синхронизация преди решение.");
  if(e?.hold)return advise("protected","Защитена е заради ролята си или по правило на собственика.","Запази рекламата. Виж пътя на клиента преди оценка по покупки.");
  const learning=Math.max(72,rep.goals.learningHours||0);
  if(!Number.isFinite(a.ageH)||a.ageH<learning||a.verdict?.v==="learn")
    return advise("learning","Рекламата още е в период на обучение.","Изчакай края на обучението и поне "+learning+" часа от старта.");
  if(!f||e?.review||(!e?.tag&&!e?.visits)||f.partial||a.estimated||a.purchases>f.orders)
    return advise("tracking",!f?"Липсва разбивка на поръчките за рекламата.":
      a.purchases>f.orders?"Meta отчита повече покупки от точно свързаните поръчки.":
      "Номерът на рекламата или връзката с поръчките изисква проверка.",
      "Проследи номера през крайната страница, формата и следващата поръчка. Запази бюджета до проверката.");
  if(a.landingWeak || (e && e.filling>=5 && e.forms*2<e.filling))
    return advise("landing",a.landingWeak?"Страницата изостава спрямо другите страници в профила.":
      "За 24 ч. има "+e!.filling+" започнати форми и "+e!.forms+" контакта със същия номер.",
      "Провери мобилната форма и дали номерът се запазва при изпращане. Възможно е и прекъсване от клиента.");
  if(f.returned>=3&&f.returned>=f.taken)
    return advise("returns","Има "+f.returned+" върнати и "+f.taken+" получени пратки.","Свери обещанието, цената при доставка и причините за връщане.");
  if(warning||!t||t.signal==="insufficient")return advise("wait",warning||t?.reason||"Липсват сравними данни.","Изчакай следващия преглед с два сравними периода.");
  if(t.signal==="fatigue"){
    if(!singleOffer||!a.offerKey)return advise("watch",t.reason,"Раздели данните по оферта и пазар преди тест на нова визия.");
    // The existing ad itself is the control. Do not select another ad by name, or mix markets.
    const variable=a.video?"Само първите 3 секунди на видеото":"Само основната снимка";
    return advise("fatigue",t.reason,"Подготви резервен вариант със същата оферта и аудитория. Запази текущата реклама.",{
      control:a.name,variable,metric:"Сравни CTR и цената за покупка в Meta след 3 пълни дни с достатъчно данни. Провери и получените поръчки преди решение."});
  }
  const b=t.previous,c=t.current;
  if(c.meta<=b.meta*0.75&&b.meta>=5){
    if(c.clicks>=b.clicks*0.9&&c.meta*b.clicks<=b.meta*c.clicks*0.8)
      return advise("conversion","Покупките в Meta са намалели при сходен или по-висок брой кликове.",
        "Провери наличността, крайната цена и завършването на поръчката. Свери и отчитането в Meta.");
    if(c.clicks<=b.clicks*0.8)
      return advise("traffic","Кликовете и покупките в Meta са намалели в един и същ период.",
        c.spend<=b.spend*0.8?"Разходът също е по-нисък. Провери графика и доставянето на рекламата.":"Свери цената на клик и броя импресии преди да смениш визията.");
  }
  return t.signal==="watch"?advise("watch",t.reason,"Провери отново при следващия преглед, без да сменяш рекламата."):
    advise("stable",t.reason,"Следи цената за покупка и получените поръчки.");
}

export function buildReview(rep:Report,trends:Trends|null) {
  const warning=rep.stale?"Изчакай актуални данни от Meta и магазина.":!trends?"Сравнението на периодите е временно недостъпно.":
    trends.reason||(!trends.aligned||!trends.fresh?"Двата периода още не са потвърдени.":"");
  const byId=new Map((trends?.rows||[]).map(t=>[t.id,t]));
  const f=rep.finance, g=rep.goals;
  const details=new Map((f?.details||[]).map(x=>[x.id,x]));
  const counts:Record<string,number>={};
  const items=[];
  for(const camp of rep.tree)if(camp.on)for(const set of camp.adsets)if(set.on){
    const ads=set.ads.filter(a=>a.on), singleOffer=new Set(ads.map(a=>a.offerKey)).size===1;
    for(const a of ads){
      const finance=details.get(a.id), trend=warning?null:byId.get(a.id)||null;
      const decision=assess(a,finance,trend,rep,warning,singleOffer);
      counts[decision.code]=(counts[decision.code]||0)+1;
      items.push({id:a.id,name:a.name,group:set.name,groupId:set.id,spend:a.spend,exact:finance?.orders??null,trend,...decision});
    }
  }
  items.sort((a,b)=>priority.indexOf(a.code)-priority.indexOf(b.code)||b.spend-a.spend||a.id.localeCompare(b.id));
  const daily=rep.totalBudget,cap=g.dailyCap,room=round(cap-daily);
  const accurate=!rep.stale&&f&&!f.partial&&rep.days>0;
  const exactDaily=accurate?round(f.orders/rep.days):null, cpa=accurate?f.cpa:null;
  // Budget room describes the existing cap. No upscaling permission is emitted here.
  const reason=warning||(!items.length?"Няма активни реклами за преглед.":
    daily>cap?"Разпределените дневни бюджети надхвърлят лимита. Свери ги в Meta.":
    !room?"Дневният лимит е достигнат.":
    !accurate||counts.tracking?"Преди решение за бюджета провери връзката на рекламите с поръчките.":
    counts.landing||counts.returns?"Изясни проблемите със страницата или връщанията преди увеличение.":
    f.estimated||f.unknown||rep.profit?.incompleteOrders?"Провери себестойността и действителните разходи за доставка.":
    f.taken+f.returned<20||f.orders<g.minOrdersToScale?"Нужни са поне 20 приключили поръчки и минималният брой поръчки от настройките.":
    (g.profitGoals&&!rep.profit?.on)||!(f.target!=null&&f.target>0)||!(g.targetCpa>0)?"Провери целта по печалба и маржа.":
    f.stress==null||f.stress<=0||f.forecast==null||f.forecast<=0?"При повече връщания няма надежден положителен резултат.":
    cpa==null||cpa>Math.min(f.target,g.targetCpa)?"Цената за поръчка е над целта или липсва.":
    g.targetOrdersDay>0&&f.orders>=g.targetOrdersDay*rep.days?"Дневната цел за поръчки е достигната.":
    !counts.stable?"Няма стабилна реклама с достатъчно наблюдения.":"");
  return {from:rep.from,to:rep.to,periodHours:g.checkEveryHours,previous:trends?.previous,current:trends?.current,timezone:trends?.timezone,
    warning,counts,items,budget:{daily,cap,room,targetOrders:g.targetOrdersDay,exactDaily,cpa,eligible:!reason,
      reason:reason||"Профилът покрива първоначалните проверки. Прегледай отделните групи и предложенията за одобрение."}};
}

// Keep language-model input bounded and free of executable actions, identifiers from other groups, and raw URLs.
export function reviewBrief(plan:ReturnType<typeof buildReview>,group?:string){
  return {period:plan.current,compared_to:plan.previous,timezone:plan.timezone,warning:plan.warning,
    budget_review:plan.budget.reason,advice_only:true,
    checks:plan.items.filter(i=>!group||i.groupId===group).slice(0,8).map(i=>({ad_id:i.id,state:i.code,why:i.why,check:i.action,
      ctr_change_pct:i.trend&&i.trend.signal!=="insufficient"?i.trend.change.ctr:null,
      meta_cpa_change_pct:i.trend&&i.trend.signal!=="insufficient"?i.trend.change.cpa:null,
      one_variable:i.test?.variable}))};
}
