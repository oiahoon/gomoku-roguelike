'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('./engine.js'), C=require('./schools.js');

// Isolate a clear after the first three school awards. Only open a white
// reply when testing a block, a counter or the effect of a white clear.
function row(id,clears=10,hits=3) {
  const s=G.adventure(11,'plain',26);
  s.bag=Array(12).fill('normal');
  s.terrain.fill(null);
  s.bans.fill('white');
  s.board.fill('normal',0,4);
  Object.assign(s,{spirit:null,threat:null,clears,lines:clears,turn:5*clears,relays:2});
  while(G.target(s)<=clears) s.stage++;
  if(id) {
    const d=C.info(s,id);
    s.school={id,hits,bonus:hits*d.bonus,mode:'auto',at:17,risk:false,uses:0};
    s.skills=d.skills.slice();
  }
  return s;
}
function play(s,i=4) {
  const copy=structuredClone(s), p=G.preview(s,i);
  const {black:b,state:t,white:w}=G.play(s,i);
  assert.deepEqual(b,p);
  assert.deepEqual(s,copy);
  assert.equal(t.score,s.score+b.points);
  assert.equal(t.bag.length,s.bag.length-1+b.returned+t.event.land+t.event.stage+t.event.revive-(w?.cost||0));
  assert(C.valid(t));
  return {b,t,w};
}

test('Gold stacks two distinct gold stones and low-stock Greed once per stage',()=>{
  const s=row('gold');
  s.bag=['gold','normal','normal'];
  s.board[0]='gold';
  const {b,t}=play(s);
  assert.equal(b.goldFactor,3);
  assert.equal(b.greedFactor,4);
  assert.equal(b.points,100*3*4*2+180);
  assert.equal(b.returned,2);
  assert.equal(t.bag.filter(k=>k==='gold').length,1);
  assert.equal(t.greedStage,s.stage);
  assert(!G.greedReady(t));
  const held=play({...s,holdGreed:true});
  assert.equal(held.b.greedFactor,1);
  assert.equal(held.b.returned,3);
  assert(G.greedReady(held.t));
  const previous=play({...s,rulesVersion:25});
  assert.equal(previous.b.greedFactor,3);
  assert.equal(previous.b.points,100*2*3*2+180);
  assert.equal(previous.t.relayLeft,undefined);
  const cross=row('gold');
  for(const j of [11,18,25,32]) cross.board[j]='normal';
  cross.bag[0]='gold';
  const p=play(cross).b;
  assert.equal(p.lines.length,2);
  assert.equal(p.goldFactor,undefined);
  assert.equal(p.points,200*2*3);
});

test('a mastered duet keeps its relay through dry turns, then pays once even on a second duet',()=>{
  const s=row('gold');
  s.bag=Array(3).fill('normal');
  const {t}=play(s);
  assert.equal(t.relayLeft,4);
  t.bag=Array(8).fill('normal');
  let next=t;
  for(const j of [14,16,29,35,44]) next=play(next,j).t;
  assert(next.relayLeft>0);
  next.board.fill('normal',0,4);
  const cash=play(next);
  assert.equal(cash.b.relayBonus,250);
  assert(cash.b.duets.includes('wager'));
  assert.equal(cash.t.relays,3);
  assert.equal(cash.t.relayLeft,0);
  assert.equal(cash.t.trace.points,cash.b.points-250);
});

test('Wood preserves a temporary stone exactly once and converts a real return after Forge',()=>{
  const s=row('wood');
  s.skills.push('forge');
  s.board[0]='temp';
  s.echoes=[1];
  const {b,t}=play(s);
  assert.equal(b.wood,0);
  assert.equal(t.board[0],'temp');
  assert.deepEqual(t.spentWood,[0]);
  assert.equal(b.refundType,'temp');
  assert.equal(t.bag[3],'gold');
  assert.equal(t.bag.at(-1),'temp');
  t.board.fill('normal',1,3);
  const again=play(t,3);
  assert.equal(again.b.wood,undefined);
  assert.equal(again.t.board[0],'normal');
  assert.deepEqual(again.t.spentWood,[]);
  const scarce=play({...s,clears:15,stage:4});
  assert.equal(scarce.b.returned,1);
  assert.equal(scarce.b.refundType,undefined);
  assert.equal(scarce.t.bag[3],'gold');
  assert(!scarce.t.bag.includes('temp'));
});

test('a single conversion survives early reserve mixing, even with two eligible duets',()=>{
  const s=row('wood',4);
  s.skills.push('forge','cross','seal');
  s.board[0]='lock';
  s.echoes=[1];
  s.streak=1;
  const {b,t}=play(s);
  assert.deepEqual(b.duets,['evergreen','reversal']);
  assert.equal(b.refundType,'temp');
  assert.equal(t.bag[3],'gold');
  assert.equal(t.bag[11],'temp');
  assert.equal(t.bag.filter(k=>k!=='normal').length,2);
  s.echoes=[];
  const reversal=play(s);
  assert.equal(reversal.b.refundType,'lock');
  assert.equal(reversal.t.bag[11],'lock');
  const old=play({...s,rulesVersion:25});
  assert.equal(old.b.refundType,undefined);
  assert.equal(old.t.bag[11],'normal');
});

test('Guard carries a successful block to the next clear without duplicating a natural streak',()=>{
  const s=row('guard');
  s.threat=26;
  s.bans[26]=null;
  s.bag[0]='lock';
  const blocked=play(s,26);
  assert.equal(blocked.b.stops,true);
  assert.equal(blocked.t.pendingLock,true);
  const wait=play(blocked.t,31).t;
  assert.equal(wait.pendingLock,true);
  const {b,t}=play(wait);
  assert.equal(b.forcedStreak,true);
  assert.equal(b.streak,2);
  assert.equal(b.streakBonus,25);
  assert.equal(b.crossBonus,1);
  assert.equal(t.pendingLock,undefined);
  const natural=play({...wait,streak:3,dry:1});
  assert.equal(natural.b.streakBonus,75);
  assert.equal(natural.b.forcedStreak,undefined);
  assert.equal(natural.t.pendingLock,undefined);
});

test('Tide converts a white clear into a single borrowed link without granting a free multiplier',()=>{
  const s=row('tide',10,2);
  s.board.fill('white',7,11);
  s.threat=11;
  s.bans[11]=null;
  const reply=play(s,37);
  assert(reply.w.wind);
  assert.equal(reply.t.wave,true);
  const wait=play(reply.t,32).t;
  assert.deepEqual(wait.borrow,[]);
  const {b,t}=play(wait);
  assert.equal(b.wave,true);
  assert.equal(b.borrow,true);
  assert.equal(b.borrowFactor,1);
  assert.equal(b.link,'wind');
  assert.equal(b.schoolHit.value,360);
  assert(!b.effects.includes('moon'));
  assert.equal(t.wave,undefined);
  const direct=play({...wait,borrow:[4],lastBlack:3});
  assert.equal(direct.b.borrowFactor,3);
  assert.equal(direct.b.wave,undefined);
  assert(direct.b.effects.includes('moon'));
});

test('Star saves an empowered diagonal through dry turns and spends it on the crossing',()=>{
  const s=row('star');
  s.board.fill(null);
  for(const j of [0,8,16,24]) s.board[j]='normal';
  let {t}=play(s,32);
  assert.equal(t.trace.empowered,true);
  for(const j of [35,37,40,42,44]) t=play(t,j).t;
  assert(t.trace.left>0);
  t.board.fill('normal',17,21);
  const cross=play(t,16);
  assert.equal(cross.b.starfall,true);
  assert.equal(cross.b.traceBonus,2*Math.min(500,t.trace.points));
  assert.equal(cross.t.secondTrace,undefined);
  assert.equal(cross.t.trace.empowered,undefined);
});

test('a wider board remaps the previous trace and the spent temporary stone',()=>{
  for(const id of ['star','wood']) {
    const s=row(id,5);
    s.board.fill(null);
    s.board.fill('normal',8,12);
    s.trace={lines:[[0,7,14,21,28]],left:2,points:300,empowered:true};
    if(id==='wood') s.board[8]='temp';
    const {t}=play(s,12);
    assert.equal(t.w,8);
    assert.deepEqual(t.trace.lines,[[9,10,11,12,13]]);
    if(id==='star') {
      assert.deepEqual(t.secondTrace.lines,[[0,8,16,24,32]]);
      assert.equal(t.secondTrace.empowered,true);
    } else {
      assert.deepEqual(t.spentWood,[9]);
      assert.equal(t.board[9],'temp');
    }
  }
});

test('Heal and Spring offset late decay on a real spring turn and respect the deep endless cap',()=>{
  for(const n of [14,16,17,23,29]) {
    const s=row(null,n);
    s.skills=['heal','spring'];
    s.triggers.heal=1;
    const current=play(s), old=play({...s,rulesVersion:25});
    const extra=n>=15 && (n+1)%3===0;
    assert.equal(!!current.b.recovered,extra);
    assert.equal(current.b.returned,old.b.returned+Number(extra));
  }
  const s=row(null,29);
  s.skills=['heal','spring','patience','cross','greed','forge'];
  s.dry=6;
  s.terrain.fill('spring',0,5);
  const {b,t}=play(s);
  assert.equal(b.returned,b.removed.length-1);
  assert.equal(b.recovered,undefined);
  assert.equal(b.greedFactor,undefined);
  assert(G.greedReady(t));
});

test('the endless decision appears on the actual crossing only when there is a benefit',()=>{
  const s=row('tide',20);
  s.skills.push('land','heal','spring');
  const {t}=play(s);
  assert.equal(t.stage,5);
  assert.equal(t.reward,true);
  assert.deepEqual(G.offers(t),[]);
  assert.deepEqual(C.recastOptions(t),{swap:{out:'land',incoming:'revive'},refresh:true});
  assert.equal(G.play(t,5),null);
  const kept=G.upgrade(t,'keep');
  assert.equal(kept.reward,false);
  const later=row('tide',22);
  later.skills=s.skills;
  assert.equal(play(later).t.reward,false);
  const full=row('wood',20,0);
  full.skills.push('revive','wind','spring');
  assert.equal(play(full).t.reward,false);
  assert.equal(play({...s,rulesVersion:25}).t.reward,false);
});
