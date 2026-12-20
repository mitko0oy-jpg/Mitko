import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash,randomBytes} from "node:crypto";
import {client, scope, origin, resource, consent, authorized, redeem, tokenRequest, status, companyOf} from "../netlify/lib/dot-link.mts";
const now = Date.parse("2026-12-19T13:00:00Z");
const redirect_uri = "https://chatgpt.com/connector_platform_oauth_redirect";
const code_verifier = randomBytes(32).toString("base64url");
const auth = {response_type:"code",client_id:client,resource,scope,redirect_uri,code_challenge_method:"S256",
  code_challenge:createHash("sha256").update(code_verifier).digest("base64url"),state:"test-state"};
const request = (params={},allow=true) => consent(new URLSearchParams({...auth,...params}).toString(),7,4,allow,now);
function issue() {
  const {redirect,pending} = request();
  const url = new URL(redirect);
  assert.equal(url.origin+url.pathname,redirect_uri);
  assert.equal(url.searchParams.get("iss"),origin);
  assert.equal(url.searchParams.get("state"),auth.state);
  const code = url.searchParams.get("code");
  const values = {client_id:client,code,redirect_uri,code_verifier,resource,grant_type:"authorization_code"};
  const req = tokenRequest(new URLSearchParams(values));
  return {link:{pending},req,values};
}
test("OrderDesk consent accepts the registered ChatGPT public client with S256 and read permission only",()=>{
  for(const param of [{client_id:"other"},{redirect_uri:redirect_uri+"/"},{redirect_uri:"https://other.invalid/callback"},
    {scope:"reports.write"},{code_challenge:""},{code_challenge_method:"plain"},{resource:origin},{state:""},{response_type:"token"}])
    assert.equal(request(param),null);
  const denied=request({},false);
  assert.equal(new URL(denied.redirect).searchParams.get("error"),"access_denied");
  assert.ok(!denied.pending);
  assert.ok(request({scope:scope+" offline_access"}).pending);
  assert.equal(consent(new URLSearchParams(auth)+"&resource=another",7,4,true,now),null);
});
test("Codes bind verifier, client, resource, callback and company, expire and are consumed once",()=>{
  const {link,req,values}=issue();
  assert.equal(req.company,7);
  assert.equal(companyOf(values.code,"refresh"),0);
  assert.ok(!JSON.stringify(link).includes(values.code));
  assert.equal(redeem(req,link,now+180000),null);
  for(const change of [{code_verifier:"a".repeat(43)},{code:values.code.replace(".7.",".8.")},{redirect_uri:"https://other.invalid"},
      {scope:"reports.write"},{client_id:"other"},{resource:origin}]) {
    const bad=tokenRequest(new URLSearchParams({...values,...change}));
    assert.ok(!bad || !redeem(bad,link,now));
  }
  const {next,result} = redeem(req,link,now);
  assert.equal(redeem(req,next,now),null);
  assert.equal(authorized(result.access_token,next,now).owner,4);
  assert.equal(authorized(result.access_token,next,now+3600000),null);
  assert.equal(authorized(result.refresh_token,next,now),null);
  assert.ok(!JSON.stringify(next).includes(result.access_token));
  assert.ok(!JSON.stringify(next).includes(result.refresh_token));
  assert.ok(!JSON.stringify(status(next,now)).includes("Hash"));
});
test("Rotated refresh, revoked and expired credentials never reactivate access",()=>{
  const {link,req}=issue();
  const {next,result}=redeem(req,link,now);
  const refresh=tokenRequest(new URLSearchParams({client_id:client,refresh_token:result.refresh_token,grant_type:"refresh_token"}));
  const rotated=redeem(refresh,next,now+1000);
  assert.equal(redeem(refresh,rotated.next,now+2000),null);
  assert.equal(authorized(result.access_token,rotated.next,now+2000),null);
  assert.equal(authorized(rotated.result.access_token,{},now+2000),null);
  assert.equal(redeem(refresh,{},now+5000),null);
  assert.equal(redeem(refresh,next,now+90*86400000),null);
  assert.ok(!status(next,now+90*86400000).connected);
  assert.equal(authorized(result.access_token,{grant:{...next.grant,audience:origin}},now),null);
});
