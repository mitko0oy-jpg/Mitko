import test from "node:test";
import assert from "node:assert/strict";
import { callSupervisor } from "../netlify/lib/call-supervisor.mts";
import { supervisorView } from "../public/assets/call-supervisor.js";
const a = { id:1, persona:"elena", kind:"confirm", talked:true, outcome:"confirmed", order_id:10,
  stage:"delivered", total_eur:"21.70", paid:true, started_at:"2026-11-04T10:00:00Z" };
const issue = {kind:"pushy", fix:"Благодари и приключи.",quote:"<script>alert(1)</script>"};
const b = { ...a, id:2, persona:"nikolay",kind:"feedback", outcome:"reorder",sale_eur:10,attention:true,review:{issues:[issue,issue]} };
test("one order across attempts, no tests, no credit for prior orders or pending money",()=>{
  const d=callSupervisor([a,a,{...a,id:3},{...a,id:4,order_id:11,paid:false},
    {...a,id:5,order_id:12,stage:"returned"},{...a,id:6,order_id:13,stage:"shipped"},
    {...a,id:7,order_id:14,kind:"test",attention:true},{...a,id:8,order_id:15,stage:"duplicate"},
    {...a,id:9,order_id:null}, {...b,order_id:16}]);
  assert.equal(d.calls,8);
  assert.deepEqual(d.confirmation,{orders:4,talked:4,confirmed:4,delivered:2,paid:1,
    deliveredEur:43.4,paidEur:21.7,returned:1,canceled:0,unresolved:1,takeRate:66.7,unlinked:2});
  assert.equal(d.repeat,1);
});
test("priorities are by call, separate queues from historical issues, do not treat silence as a review",()=>{
  const d=callSupervisor([b,{...b,id:3,attention:false},{...b,id:4,review:null,flags:{complaint:true,do_not_call:true}},
    {...b,id:5,talked:false,attention:false},{...a,id:6,review:{issues:[],good:["Кратко."]}}]);
  assert.equal(d.flagged,2);
  assert.equal(d.problems[0].n,2);
  assert.equal(d.problems[0].open,1);
  assert.equal(d.open,2);
  assert.equal(d.queue[0].id,4);
  assert.match(d.queue[0].action,/Без повторно/);
  assert.equal(d.coverage,75);
  assert.equal(d.groups.length,2);
  assert.equal(d.groups[1].strengths[0].id,6);
  assert.equal(callSupervisor([]).issueRate,null);
});
test("renders readable safe examples and navigation, even for an empty period",()=>{
  const tools={esc:v=>String(v).replaceAll("<","&lt;"),num:String,eur:String,when:String,personaName:String,
    kinds:{},rangeLabel:()=>"днес",pctTxt:String};
  const d=callSupervisor([a,b]);
  const html=supervisorView({...d,previous:callSupervisor([])},tools);
  assert.match(html,/data-evidence="2"/);
  assert.match(html,/Благодари и приключи/);
  assert.doesNotMatch(html,/<script>/);
  assert.match(html,/Под 30 оценки/);
  assert.match(supervisorView(callSupervisor([]),tools),/Няма реални/);
});
