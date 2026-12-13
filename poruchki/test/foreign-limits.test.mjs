import test from 'node:test';
import assert from 'node:assert/strict';
import {foreignSummary} from '../netlify/lib/foreign-limits.mts';
const start='2026-12-09',end='2026-12-14';
const sale={delivered:start,country:'SK',gross:25,net:20,vatMissing:false,dateGuess:false,fixed:null,lines:[
 {name:'Test',qty:2,gross:16,kind:'physical'},{name:'PDF',qty:1,gross:4,kind:'digital'},{name:'Куриер',qty:1,gross:5,kind:'shipping'}]};
const report=(rows,price=1.15)=>foreignSummary(rows,new Map([['test',price]]),start,end);
test("inclusive delivery dates, all destinations except BG, no shipping or PDF in physical goods",()=>{
 const r=report([sale,{...sale,country:'SI',delivered:end},{...sale,country:'BG'},{...sale,delivered:'2026-12-08'},{...sale,delivered:'2026-12-15'},{...sale,country:''}]);
 assert.deepEqual([r.total.orders,r.total.gross,r.total.goods,r.total.cost,r.unlocated],[2,5000,3200,460,1]);
 assert.equal(r.first,null);
});
test("earliest crossing, simultaneous thresholds, exact equality, missing costs",()=>{
 const later={...sale,delivered:end,gross:100000};
 assert.equal(report([sale,later],5000).first.day,start);
 assert.deepEqual(report([later],5000).first,{day:end,goods:true,turnover:true});
 assert.equal(report([later,sale],1).first.turnover,true);
 assert.equal(report([sale],0).total.missing,1);
 assert.equal(report([sale],4999.99).first,null);
});
