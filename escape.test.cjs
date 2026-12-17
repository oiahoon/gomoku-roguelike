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
