import test from "node:test";
import assert from "node:assert/strict";
import {build} from "esbuild";
const result=await build({entryPoints:["netlify/lib/closing.mts"],platform:"node",bundle:true,format:"esm",write:false,plugins:[{
  name:"pure-tests",setup(b){b.onResolve({filter:/@netlify\/database/},()=>({path:"db",namespace:"stub"})); b.onLoad({filter:/.*/,namespace:"stub"},()=>({contents:"export function getDatabase(){throw Error('no database')}"}))}
}]});
const {calendar,education,pdfParts,reconcile}=await import("data:text/javascript;base64,"+Buffer.from(result.outputFiles[0].contents).toString("base64"));
import {workbook} from "../netlify/lib/workbook.mts";
test("closing calendar distinguishes selected period and quarter across year end",()=>{
  assert.deepEqual(calendar("2026-11").slice(0,3).map(t=>t.date),["2026-12-14","2026-12-15","2027-01-31"]);
  assert.equal(calendar("2026-12")[2].id,calendar("2026-10")[2].id);
  assert.equal(calendar("2027-01")[2].date,"2027-04-30");
});
test("education isolates configured EduBel 9% products excluding shipping, adjustments and other shops",()=>{
  const item={kind:"physical",rate:9,gross:10.9,net:10,vat:.9,name:"Карти"};
  const lines=[item,{...item,rate:20},{...item,name:"Други"},{...item,kind:"shipping"}];
  const r=education([{shop:"1",lines},{shop:"2",lines}],new Map([["1","EduBel"],["2","Other"]]));
  assert.deepEqual([r.rows.length,r.gross,r.net,r.vat],[1,10.9,10,.9]);
});
test("Gmail PDF extraction excludes unrelated and oversized attachments",()=>{
  const p={filename:"invoice.PDF",body:{attachmentId:"ab",size:5000}};
  const out=pdfParts({id:"m",internalDate:Date.now(),payload:{parts:[p,{...p,filename:"other.zip"},{...p,body:{...p.body,size:4e6}}]}});
  assert.equal(out.length,1);assert.equal(out[0].name,"invoice.PDF");
});
test("a name suggestion is not proof and one PDF can cover multiple payments",()=>{
  const doc={id:"a",ids:[],name:"invoice.pdf",source:"billing@vendor.bg"};
  const lines=[{id:1,party:"Vendor",amount:-10},{id:2,entry_doc:"123",amount:-1},{amount:30},{category:"transfer",amount:-1}];
  const a=reconcile(lines,[doc]);assert.equal(a.length,3);assert.deepEqual(a[0].suggestions,["a"]);
  assert.deepEqual(a.map(x=>x.missing),[true,true,false]);
  assert.ok(reconcile(lines,[{...doc,ids:[1,2]}]).every(x=>!x.missing));
});
test("Excel ZIP has a central directory",()=>{
  const f=workbook({"Проверка":[["Описание"],["=1+1"]]});
  assert.equal(f.readUInt32LE(0),0x04034b50);
  assert.equal(f.readUInt32LE(f.length-22),0x06054b50);
});
import {netCash,invoiceHints} from "../public/assets/closing-math.js";
test("net bank flow adds signed expenses and Gmail suggestions rank a document number first",()=>{
  assert.equal(netCash({in:9.51,out:-10.32}),-0.81);
  assert.equal(netCash({in:110,out:-10}),100);
  const hints=invoiceHints({name:"Invoice-ABC-12345.pdf",from:"Vendor Ltd"},[{party:"Vendor"},{entry_doc:"ABC-12345"},{party:"Other"}]);
  assert.equal(hints.length,2);
  assert.equal(hints[0].exact,true);
});
