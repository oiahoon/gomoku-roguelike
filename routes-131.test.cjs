'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const G=require('./engine'), R=require('./replay'), L=require('./highlight-link'), P=require('./payout');
const {select,upgrade}=require('./scripts/adventure.cjs');
function row(extra={}) {
  const s=G.adventure(71);
  s.bans.fill('white');s.board.fill(null);s.board.fill('normal',0,4);
  s.bag.fill('normal');s.terrain.fill(null);
  return Object.assign(s,{skills:['greed'],clears:6,stage:2},extra);
}
test('Greed spends once per stage, including a refresh on the crossing move',()=>{
  const a=row(),p=G.play(a,4);
  assert.deepEqual([p.black.points,p.black.returned,p.state.greedStage],[300,2,2]);
  assert.equal(G.greedReady(p.state),false);
  assert.equal(G.preview({...a,greedStage:2},4).points,100);
  assert.equal(G.greedReady(G.play(row({clears:9}),4).state),true);
  const saved=G.play({...a,holdGreed:true},4);
  assert.equal(saved.black.returned,3);
  assert.equal(saved.black.points,100);
  assert(G.greedReady(saved.state));
  assert.equal(saved.state.holdGreed,undefined);
  assert.equal(G.preview({...a,rulesVersion:23},4).points,200);
  assert.equal(G.target({...a,rulesVersion:23,stage:5}),28);
  assert.equal(G.supply({...a,rulesVersion:23,stage:5}),6);
  a.board.fill('anchor',0,4);
  const dry=G.play(a,4);
  assert.equal(dry.black.returned,0);
  assert.equal(dry.black.points,100);
  assert(G.greedReady(dry.state));
});
test('relay lasts four placements, cannot itself be multiplied, rearmed or carried into trace',()=>{
  const skills=['storm','greed'],a=row({skills,rulesVersion:25,bag:['normal','normal','normal']});
  const start=G.play(a,4);
  assert.equal(start.state.relayLeft,4);
  let wait=start.state;
  for(let i=0;i<3;i++) {
    wait=G.play({...wait,bag:Array(8).fill('normal')},7+i).state;
    assert.equal(wait.relayLeft,3-i);
  }
  assert.equal(G.play(wait,12).state.relayLeft,0);
  const last={...a,relayLeft:1,relays:1};
  const {state,black}=G.play(last,4);
  assert.equal(black.points,600+180+250);
  assert.equal(state.trace.points,780);
  assert.equal(P.plan(black,last).steps.at(-1).label,'传势');
  assert.deepEqual([state.relayLeft,state.relays],[0,2]);
  assert(!G.play({...a,relays:2},4).state.relayLeft);
  assert.equal(G.play({...a,relayLeft:2},4).state.relayLeft,0);
  assert.equal(G.fuse({...a,relayLeft:3},'gold').relayLeft,3);
  assert.equal(G.play({...a,rulesVersion:23},4).state.relayLeft,undefined);
});
test('an actual declined Greed survives replay, sharing and a full final score check',()=>{
  const states=[G.adventure(24,'plain',24)];
  for(const [line,reward] of [['D3 E3 D4 D5 D2 D1','echo'],['D2 C1 F4 F2 F3 F6 F5','gold'],['G5 E2 F4','heal'],['D2 C2 B2','gold'],['D3 F3','greed'],['D7 D5 D6 D4']]){
    for(const point of line.split(' ')){
      let s=states.at(-1);
      if(s.turn===21)s.holdGreed=true;
      states.push(G.play(s,point.charCodeAt(0)-65+(+point[1]-1)*s.w).state);
    }
    if(reward)states.push(G.upgrade(states.pop(),reward));
  }
  assert.equal(states.at(-1).heldAt,25);
  const link=L.encode(states,25),replayed=L.decode(link);
  assert.equal(replayed.move.black.points,600);
  assert.equal(replayed.move.black.greedFactor,1);
  assert.equal(R.step(states[0],900+24*3),null);
  while(!states.at(-1).over){
    let b=states.at(-1);
    const {s,move}=select(b,true);
    if(s!==b)states.push(s);
    const t=G.play(s,move.i,move.slot).state;
    states.push(t.reward?upgrade(t,true):t);
  }
  const moves=R.encode(JSON.parse(JSON.stringify(states)),24);
  assert.equal(R.verify({board:'journey',seed:24,starter:'plain',moves},24).score,states.at(-1).score);
});
