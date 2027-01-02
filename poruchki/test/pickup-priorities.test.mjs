import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

async function loadRules() {
  const entry = new URL("../netlify/lib/priority-rules.mts", import.meta.url);
  if (process.features.typescript) return import(entry.href);
  // Node 20 has no native TypeScript loader. Use the existing dev dependency in memory.
  const { build } = await import("esbuild");
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(entry)], bundle: true, platform: "node", format: "esm", write: false,
  });
  return import("data:text/javascript;base64," + Buffer.from(outputFiles[0].contents).toString("base64"));
}
const { acceptsOwner, canSample, classify, evaluateOffice, present, stage } = await loadRules();
const now = new Date("2027-01-02T09:00:00Z");
const after = new Date("2027-01-15T22:00:00Z");
const trial = (opts = {}) => ({
  start: "2027-01-02", owner: 17, records: [],
  scope: {shopId: "internal-shop", shop: "Test", product: "Book"}, ...opts,
});
const row = (id, opts = {}) => ({
  id, day: 5, courier: "speedy", arrived: "2026-12-29T08:30:00Z",
  stay: "internal-stay-" + id, recipient: "recipient-" + id,
  office: true, allowed: true, contact: false, fresh: true,
  cod: true, duplicate: false, delta: 9, ...opts,
});

test("only the unscoped, unique platform owner in the selected company qualifies", () => {
  const user = {company: 1, id: 17, role: "admin", owner: true, shops: null};
  assert.equal(acceptsOwner(user, 1, 17), true);
  for (const patch of [
    {company: 2}, {role: "staff"}, {role: "partner"}, {owner: false}, {owner: 1},
    {id: 18}, {shops: []}, {shops: ["internal-shop"]}, {shops: undefined},
  ]) assert.equal(acceptsOwner({...user, ...patch}, 1, 17), false);
  assert.equal(acceptsOwner(user, 1, null), false);
  for (const id of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])
    assert.equal(acceptsOwner({...user, id}, 1, id), false);
});

test("14 Sofia dates inclusive, one sample per day, no sampling before, after or while stopped", () => {
  const t = trial();
  assert.equal(canSample(t, new Date("2027-01-01T21:59:59Z")), false);
  assert.equal(canSample(t, new Date("2027-01-01T22:00:00Z")), true);
  t.records.push(evaluateOffice([], now).record);
  assert.equal(canSample(t, new Date("2027-01-02T21:59:59Z")), false);
  assert.equal(canSample(t, new Date("2027-01-02T22:00:00Z")), true);
  assert.equal(stage(t, "2027-01-15"), "shadow");
  assert.equal(canSample(t, new Date("2027-01-15T21:59:59Z")), true);
  assert.equal(canSample(t, after), false);
  assert.equal(stage(t, "2027-01-16"), "complete");
  assert.equal(canSample(trial({stopped:true}), now), false);
});

test("Sofia midnight still ends the trial across both daylight saving changes", () => {
  for (const [start, nextDay] of [["2027-03-20", "2027-04-02T21:00:00Z"], ["2027-10-23", "2027-11-05T22:00:00Z"]]) {
    const t = trial({start});
    assert.equal(canSample(t, new Date(Date.parse(nextDay) - 1)), true);
    assert.equal(canSample(t, new Date(nextDay)), false);
  }
  const inFold = trial({start:"2027-10-23", records:[evaluateOffice([],new Date("2027-10-31T00:30:00Z")).record]});
  assert.equal(canSample(inFold, new Date("2027-10-31T01:30:00Z")), false);
});

test("only days 5 to 7, confirmed cash on delivery and fresh, permitted office stays qualify", () => {
  for (const day of [5, 6, 7]) for (const courier of ["econt", "speedy"])
    assert.equal(classify(row(1, {day, courier})), "");
  for (const patch of [
    {day: 4}, {day: 8}, {day: 5.5}, {day: NaN}, {id: 0}, {stay: ""}, {recipient: ""},
    {courier: "packeta"}, {office: false}, {fresh: false}, {contact: true}, {cod: false},
    {duplicate: true}, {allowed: false},
  ]) assert.notEqual(classify(row(1, patch)), "");
});

test("same-day amount breaks ties, missing costs stay null, earlier arrival beats higher value", () => {
  const rows = [
    row(40, {delta: 100}), row(3, {day: 6, delta: 0}), row(2, {day: 6, delta: 0}),
    row(4, {day: 6, delta: null}), row(7, {day: 7, delta: null}),
  ];
  for (const input of [rows, rows.slice().reverse()]) {
    const {top, summary} = evaluateOffice(input, now);
    assert.deepEqual(top.map(r=>[r.id,r.delta]), [[7,null],[2,0],[3,0]]);
    assert.equal(summary.eligible, 5);
    assert.equal(summary.unknownCosts, 2);
  }
});

test("repeated stays are withheld and a recipient takes at most one place in either order", () => {
  const {record, summary, top} = evaluateOffice([
    row(1), row(2,{stay:"internal-stay-1"}), row(3), row(4,{recipient:"recipient-3",delta:40}),
    row(5,{duplicate:true}), row(6,{contact:true}), row(7,{stay:"new-stay",recipient:"recipient-6"}),
  ], now);
  assert.deepEqual(record.baseline, ["internal-stay-3","new-stay"]);
  assert.deepEqual(record.proposed, ["internal-stay-3","new-stay"]);
  assert.deepEqual(top.map(x=>x.id), [3,7]);
  assert.equal(summary.eligible + summary.reasons.reduce((n,x)=>n+x.count,0), summary.total);
});

test("the same cases in a different order are separate from membership changes", () => {
  const a=evaluateOffice([row(1),row(2,{delta:30})],now);
  const b=evaluateOffice([row(3),row(4),row(5),row(6,{delta:40})],new Date("2027-01-03T08:00:00Z"));
  const c=evaluateOffice([row(7)],new Date("2027-01-04T08:00:00Z"));
  const t=trial({records:[a.record,b.record,c.record],reviews:{
    "internal-stay-1":"2027-01-02T10:00:00Z","internal-stay-6":"2027-01-04T08:00:00Z"
  }});
  const v=present(t,after);
  assert.deepEqual([v.comparable,v.changed,v.different,v.checked,v.sameDay],[2,2,1,2,1]);
  assert.deepEqual([v.four,v.tied,v.missing.length,v.bills],[1,1,11,7]);
  assert.equal(v.missing[0],"2027-01-05");
  assert.equal(present(trial({records:[a.record]}),now).missing.length,0);
});

test("no priorities when all cases need manual review or no parcels remain", () => {
  const old = Array.from({length: 9}, (_,i)=>row(i+1,{day:10+i%6}));
  const other = Array.from({length: 9}, (_,i)=>row(i+10,{courier:"packeta"}));
  for (const list of [[], [...old,...other]]) {
    const e=evaluateOffice(list,now);
    assert.deepEqual(e.top, []);
    assert.equal(e.summary.total, list.length);
    assert.equal(e.summary.eligible, 0);
  }
});

test("shadow and stop hide all rows; completion exposes only live fields, never previous picks", () => {
  const first = evaluateOffice([row(1,{delta:3}), row(2,{delta:9})],now);
  const next = evaluateOffice([row(2)],new Date("2027-01-03T10:00:00Z"));
  const t = trial({records:[first.record,next.record]});
  const hidden = present(t,now,first);
  assert.equal(hidden.days,2);
  assert.equal(hidden.changed,1);
  assert.equal(hidden.cases,2);
  assert.deepEqual(hidden.current.top,[]);
  assert.equal(present({...t, stopped:true},after,first).current,null);
  assert.equal(present(t,after).current,null);
  const live = evaluateOffice([row(3,{phone:"not-for-browser",customer:"private-data",delta:null})],after);
  const visible = present(t,after,live);
  assert.deepEqual(visible.current.top,[{id:3,day:5,courier:"speedy",delta:null}]);
  assert.deepEqual(present(t,after,evaluateOffice([],after)).current.top,[]);
  for (const dto of [hidden,visible,present({...t,stopped:true},after,first)]) {
    assert.deepEqual(dto.scope,{shop:"Test",product:"Book"});
    assert.doesNotMatch(JSON.stringify(dto),/internal-|recipient-|private-data|not-for-browser|"(owner|records|baseline|proposed|stays|recipient|phone|arrived|shopId)":/);
  }
});
