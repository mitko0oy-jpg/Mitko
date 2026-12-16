import {q} from "./db.mts";
import {companyId} from "./tenant.mts";
import {criticalIssues,issueNames} from "./call-supervisor.mts";

// Rebuild from current reviews so corrected or removed reviews cannot leave stale rules.
export function deriveLessons(rows:any[]){
  const groups=new Map<string,any>();
  for(const row of rows){
    const key=JSON.stringify([row.persona,row.kind]);
    if(!groups.has(key))groups.set(key,{persona:row.persona,kind:row.kind,now:0,before:0,issues:new Map()});
    const group=groups.get(key),period=row.recent?"now":"before";
    group[period]++;
    const seen=new Set();
    for(const i of Array.isArray(row.issues)?row.issues:[]){
      if(!i||!Object.hasOwn(issueNames,i.kind)||seen.has(i.kind))continue;
      seen.add(i.kind);
      if(!group.issues.has(i.kind))group.issues.set(i.kind,{code:i.kind,now:0,before:0});
      const issue=group.issues.get(i.kind);
      issue[period]++;
      if(!issue.fix && i.fix && row.recent){
        issue.fix=String(i.fix).replace(/\S+@\S+|\+?\d(?:[ ().-]*\d){7,}/g,"[…] ").slice(0,250);
        issue.example=Number(row.id);
      }
    }
  }
  const lessons=[];
  for(const g of groups.values())for(const issue of g.issues.values()){
    const reliable=g.now>=30 && g.before>=30;
    const change=reliable?Math.round((issue.now/g.now-issue.before/g.before)*1000)/10:null;
    const priority=issue.now>0&&criticalIssues.includes(issue.code)?3:issue.now>=2?2:issue.now?1:0;
    lessons.push({agent:g.persona,task:g.kind,problem:issueNames[issue.code],reviewed:g.now,previousReviewed:g.before,
      occurrences:issue.now,previousOccurrences:issue.before,changePercentagePoints:change,priority,
      example:issue.example,proposedCorrection:issue.fix});
  }
  return lessons.sort((a,b)=>b.priority-a.priority||b.occurrences-a.occurrences||b.previousOccurrences-a.previousOccurrences).slice(0,16);
}
export async function learning(shop:string){
  const rows=await q(`SELECT c.id,c.persona,c.kind,c.review->'issues' AS issues,
    c.started_at>=now()-interval '14 days' AS recent
    FROM calls c WHERE c.company_id=$1 AND c.kind<>'test' AND c.talked AND c.review IS NOT NULL
    AND ($2='' OR c.shop=$2) AND c.started_at>=now()-interval '28 days' AND c.started_at<=now()
    ORDER BY c.started_at DESC LIMIT 10001`,[companyId(),shop]);
  if(rows.length>10000)return {limited:true};
  return {reviewed28:rows.length,lessons:deriveLessons(rows)};
}
