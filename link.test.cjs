'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const G=require('./engine.js'),M=require('./moments.js');
function cross(){
  const s=G.adventure(2);
  s.terrain.fill(null);
  s.bans.fill('white');
  s.bag.fill('normal');
  s.board.fill('normal',0,4);
  for(const i of [11,18,25,32]) s.board[i]='normal';
  s.skills=['heal','cross','patience','spring'];
  s.clears=2;s.dry=6;
  return s;
}
test('a double line gets one sustain link before multipliers, without extra stock or triggers',()=>{
  const s=cross();
  s.bag[0]='gold';
  const old=G.play({...s,rulesVersion:16},4), {state,black:b}=G.play(s,4);
  assert.equal(b.points,(200+150)*2);
  assert.equal(b.linkBonus,150);
  assert.equal(b.link,'heal');
  assert.deepEqual(state.triggers,old.state.triggers);
  assert.deepEqual(state.bag,old.state.bag);
  assert.equal(old.black.link,null);
  assert.equal(G.preview({...s,demo:true},4).link,null);
});
test('wind needs an actual borrowed move, and no skill can link when decay eats all returns',()=>{
  const s=cross();
  s.skills=['wind'];s.windCount=1;
  assert.equal(G.preview(s,4).link,null);
  s.borrow=[4];s.lastBlack=3;
  assert.equal(G.preview(s,4).link,'wind');
  assert.equal(G.preview({...s,windCount:0},4).link,null);
  s.stage=7;s.board=s.board.map(t=>t?'anchor':null);
  assert.equal(G.preview(s,4).link,null);
});
test('link puzzle: F2 sets up B6, a natural four-stone recovery and a 1,000 score',()=>{
  const s=M.trial('link'), before=G.play(s,12,1).state;
  assert.equal(s.threat,40);
  assert(before.borrow.includes(36));
  const {state,black:b}=G.play(before,36);
  assert.deepEqual([b.link,b.returned,b.points,state.score,state.reward],['heal',3,1000,1000,false]);
  assert.deepEqual(G.preview(before,36),b);
  assert.equal(G.preview(before,36,1).points,500);
  const a=M.explain(b,before,state);
  assert.deepEqual([a.base,a.multiplier,a.total],[250,4,1000]);
  assert.match(a.subtitle,/联动/);
});
