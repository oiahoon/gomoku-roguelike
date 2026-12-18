'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {create}=require('./submission.js');
const finish={finishId:'abc',over:'empty',seed:24,score:2500,turn:40};
const board='day:2026-12-18';
function setup() {
  let value;
  return ()=>create((k,f)=>value??f,(k,v)=>{value=JSON.parse(JSON.stringify(v))});
}
test('accepted finishes, including unchanged records, lose the post CTA across reloads',()=>{
  const reload=setup(), log=reload();
  assert.equal(log.primary(finish),true);
  log.begin(finish);
  assert.equal(log.canPost(finish),false);
  assert.equal(log.remember(finish,board),true);
  for(const store of [log,reload()]) {
    assert.equal(store.get({...finish}).board,board);
    assert.equal(store.canPost({...finish}),false);
    assert.equal(store.primary({...finish}),false);
    assert.equal(store.canPost({...finish,finishId:'another'}),true);
  }
});
test('withdrawals allow deliberate reposts only and leave unrelated days alone',()=>{
  const reload=setup(), log=reload();
  log.remember(finish,board);log.withdraw(finish,'day:2026-12-17');
  assert.equal(log.canPost(finish),false);
  log.withdraw(finish,board);
  assert.equal(reload().canPost(finish),true);
  assert.equal(reload().primary(finish),false);
  assert.equal(log.remember(finish,board),true);
  assert.equal(reload().canPost(finish),false);
});
test('a late success for a previous run cannot replace or mark a new finish',()=>{
  const reload=setup(), log=reload();
  const next={...finish,finishId:'new',daily:'2026-12-18'};
  log.begin(finish);log.begin(next);log.remember(next,next.daily);
  log.remember(finish,board);
  assert.equal(reload().get(next).board,next.daily);
  assert.equal(reload().get(finish).board,board);
  assert.equal(log.remember(next,board),false);
  assert.equal(log.remember(next,'2026-12-19'),false);
});
test('a failed upload can be retried and does not leave a local receipt',()=>{
  const reload=setup(),log=reload();
  log.begin(finish);log.fail(finish,'offline');
  assert.equal(log.primary(finish),true);
  assert.equal(reload().get({...finish}),undefined);
  const ephemeral=create(()=>null,()=>false);
  ephemeral.remember(finish,board);
  assert.equal(ephemeral.canPost(finish),false);
});
