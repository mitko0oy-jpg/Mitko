import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('Both warehouse forms accept whole packs and fractional unit ratios',()=>{
  const source=readFileSync(new URL('../public/assets/sklad.js',import.meta.url),'utf8');
  const inputs=source.match(/<input [^>]*name="units"[^>]*>/g);
  assert.equal(inputs.length,2);
  for(const field of inputs){
    const attr=k=>Number(field.match(new RegExp(k+'="([0-9.]+)"'))[1]);
    for(const n of [.01,.5,1,2,3,5,7,1000]){
      assert.ok(n>=attr('min')&&n<=attr('max'));
      const steps=(n-attr('min'))/attr('step');
      assert.ok(Math.abs(steps-Math.round(steps))<1e-8);
    }
  }
});
