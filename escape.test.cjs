'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const G=require('./engine.js'),I=require('./insight.js');
function line(n=3) {
  const s=G.adventure(1);
  s.bans.fill(null); s.terrain.fill(null);
  s.board.fill('normal',0,3);
  s.bag=Array(n).fill('normal');
  s.level='expert';
  return s;
}
function verify(s,kind,fuse=false) {
  const before=structuredClone(s), plan=I.escape(s);
  assert.deepEqual(s,before);
  assert.equal(plan.kind,kind);
  assert.equal(plan.fuse,fuse);
  const ready=fuse?G.fuse(s,'lock'):s;
  const result=G.play(ready,plan.i,plan.slot);
  assert(!result.black.points);
  assert(plan.ends.some(j=>G.preview(result.state,j)?.points));
}
test('escape costs one stock only when a crafted lock is necessary',()=>{
  verify(line(),'lock',true);
  const s=line(2);
  assert.equal(I.escape(s),null);
  s.bag[1]='lock';
  verify(s,'lock');
  s.bans[4]='white';
  verify(s,'safe');
  s.bans[4]='black';
  assert.equal(I.escape(s),null);
  assert.equal(I.escape({...line(),fused:true}),null);
});
test('escape respects the last stone, reward, active tutorial, immediate win and hidden draws',()=>{
  for(const patch of [{bag:['lock']},{reward:true},{demo:true},{over:'stuck'},{adventure:false}])
    assert.equal(I.escape({...line(),...patch}),null);
  const s=line(9);
  assert.equal(I.escape(s),null);
  s.dry=5;
  const plan=I.escape(s);
  s.bag.fill('gold',3); s.rng++;
  assert.deepEqual(I.escape(s),plan);
  s.board[3]='normal';
  assert.equal(I.escape(s),null);
});
test('the announced reply and distinct open ends are safe setups even without fusion',()=>{
  const s=line(2);
  s.board.fill('white',7,11); s.threat=11;
  verify(s,'forecast');
  const t=line(2);
  t.board[0]=null;t.board[3]='normal';
  verify(t,'fork');
});
test('a publicly visible borrow can replace a paid lock even with only three stones',()=>{
  const s=line();
  s.board.fill(null);
  for(const i of [2,9,16,23]) s.board[i]='white';
  s.threat=30;
  for(const i of [28,29,31]) s.board[i]='normal';
  verify(s,'borrow');
  const h=I.escape(s);
  assert.equal(h.i,32);
  assert.equal(h.ends[0],I.setup(s,h.i,h.slot).i);
  const next=G.play(s,h.i,h.slot).state;
  assert.equal(G.preview(next,h.ends[0]).points,h.points);
});
test('interrupt advice needs a playable, surviving lock and an actual white reply',()=>{
  const s=line();
  s.threat=35; s.bans[35]='black';
  for(const i of [14,21,28,42]) s.board[i]='white';
  assert.deepEqual(I.interrupts(s),[]);
  assert.deepEqual(I.interrupts(G.fuse(s,'lock')),[36]);
  s.bag[2]='lock';
  assert.deepEqual(I.interrupts(s),[36]);
  s.bag=['lock'];
  assert.deepEqual(I.interrupts(s),[]);
  s.skills=['revive'];
  assert.deepEqual(I.interrupts(s),[36]);
  s.board[36]='normal';
  assert.deepEqual(I.interrupts(s),[]);
  for(const i of [37,38,39,40]) s.board[i]='normal';
  s.board[36]=null;
  assert(G.preview(s,36).points);
  assert.deepEqual(I.interrupts(s),[]);
});
