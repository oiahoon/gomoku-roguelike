'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('./engine.js'),P=require('./payout.js');
const M=require('./moments.js'),B=require('./bloom.js');

// Use the engine to settle a position with a legend, with and without
// simultaneous path rewards. The presentation must not recalculate them.
function scene(stacked=true) {
  const before=G.adventure(123);
  before.bans.fill(null);
  before.terrain.fill(null);
  before.board.fill('normal',0,4);
  before.bag[0]='gold';
  before.spirit=null;
  before.path={legend:{id:'gold',hits:0}};
  if(stacked) Object.assign(before.path,{mark:{i:2,level:1},risk:{id:'sun',left:1,status:'active'}});
  const {black,state}=G.play(before,4);
  const award=M.explain(black,before,state);
  const plan=P.plan(black,before);
  return {award,plan,black,before,state};
}

test('path bonuses stay outside multipliers and light the actual intersections',()=>{
  const {award,plan,black,before,state}=scene();
  assert.deepEqual([award.base,award.multiplier,award.bonus,award.total],[100,2,black.extra,200+black.extra]);
  assert.equal(award.title,'山海同鸣');
  assert.deepEqual(plan.steps.slice(-3).map(s=>[s.kind,s.tag,s.label,s.i]),[
    ['bonus','inscribe','化龙',2],['bonus','risk','逐日',4],['bonus','legend','叠金',4]
  ]);
  assert.equal(plan.steps.at(-1).total,state.score-before.score);
  assert.equal(plan.total,black.points);
  assert.equal(state.bag.length,before.bag.length-1+plan.returned+state.event.reclaimed);
  for(const {label,value} of black.boons) assert(award.subtitle.includes(label+' +'+value));
  assert.equal(B.timeline(plan,award).motif,'harmony');
});

test('legend and combination effects share the score clock, including reduced motion',()=>{
  for(const stacked of [false,true]) {
    const {award,plan}=scene(stacked);
    const clock=B.timeline(plan,award);
    if(!stacked) {
      assert.equal(award.title,'传奇 · 叠金');
      assert.equal(clock.motif,'legend');
    }
    assert(clock.duration<=1900);
    assert.equal(clock.cues.find(e=>e.kind==='final').tone,'peak');
    assert.deepEqual(clock.items.filter(e=>e.kind==='bonus').map(e=>e.at),
      clock.cues.filter(e=>e.kind==='bonus').map(e=>e.at));
    assert(B.timeline(plan,award,{quick:true}).duration<clock.duration);
    const reduced=B.timeline(plan,award,{reduce:true,slow:true});
    assert(reduced.still && reduced.duration<=600);
    assert.deepEqual(reduced.items,[]);
    assert.equal(reduced.motif,clock.motif);
    assert.equal(reduced.cues.length,1);
  }
});

test('untrusted saved text, repeated awards and malformed coordinates never reach the display',()=>{
  const {black}=scene();
  const a=black.boons[0];
  const invalid=[null,{},...[
    {label:'<img>'},{label:'叠金'},{id:'constructor'},{id:['inscribe']},
    {i:81},{i:-1},{value:1.1},{value:0},{value:'1'}
  ].map(change=>({...a,...change}))];
  assert.deepEqual(P.extras({boons:invalid}),[]);
  assert.deepEqual(P.extras({boons:[...invalid,a,a]}),[{tag:a.id,label:a.label,value:a.value,i:a.i}]);
  assert.equal(P.plan({...black,boons:[{...a,label:'<img>'}]}),null);
});

const UI=require('./paths-ui.js'),Link=require('./highlight-link.js');
test('both F6 choices in the harmony trial reproduce the shared stake, position and 3,680 points',()=>{
  const start=M.trial('harmony'), frozen=JSON.stringify(start);
  const playback=Link.decode(UI.example);
  assert.equal(start.turn,16);
  assert(start.demo && start.drill==='harmony');
  assert.match(UI.summary(start,[start]),/寻宝进行中/);
  assert.match(UI.details(start),/还剩 2 手/);
  assert.match(UI.tag(start,24),/awake/);
  for(const slot of [1,0]) {
    const before=G.play(start,40,slot).state;
    assert(before.borrow.includes(8));
    assert.equal(before.path.risk.left,1);
    const {black,state}=G.play(before,8,0);
    assert.equal(black.points,3680);
    assert.equal(black.points,playback.move.black.points);
    if(slot===1) assert.deepEqual(black,playback.move.black);
    assert.deepEqual(black.boons.map(b=>b.label),['化龙','寻宝']);
    const plan=P.plan(black,before);
    assert.deepEqual([plan.base,plan.multiplier,plan.bonus,plan.returned,plan.reclaimed],[300,8,1280,0,1]);
    assert.equal(before.bag.length-1+plan.returned+plan.reclaimed,state.bag.length);
    assert.equal(state.bag.length,7);
    assert.equal(UI.tag(state,24),'');
    const receipt={turn:state.turn,boons:black.boons};
    const history=[start,before,{...state,receipt}];
    assert.equal(UI.title(state,history),'山海同鸣');
    assert.match(UI.summary(state,history),/点睛化龙 · 寻宝达成 · 金脉已用/);
    assert.match(UI.riskCue(state),/取回 1 颗/);
    assert.equal(JSON.stringify(start),frozen);
  }
});
test('an unused offer is never counted as a completed path',()=>{
  const start=M.trial('harmony');
  assert.equal(UI.title({...start,path:{legend:{id:'ebb',hits:0}}},[start]),'');
  assert.equal(UI.title({...start,path:{legend:{id:'ebb',hits:2}}},[start]),'潮生绝境');
  assert.equal(UI.summary(G.adventure(676),[]),'');
  const before=G.play(start,40,1).state;
  const miss=G.play(before,before.board.findIndex((_,i)=>G.legal(before,i)&& !G.preview(before,i,0)?.points),0);
  assert.equal(miss.state.path.risk.status,'lost');
  assert.match(UI.riskCue(miss.state),/押子已失/);
});
