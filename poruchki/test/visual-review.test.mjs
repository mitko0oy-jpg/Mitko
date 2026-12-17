import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {NetlifyDB} from "@netlify/database-dev";
import {q,closeDatabase} from "../netlify/lib/db.mts";
import {withCompany} from "../netlify/lib/tenant.mts";
import {videoFrames} from "../netlify/lib/clip-review.mts";
import {visualReview} from "../netlify/lib/visual-review.mts";
import api from "../netlify/functions/visual-review.mts";

// All network and AI operations are in-memory substitutes. Only the SQL
// migrations and the FFmpeg worker run with their actual implementations.
const db=new NetlifyDB({logger:()=>{}});
const previous=process.env.NETLIFY_DB_URL;
const account="act_111",ad="301";
const base={creative_id:"601",image_hash:"match"};
const setInfo=info=>q("UPDATE meta_objects SET info=$1::jsonb WHERE company_id=1 AND id='301'",[JSON.stringify(info)]);
const read=(io,generate=false,admin=true,company=1,act=account,id=ad)=>
  withCompany(company,()=>visualReview(act,id,generate,admin,io));
const values=()=>q("SELECT key,value FROM settings WHERE key LIKE 'visual-review-v1:%'");
const asset="https://scontent-sof1.xx.fbcdn.net/example.png?sig=private-url";
const movie="https://video-sof1.xx.fbcdn.net/example.mp4";
const observed={scene:"Книга на маса.",colors:["Синьо","Бяло"],layout:"Корицата е в центъра.",
  hook:"Заглавието се откроява.",readability:"Текстът е дребен.",improvement:"Увеличи заглавието."};
function png(w=1080,h=1080){
  const buf=Buffer.alloc(64);
  buf.write("89504e470d0a1a0a0000000d49484452",0,"hex");
  buf.writeUInt32BE(w,16);
  buf.writeUInt32BE(h,20);
  return buf;
}
function jpg(){
  const buf=Buffer.alloc(48);
  buf.write("ffd8ffc0000b0800e001b003",0,"hex");
  return buf;
}
const mp4=Buffer.from("000000186674797069736f6d0000020069736f6d69736f32","hex");
const response=(data=png(),type="image/png",headers={})=>new Response(data,{headers:{"content-type":type,...headers}});
function mock({creative={},live={},video={},images=[],download,frames,analyze}={}){
  const calls={reads:[],downloads:[],samples:[],model:[]};
  const io={
    connect:async()=>async(path,params,ms)=>{
      calls.reads.push({path,params,ms});
      if(path==="301")return {id:ad,account_id:"111",creative:{id:"601",image_url:asset,...creative},...live};
      if(path==="701")return {id:"701",source:movie,...video};
      if(path==="act_111/adimages")return {data:images};
      throw new Error("Unexpected graph request");
    },
    fetch:async(url,settings)=>{
      calls.downloads.push({url:url.href,settings});
      if(download)return download();
      return url.href===movie?response(mp4,"video/mp4"):response();
    },
    frames:async(...args)=>{
      calls.samples.push(args);
      return frames??[jpg(),jpg(),jpg()];
    },
    analyze:async(pictures,ms)=>{
      calls.model.push({pictures,ms});
      return analyze?analyze():{...observed,private:"private-ai",kind:"frames",at:"1970"};
    }
  };
  return {calls,io};
}
test.before(async()=>{
  process.env.NETLIFY_DB_URL=await db.start();
  await db.applyMigrations(new URL("../netlify/database/migrations/",import.meta.url).pathname);
  await q("INSERT INTO companies(id,name) VALUES(2,'Second')");
  await q(`INSERT INTO meta_accounts(company_id,id,name,currency,timezone,synced_at) VALUES
    (1,'act_111','First','EUR','Europe/Sofia',now()),(2,'act_111','Outside','EUR','Europe/Sofia',now()),
    (1,'act_222','Second','EUR','Europe/Sofia',now())`);
  await q(`INSERT INTO meta_objects(company_id,id,level,account_id,campaign_id,adset_id,name,status,effective_status,info) VALUES
    (1,'301','ad','act_111','101','201','Banner','ACTIVE','ACTIVE','{}'),
    (1,'201','adset','act_111','101',NULL,'Set','ACTIVE','ACTIVE','{}'),
    (2,'301','ad','act_111','101','201','Outside','ACTIVE','ACTIVE',$1::jsonb)`,[JSON.stringify(base)]);
  for(const role of ["admin","staff"]){
    const [user]=await q("INSERT INTO users(company_id,email,role,password_hash) VALUES(1,$1,$2,'test') RETURNING id",[role+"@example.test",role]);
    await q("INSERT INTO sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 hour')",
      [createHash("sha256").update("mock-"+role).digest("hex"),user.id]);
  }
});
test.beforeEach(async()=>{
  await q("DELETE FROM settings WHERE key LIKE 'visual-review-v1:%'");
  await q("DELETE FROM rate_hits");
  await setInfo(base);
});
test.after(async()=>{
  await closeDatabase();
  await db.stop();
  if(previous===undefined)delete process.env.NETLIFY_DB_URL;
  else process.env.NETLIFY_DB_URL=previous;
});

test("GET is local only, POST requires an explicit admin JSON request for an ad, never a URL",async()=>{
  function request(role,method="GET",params={account,ad}){
    const get=method==="GET";
    return api(new Request("https://orderdesk.test/api/visual-review"+(get?"?"+new URLSearchParams(params):""),
      {method,headers:{"content-type":"application/json",cookie:"pr_s=mock-"+role},body:get?undefined:JSON.stringify(params)}),{});
  }
  assert.equal((await request("none")).status,401);
  assert.equal((await request("staff","POST")).status,403);
  assert.equal((await request("admin","PUT")).status,405);
  for(const method of ["GET","POST"]){
    assert.equal((await request("admin",method,{account,ad,url:asset})).status,400);
    assert.equal((await request("admin",method,{account,ad:asset})).status,400);
  }
  const staff=await request("staff");
  assert.equal(staff.status,200);
  assert.equal(staff.headers.get("cache-control"),"no-store");
  assert.equal((await staff.json()).canAnalyze,false);
  assert.equal((await (await request("admin")).json()).canAnalyze,true);
  assert.deepEqual(await values(),[]);
  assert.deepEqual(await q("SELECT * FROM rate_hits"),[]);
});

test("ad selection and authorization are checked before any media request",async()=>{
  const {io,calls}=mock();
  await assert.rejects(read(io,true,false),{status:403});
  await assert.rejects(read(io,true,true,1,"act_222"),{status:404});
  await assert.rejects(read(io,true,true,1,account,"201"),{status:404});
  await assert.rejects(read(io,true,true,1,"../graph"),{status:400});
  await assert.rejects(read(io,true,true,1,account,"301?fields="),{status:400});
  for(const info of [{},{...base,cards:3},{...base,variants:2}]){
    await setInfo(info);
    const r=await read(io);
    assert.equal(r.canAnalyze,false);
    assert.ok(r.reason);
    await assert.rejects(read(io,true),{status:422});
  }
  assert.equal(calls.reads.length,0);
  assert.deepEqual(await values(),[]);
});

test("one actual image is sent once, only controlled observations persist per tenant and creative",async()=>{
  const {io,calls}=mock();
  assert.equal((await read(io)).review,null);
  assert.equal(calls.reads.length,0);
  const r=await read(io,true);
  assert.equal(r.cached,false);
  assert.equal(r.canAnalyze,false);
  assert.deepEqual(r.review,{...observed,kind:"image",frames:1,at:r.review.at});
  assert.equal(new Date(r.review.at).toISOString(),r.review.at);
  assert.deepEqual((await read(io,false,false)).review,r.review);
  assert.equal((await read(io,true)).cached,true);
  assert.equal((await read(io,false,true,2)).review,null);
  assert.deepEqual(calls.reads.map(r=>r.path),[ad]);
  assert.equal(calls.downloads.length,1);
  const {settings,url}=calls.downloads[0];
  assert.equal(url,asset);
  assert.equal(settings.method,"GET");
  assert.equal(settings.redirect,"error");
  assert.equal(settings.credentials,"omit");
  assert.equal(settings.headers,undefined);
  assert.ok(settings.signal instanceof AbortSignal);
  assert.equal(calls.model.length,1);
  assert.deepEqual(calls.model[0].pictures,[{mime:"image/png",data:png()}]);
  assert.ok(calls.model[0].ms<=15500);
  const saved=await values();
  assert.deepEqual(saved.map(r=>r.value),[r.review]);
  assert.doesNotMatch(JSON.stringify(saved),/private|fbcdn|image_hash|base64/);
  await setInfo({...base,image:"https://cdn.fbcdn.net/new-signature",title:"New title"});
  assert.equal((await read(io)).cached,true);
  for(const info of [{...base,creative_id:"602"},{...base,image_hash:"new"},{...base,video:true}]){
    await setInfo(info);
    assert.equal((await read(io)).review,null);
  }
});

test("live ad, account, creative, image hash, kind and unambiguous single media must match",async()=>{
  for(const options of [{live:{id:"302"}},{live:{account_id:"222"}},{creative:{id:"602"}},
    {creative:{image_hash:"changed"}},{creative:{video_id:"701"}},{creative:{object_type:"VIDEO"}},
    {creative:{object_story_spec:{link_data:{child_attachments:[{}]}}}},
    {creative:{asset_feed_spec:{images:[{},{}]}}},{creative:{asset_feed_spec:{images:[{}],videos:[{}]}}}]){
    const {io,calls}=mock(options);
    await assert.rejects(read(io,true),e=>[409,422].includes(e.status));
    assert.equal(calls.downloads.length+calls.model.length,0);
  }
  assert.deepEqual(await values(),[]);
});

test("thumbnail-only, untrusted or credential-bearing URLs never trigger a download",async()=>{
  for(const image_url of [null,"https://127.0.0.1/a","http://cdn.fbcdn.net/x","https://cdn.fbcdn.net.invalid/x",
    "https://user:pass@cdn.fbcdn.net/x","https://cdn.fbcdn.net:9000/x","https://cdn.fbcdn.net/x?access_token=hidden",
    "data:image/jpeg;base64,abc",asset]){
    const {io,calls}=mock({creative:{image_url,thumbnail_url:asset}});
    await assert.rejects(read(io,true),{status:422});
    assert.equal(calls.downloads.length+calls.model.length,0);
  }
  assert.deepEqual(await values(),[]);
});

test("account image lookup is restricted to the precise live hash",async()=>{
  const creative={image_url:null,object_story_spec:{link_data:{image_hash:"match"}}};
  const missing=mock({creative,images:[{hash:"another",url:asset}]});
  await assert.rejects(read(missing.io,true),{status:422});
  assert.equal(missing.calls.downloads.length,0);
  const {io,calls}=mock({creative,images:[{hash:"match",url:asset}]});
  assert.equal((await read(io,true)).review.kind,"image");
  assert.deepEqual(calls.reads.map(r=>r.path),["301","act_111/adimages"]);
  assert.deepEqual(calls.reads[1].params.hashes,["match"]);
});

test("rejects short, malformed, redirected or oversized payloads without invoking the model",async()=>{
  for(const download of [()=>response(png(64,64)),()=>response(png(7100,7000)),()=>response(Buffer.alloc(12)),
    ()=>response(png(),"text/html"),()=>response(png(),"image/jpeg"),()=>Response.redirect(asset),
    ()=>response(png(),"image/png",{"content-length":"4600000"}),()=>response(Buffer.alloc(3600001)),
    ()=>{throw new Error("private-upstream-error")} ]){
    const {io,calls}=mock({download});
    await assert.rejects(read(io,true),e=>e.status===422&&!e.message.includes("private"));
    assert.equal(calls.model.length,0);
  }
  assert.deepEqual(await values(),[]);
});

test("only three decoded frames from an actual MP4 can produce a video review, never its cover",async()=>{
  await setInfo({...base,video:true});
  const creative={object_story_spec:{video_data:{video_id:"701",image_url:asset}}};
  for(const opt of [{video:{id:"702"}},{video:{source:null}},{video:{source:"https://example.test/clip.mp4"}},
    {download:()=>response()},{download:()=>response(png(),"video/mp4")},{frames:[jpg()]},{frames:[png(),png(),png()]},
    {creative:{...creative,video_id:"702"}}]){
    const bad=mock({creative,...opt});
    await assert.rejects(read(bad.io,true),{status:422});
    assert.equal(bad.calls.model.length,0);
    assert.ok(bad.calls.downloads.every(x=>x.url===movie));
  }
  const {io,calls}=mock({creative});
  const r=await read(io,true);
  assert.equal(r.review.kind,"frames");
  assert.equal(r.review.frames,3);
  assert.deepEqual(calls.reads.map(r=>r.path),["301","701"]);
  assert.equal(calls.samples.length,1);
  const [buf,count,ms]=calls.samples[0];
  assert.deepEqual(buf,mp4);
  assert.equal(count,3);
  assert.ok(ms<=7500);
  assert.deepEqual(calls.model[0].pictures,Array.from({length:3},()=>({mime:"image/jpeg",data:jpg()})));
});

test("partial or unsafe model outputs and changed creatives are discarded, lease is released",async()=>{
  for(const output of [{},{...observed,hook:"https://example.test/"},{...observed,colors:[]},
    {...observed,layout:"<script>"},{...observed,scene:"1".repeat(420)}]){
    const {io}=mock({analyze:()=>output});
    await assert.rejects(read(io,true),{status:502});
    assert.deepEqual(await values(),[]);
  }
  const {io}=mock({analyze:async()=>{await setInfo({...base,creative_id:"602"});return observed}});
  await assert.rejects(read(io,true),{code:"creative_changed"});
  assert.deepEqual(await values(),[]);
});

test("concurrent double clicks acquire one database lease and incur one model call",async()=>{
  let notify,finish;
  const started=new Promise(resolve=>{notify=resolve});
  const pause=new Promise(resolve=>{finish=resolve});
  const {io,calls}=mock({analyze:async()=>{notify();await pause;return observed}});
  const first=read(io,true);
  await Promise.race([started,first]);
  try{
    await assert.rejects(read(io,true),{status:409,code:"pending"});
    assert.equal((await read(io)).review,null);
  }finally{finish()}
  assert.equal((await first).cached,false);
  assert.equal(calls.model.length,1);
  assert.equal((await values()).length,1);
});

test("company rate limit blocks new downloads and leaves no pending lease",async()=>{
  await q("INSERT INTO rate_hits(key,window_start,count) VALUES ('visual-review:requests@1',now(),12)");
  const {io,calls}=mock();
  await assert.rejects(read(io,true),{status:429});
  assert.equal(calls.reads.length,0);
  assert.deepEqual(await values(),[]);
  assert.equal((await read(io,true,true,2)).review.kind,"image");
});

test("the isolated FFmpeg worker retains its default five frames and samples the same first three for ads",async t=>{
  assert.deepEqual(await videoFrames(mp4,3,10),[]);
  assert.deepEqual(await videoFrames(Buffer.alloc(32)),[]);
  const movie=spawnSync("ffmpeg",["-hide_banner","-loglevel","error","-f","lavfi","-i","testsrc2=size=320x240:rate=5",
    "-t","5","-c:v","libx264","-threads","1","-pix_fmt","yuv420p","-movflags","frag_keyframe+empty_moov","-f","mp4","pipe:1"]);
  if(movie.error?.code==="ENOENT"){t.skip("ffmpeg CLI required to synthesize test clip");return}
  assert.equal(movie.status,0,movie.stderr?.toString());
  const opening=await videoFrames(movie.stdout,3,7500);
  const landing=await videoFrames(movie.stdout);
  assert.equal(opening.length,3);
  assert.equal(landing.length,5);
  assert.ok(opening.every((frame,i)=>frame[0]===255&&frame[1]===216&&frame.equals(landing[i])));
  assert.ok(!opening[0].equals(opening[2]));
});

test("banner memory reads only the current company's matching review and exposes fixed labels to planning",async()=>{
  const {bannerMemory}=await import("../netlify/lib/banner-memory.mts");
  const {visualBrief}=await import("../netlify/lib/visual-memory.mts");
  const {sofiaDay}=await import("../netlify/lib/dates.mts");
  const {io,calls}=mock();
  const memory=async()=>withCompany(1,async()=>(await bannerMemory(account,"EUR","bg",8)).visual);
  await setInfo({...base,link:"https://shop.bg/kit"});
  await q("UPDATE meta_objects SET name='BG' WHERE company_id=1 AND id='201'");
  await q("INSERT INTO meta_stats(company_id,ad_id,account_id,day,spend) VALUES(1,'301','act_111',$1,10)",[sofiaDay(Date.now())]);
  await read(io,true,true,2);
  assert.equal((await memory()).items[0].observed,undefined);
  await read(io,true);
  const stored=await memory();
  const plan=visualBrief(stored,"201","https://shop.bg/kit");
  assert.deepEqual(plan[0].observed,{source:"image",colors:["синьо","бяло"],layout:[]});
  assert.doesNotMatch(JSON.stringify(stored),/private-ai|Корицата е в центъра|Книга на маса/);
  await setInfo({...base,creative_id:"602",link:"https://shop.bg/kit"});
  assert.equal((await memory()).items[0].observed,undefined);
  assert.equal(calls.model.length,2);
});
