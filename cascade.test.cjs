'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const G=require('./engine'), C=require('./schools'), P=require('./payout');

function line(id,clears=10,version=31) {
  const s=G.adventure(22,'plain',version);
  Object.assign(s,{clears,lines:clears,spirit:null,threat:null,turn:clears*4,bag:Array(10).fill('normal')});
  s.board.fill('normal',0,4);
  s.bans.fill('white');
  s.terrain.fill(null);
  while(G.target(s)<=clears)s.stage++;
  if(id){
    s.skills=C.info(s,id).skills.slice();
    s.school={id,hits:0,bonus:0,mode:'auto',at:14,risk:false,uses:0};
  }
  return s;
}

test('only a completed Star or Guard can turn a trace into a single enhanced relay',()=>{
  for(const id of ['guard','star','wood','gold','tide'])for(const version of [30,31]){
    const s=line(id,10,version);
    s.trace={lines:[[4,11,18,25,32]],left:3,points:350};
    const {black:b,state:t}=G.play(s,4);
    assert.equal(b.traceBonus,350);
    const enabled=version===31 && ['star','guard'].includes(id);
    assert.equal(!!t.strongRelay,enabled);
    if(!enabled)continue;
    assert.equal(t.relayLeft,4);
    for(const amount of [250,400]){
      const next={...s,relayLeft:4,strongRelay:amount===400};
      const {black,state}=G.play(next,4);
      assert.deepEqual(black,G.preview(next,4));
      assert.equal(black.relayBonus,amount);
      assert.equal(black.points,b.points+amount);
      assert.equal(P.plan(black,next).total,black.points);
      assert.equal(state.trace.points,t.trace.points);
      assert(!state.strongRelay && !state.relayLeft);
    }
    s.skills.pop();
    assert(!G.play(s,4).state.strongRelay);
  }
});

test('initial Tide counter is not multiplied, carried forward or charged against school hits',()=>{
  const s=line('tide');
  s.skills=['wind','patience'];s.tideReady=true;s.bag[0]='gold';
  const {state,black}=G.play(s,4);
  assert.equal(black.points,380);
  assert.equal(P.plan(black,s).total,380);
  assert.equal(state.school.hits,0);
  assert.equal(state.trace.points,200);
  assert(state.tidePaid && !state.tideReady && !state.relayLeft);
  for(const patch of [{rulesVersion:30},{tidePaid:true},{tideReady:false}])
    assert.equal(G.preview({...s,...patch},4).points,200);
  const earned=G.play({...s,borrow:[4],lastBlack:3},4);
  assert(!earned.black.tideBonus);
  assert.equal(earned.state.school.hits,1);
});

test('advance saves the final stone before revival, without advancing the stage',()=>{
  const s=line(null,27);
  s.skills=['revive'];s.bag=['normal'];s.board.fill('anchor',0,4);
  assert.deepEqual([G.target(s),G.nextGift(s),G.giftSize(s)],[35,28,1]);
  const {state:t}=G.play(s,4);
  assert.equal(t.event.advance,1);
  assert(!t.revived && !t.over && !t.event.stage && !t.reward);
  assert.equal(t.bag.length,1);
  assert.equal(t.stage,s.stage);
  assert.deepEqual([G.nextGift(t),G.giftSize(t)],[35,2]);
  assert.equal(G.play(line(null,34),4).state.event.stage,2);
  assert.equal(G.play(line(null,34,30),4).state.event.stage,3);
  assert(G.play({...s,rulesVersion:30},4).state.revived);
});
