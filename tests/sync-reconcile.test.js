import { test } from 'node:test';
import assert from 'node:assert/strict';
import {checkRecords, sameData, mergeThreeWay, replaceRecords} from '../src/sync-reconcile.js';
const base = {m2_students:'[{"id":1}]',m2_gradebooks:'{}',m2_saved_preparations:'[]'};
const phone = {...base,m2_gradebooks:'{"math":{"marks":{"1":87.5}}}'};
const pc = {...base,m2_saved_preparations:'[1]'};
test('Merged local snapshot includes both changes and is stable on a second sync',()=>{
  const {merged,conflicts}=mergeThreeWay(base,phone,pc);
  assert.deepEqual(conflicts,[]);
  assert.deepEqual(merged,{...phone,m2_saved_preparations:'[1]'});
  assert.ok(sameData(merged,mergeThreeWay(merged,merged,merged).merged));
});
test('Do not merge conflicting marks or concurrent roster/marks edits',()=>{
  assert.ok(mergeThreeWay(base,phone,{...phone,m2_gradebooks:'{"math":{}}'}).conflicts.length);
  assert.ok(mergeThreeWay(base,phone,{...pc,m2_students:'[]'}).conflicts.length);
});
test('Reject partial or malformed snapshots before replacing local grades',()=>{
  for (const invalid of [{}, {...base,m2_students:'[null]'}, {...base,m2_gradebooks:'[]'}, {...base,x:'1'}])
    assert.throws(()=>checkRecords(invalid));
  assert.equal(checkRecords(phone),phone);
});
test('Quota errors roll back data already written',()=>{
  const state={...base};
  const store={removeItem(k){delete state[k]},setItem(k,v){if (v==='[1]') throw Error('full'); state[k]=v}};
  assert.throws(()=>replaceRecords(store,base,{...phone,m2_saved_preparations:'[1]'}),/full/);
  assert.deepEqual(state,base);
});
