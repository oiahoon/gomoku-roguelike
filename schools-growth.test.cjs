'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('./engine.js'), C=require('./schools.js'), A=require('./arts.js'), P=require('./paths.js');

function ready(changes={}) {
  const s=G.adventure(13,'plain',26);
  s.terrain.fill(null);
  s.bans.fill('white');
  s.bag.fill('normal');
  return {...s,spirit:null,threat:null,turn:30,clears:7,lines:7,stage:2,reward:true,...changes};
}
function school(id,hits=0) {
  const d=C.list.find(t=>t.id===id);
  return {id,hits,bonus:d.bonus*hits,uses:0,mode:'auto',risk:false,at:17};
}
function endless(changes={}) {
  return ready({stage:5,event:{stage:4},clears:21,lines:21,turn:95,
    skills:['heal','root','land','wind','patience','spring'],school:school('wood',3),
    relays:2,greedStage:4,revived:true,triggers:{heal:2,revive:1},...changes});
}

test('the fourth pick moves to clear seven with the exact former pick and legend',()=>{
  const s=ready({skills:['heal','storm','spring']});
  const old={...s,rulesVersion:25,clears:8};
  assert.deepEqual(C.milestones,[1,3,5,8,12,18]);
  assert.deepEqual(C.milestonesFor(s),[1,3,5,7,12,18]);
  for(const change of [{rulesVersion:25},{demo:true},{intro:true}])
    assert.equal(C.milestonesFor({...s,...change}),C.milestones);
  for(let seed=1;seed<=100;seed++) {
    assert.deepEqual(G.offers({...s,seed}),G.offers({...old,seed}));
    assert.deepEqual(P.legend({...s,seed}),P.legend({...old,seed}));
  }
  assert(C.can(s,'gold'));
  assert(C.can(old,'gold'));
  for(const skipped of [{...s,clears:8},{...old,clears:7}]) {
    assert.deepEqual(G.offers(skipped),[]);
    assert.equal(P.legend(skipped),null);
    assert(!C.can(skipped,'gold'));
  }
  assert.equal(G.upgrade(s,'school','gold',false),null);
  assert.equal(G.upgrade(s,G.offers(s)[0],undefined,false),null);
  assert(G.upgrade(old,'school','gold',false));
});

test('mastery requires three active skills, arms a relay once and respects an existing relay',()=>{
  for(const {id,skills} of C.list) {
    const s=ready({skills:skills.slice(0,2),school:school(id,3),relays:2});
    assert.equal(C.master(s),null);
    const t=C.learn(s,skills[2],false);
    assert.equal(C.master(t),id);
    assert.equal(t.relayLeft,4);
    assert.equal(t.relays,2);
    assert.equal(t.school.hits,3);
    assert(C.valid(t));
    assert.equal(C.learn({...s,relayLeft:1},skills[2],false).relayLeft,1);
    const later=C.learn({...t,relayLeft:0,reward:true},'spring',false);
    assert.equal(later.relayLeft,0);
    assert.deepEqual(later.bag,t.bag);
    for(const change of [{rulesVersion:25},{demo:true},{intro:true},{school:null}])
      assert.equal(C.master({...t,...change}),null);
  }
});

test('gold mastery grants two spaced gold stones behind the visible hand without moving its spirit',()=>{
  const s=ready({skills:['forge','storm','heal'],school:school('gold',3),
    spirit:{slot:4},bag:['gold','normal','lock','anchor','normal']});
  const copy=structuredClone(s);
  const t=G.upgrade(s,'school','gold');
  assert.deepEqual(s,copy);
  assert.equal(t.goldGift,true);
  assert.equal(t.spirit.slot,8);
  assert.deepEqual(t.bag,['gold','normal','lock','gold','normal','gold','normal','anchor','normal']);
  assert.equal(t.score,s.score);
  assert.equal(t.rng,s.rng);
  assert(C.valid(t));
  const short=G.upgrade({...s,bag:s.bag.slice(0,2),spirit:{slot:1}},'school','gold');
  assert.deepEqual(short.bag,['gold','normal','gold','normal','gold','normal']);
  assert.equal(short.spirit.slot,1);
  assert.deepEqual(G.upgrade({...s,goldGift:true},'school','gold').bag,s.bag);
  const old=G.upgrade({...s,rulesVersion:25,clears:8},'school','gold');
  assert.deepEqual(old.bag,s.bag);
  assert.equal(old.relayLeft,undefined);
  assert.equal(old.goldGift,undefined);
});

test('entering endless grants one deterministic skill exchange, refresh or skip',()=>{
  const s=endless(), copy=structuredClone(s);
  const options={swap:{out:'land',incoming:'echo'},refresh:true};
  assert.deepEqual(C.recastOptions(s),options);
  assert.deepEqual(C.recastOptions(JSON.parse(JSON.stringify(s))),options);
  for(const kind of ['swap','refresh','keep']) {
    const t=G.upgrade(s,kind);
    assert.equal(t.reward,false);
    assert.equal(t.recast,kind);
    assert.equal(t.rng,s.rng);
    assert.equal(t.skills.length,s.skills.length);
    assert.equal(t.revived,true);
    assert.deepEqual(t.triggers,s.triggers);
    assert.equal(t.relays,2);
    assert.equal(t.greedStage,4);
    assert.deepEqual(t.school,s.school);
    assert(C.valid(t));
    assert.equal(C.recast({...t,reward:true},kind),null);
  }
  assert.deepEqual(G.upgrade(s,'keep'),{...s,reward:false,recast:'keep'});
  assert.deepEqual(G.upgrade(s,'swap').skills,['heal','root','echo','wind','patience','spring']);
  assert.equal(G.upgrade(s,'swap').relayLeft,4);
  assert.equal(G.upgrade(s,'gold'),null);
  assert.equal(G.upgrade(s,'swap','echo'),null);
  assert.deepEqual(s,copy);
  for(const change of [{rulesVersion:25},{stage:4},{clears:22},{demo:true},{intro:true},
    {reward:false},{over:'empty'},{event:{stage:0}},{recast:'keep'}]) {
    const invalid={...s,...change};
    assert.deepEqual(C.recastOptions(invalid),{swap:null,refresh:false});
    assert.equal(C.recast(invalid,'keep'),null);
  }
});

test('a spent revival can be traded away but never recharged, and study prerequisites stay protected',()=>{
  const s=endless({skills:['heal','root','echo','wind','patience','revive']});
  assert.deepEqual(C.recastOptions(s).swap,{out:'revive',incoming:'spring'});
  const t=C.recast(s,'swap');
  assert.equal(t.revived,true);
  assert.equal(t.triggers.revive,1);
  assert.equal(C.recastOptions({...s,revived:false}).swap,null);
  const study=endless({skills:['heal','root','seal','wind','patience','spring'],
    school:{...school('wood',1),uses:1,mode:'study',studyId:'guard'}});
  const changed=C.recast(study,'swap');
  assert(changed.skills.includes('seal'));
  assert.equal(C.master(changed),'wood');
  assert(C.valid(changed));
  const gold=endless({skills:['forge','storm','land','echo','cross','spring'],school:school('gold')});
  const awakened=C.recast(gold,'swap');
  assert.equal(C.master(awakened),'gold');
  assert.equal(awakened.bag.length,gold.bag.length+4);
  assert.equal(awakened.relayLeft,4);
  assert.equal(C.recast(gold,'refresh'),null);
});

test('refresh permits exactly one fourth hit and never rewrites the first three',()=>{
  const s=endless();
  const b={i:0,type:'temp',points:100,lines:[[0,1,2,3,4]]};
  assert.equal(C.preview(s,b),null);
  const t=C.recast(s,'refresh');
  assert.equal(t.refreshed,true);
  assert.deepEqual(C.preview(t,b),{id:'wood',level:2,value:90});
  t.board.fill('normal',1,5);
  t.bag[0]='temp';
  const done=G.play(t,0).state;
  assert.equal(done.school.hits,4);
  assert.equal(done.school.bonus,360);
  assert.equal(C.preview(done,b),null);
  assert(C.valid(done));
  assert(!C.valid({...done,recast:'keep'}));
  assert(!C.valid({...done,refreshed:undefined}));
  assert(!C.valid({...done,school:school('wood',5)}));
  assert(!C.valid({...done,rulesVersion:25}));
});

test('with no active school a resource build favors Tide and a Forge build favors Gold',()=>{
  const s=endless({school:undefined,revived:false,skills:['heal','land','spring','wind','cross','revive']});
  const tide=C.recast(s,'swap');
  assert.equal(tide.school.id,'tide');
  assert(tide.skills.includes('patience'));
  assert(C.valid(tide));
  const gold=C.recast({...s,skills:['heal','land','spring','wind','forge','revive']},'swap');
  assert.equal(gold.school.id,'gold');
  assert(gold.skills.includes('storm'));
  assert(C.valid(gold));
});

function stars() {
  const s=ready({skills:['slant','edgewise','echo'],school:school('star'),reward:false,
    trace:{lines:[[1,8,15,22,29]],left:1,points:1200,empowered:true},
    secondTrace:{lines:[[2,9,16,23,30]],left:4,points:800}});
  s.board.fill('normal',16,20);
  return s;
}
test('each intersecting trace caps independently before starfall doubles it and neither is recycled',()=>{
  const s=stars(), copy=structuredClone(s);
  const b=G.preview(s,15);
  assert.equal(b.traceHit.i,15);
  assert.equal(b.traceHit.precise,true);
  assert.equal(b.secondHit.i,16);
  assert.equal(b.secondHit.precise,false);
  assert.equal(b.traceBonus,1300);
  assert.equal(b.starfall,true);
  const {black,state}=G.play(s,15);
  assert.deepEqual(s,copy);
  assert.deepEqual(black,b);
  assert.equal(state.secondTrace,undefined);
  assert.equal(state.trace.points,b.points-1300);
  assert.equal(state.trace.empowered,undefined);
  for(const change of [{rulesVersion:25},{demo:true,drill:'trace'}]) {
    const old=A.preview({...s,...change},b);
    assert.equal(old.traceBonus,500);
    assert.equal(old.starfall,undefined);
    assert.equal(old.secondHit,undefined);
  }
});

test('a lone secondary hit keeps its identity, pays once and leaves the primary trace available',()=>{
  const s=stars();
  s.trace.lines=[[0,7,14,21,28]];
  s.secondTrace.empowered=true;
  const {black:b,state}=G.play(s,15);
  assert.equal(b.traceHit,null);
  assert.equal(b.secondHit.i,16);
  assert.equal(b.traceBonus,600);
  assert.equal(b.starfall,true);
  assert.deepEqual(state.secondTrace,s.trace);
  assert.equal(state.trace.points,b.points-600);
  assert.equal(A.preview({...s,skills:['slant','edgewise']},b).traceBonus,0);
});
