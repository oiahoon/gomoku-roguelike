'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('./engine.js'),P=require('./paths.js'),C=require('./schools.js');

// Isolate one scoring turn. Open a separate white forecast for stop tests.
function prompt(clears=1,seed=2) {
  const s=G.adventure(seed,'plain',25);
  s.terrain.fill(null);
  s.bans.fill('white');
  s.bag.fill('normal');
  return {...s,spirit:null,turn:clears+12,stage:1,clears,lines:clears,reward:true};
}
function active(id,level=2) {
  const s=prompt(5);
  s.skills=C.info(s,id).skills.slice(0,level-1);
  return G.upgrade(s,'school',id);
}
function row(s,type='normal') {
  s.board.fill('normal',0,4);
  s.bag[0]=type;
  return s;
}
// Compare two otherwise identical games. No other effects, resources,
// trace value, random choices or old path counters may change.
function move(s,value,i=4) {
  const copy=structuredClone(s), before=C.info(s);
  const preview=G.preview(s,i);
  const {black:b,state:t}=G.play(s,i);
  const noSchool={...s};
  delete noSchool.school;
  const control=G.play(noSchool,i);
  assert.deepEqual(s,copy);
  assert.deepEqual(b,preview);
  assert.deepEqual(b.schoolHit,value?{id:before.id,level:before.level,value}:undefined);
  assert.equal(b.points,control.black.points+value);
  assert.equal(b.extra??0,(control.black.extra??0)+value);
  assert.deepEqual(b.boons,control.black.boons);
  assert.equal(t.school.hits,s.school.hits+Number(value>0));
  assert.equal(t.school.bonus,s.school.bonus+value);
  assert.equal(t.score,s.score+b.points);
  assert.equal(t.peak,Math.max(s.peak,b.points));
  if (value && G.routes(s) && !b.relayBonus && (s.relays||0)<2) {
    assert.equal(t.relayLeft,4);
    control.state.relayLeft=4;
  }
  assert.deepEqual({...t,school:undefined,score:0,peak:0},{...control.state,school:undefined,score:0,peak:0});
  assert(C.valid(JSON.parse(JSON.stringify(t))));
  return t;
}

test('directed study occupies one legal journey or daily skill pick, even when offered normally',()=>{
  assert.equal(G.rulesVersion,29);
  assert.deepEqual(C.list.map(t=>t.id),['gold','wood','tide','guard','star']);
  const s=prompt();
  assert(C.valid(s));
  assert.equal(C.info(s),null);
  assert.equal(C.info(s,'fake'),null);
  assert(G.offers(s).includes('root'));
  const plain=G.upgrade(s,'root'), directed=G.upgrade(s,'school','wood');
  assert(!('school' in plain));
  assert.deepEqual(directed.school,{id:'wood',uses:1,hits:0,bonus:0,at:s.turn,risk:false,mode:'study',studyId:'wood'});
  assert.deepEqual(directed,{...plain,school:directed.school});
  assert(!C.can(directed,'wood'));
  for(const clears of [1,3,5,8,12,18]) {
    const offer={...prompt(clears),daily:'2026-12-19'};
    for(const {id,skills} of C.list) {
      assert(C.can(offer,id));
      const next=G.upgrade(offer,'school',id);
      assert.deepEqual(next.skills,[skills[0]]);
      assert.equal(C.info(next).next,skills[1]);
      assert.equal(next.reward,false);
      assert.equal(next.rng,offer.rng);
      assert.equal(G.upgrade(next,'school',id),null);
    }
  }
  for(const change of [{demo:true},{intro:true},{adventure:false},{rulesVersion:22},
    {clears:2},{clears:4},{clears:6},{over:'empty'},{reward:false},{skills:[...G.resources]}]) {
    const invalid={...s,...change};
    assert(!C.can(invalid,'star'));
    assert.equal(G.upgrade(invalid,'school','star'),null);
  }
  for(const id of ['fake','__proto__',null,undefined,1]) {
    assert.equal(G.upgrade({...directed,clears:3,reward:true},'school',id),null);
  }
  const legend=prompt(5,7);
  assert(P.legend(legend));
  assert.equal(G.upgrade(G.upgrade(legend,'school','wood'),'legend'),null);
  assert.equal(G.upgrade(G.upgrade(legend,'legend'),'school','wood'),null);
});

test('normal draws can form and complete a school, directed study skips owned skills',()=>{
  const first=G.upgrade(prompt(1,14),'school','wood');
  const next=G.upgrade({...first,reward:true,clears:3,turn:16},'echo');
  const last=G.upgrade({...next,reward:true,clears:5,turn:20},'heal');
  assert.deepEqual([first,next,last].map(s=>C.info(s).level),[1,2,3]);
  assert.equal(C.info(last).next,null);
  assert(!C.can({...last,clears:8,reward:true},'wood'));
  assert.deepEqual(next.school,{id:'wood',uses:1,hits:0,bonus:0,at:16,risk:false,mode:'auto'});
  assert.deepEqual(last.school,next.school);
  const mixed=G.upgrade({...prompt(5),skills:['heal','root']},'school','wood');
  assert.deepEqual(mixed.skills,['heal','root','echo']);
  move(row(first,'anchor'),0);
  move(row(next,'anchor'),90);
  move(row(last,'temp'),180);
  // Echo alone keeps the new ordinary stone but does not qualify as Temp.
  move(row(last),0);
});

test('a directed third clear can pledge one ordinary stone through the normal risk path',()=>{
  const start=G.upgrade(prompt(),'school','tide');
  const s={...start,turn:19,clears:3,reward:true,bag:['lock','normal'],spirit:{slot:1,form:null,i:null}};
  const copy=structuredClone(s);
  const next=G.upgrade(s,'schoolRisk','tide');
  assert.deepEqual(next.school,{id:'tide',uses:2,hits:0,bonus:0,at:19,risk:true,mode:'study',studyId:'tide'});
  assert.deepEqual(next,{...P.upgrade(s,'risk','patience'),school:next.school});
  assert.deepEqual(s,copy);
  assert(C.valid(next));
  for(const change of [{clears:1},{clears:5},{bag:['normal']},{bag:['gold','lock']},{path:next.path}]) {
    assert.equal(G.upgrade({...s,...change},'schoolRisk','tide'),null);
    assert(C.can({...s,...change},'tide'));
  }
});

test('Gold requires a multiplier stone plus a streak or vein, and never multiplies its own payout',()=>{
  const s=row(active('gold'),'gold');
  move(s,0);
  move({...s,streak:1},100);
  s.terrain[1]='gold';
  move(s,100);
  move(row(s),0);
  const large=row(active('gold',3),'gold');
  large.bag.length=7;
  large.borrow=[4]; large.lastBlack=3; large.streak=2;
  large.path={risk:{id:'sun',status:'active',left:1},legend:{id:'gold',hits:0}};
  large.trace={lines:[[4,11,18,25,32]],left:1,points:200};
  assert.equal(G.preview(large,4).boons.length,2);
  move(large,200);
});

test('Tide pays once for a real borrowed finish, including one enabled by Moon',()=>{
  const s=row(active('tide'));
  move(s,0);
  move({...s,borrow:[4]},180);
  move({...row(active('tide',3)),borrow:[4],lastBlack:1},360);
});

test('the school drill scores its preset build but cannot offer study or resume as a real save',()=>{
  const original=row(active('gold'),'gold');
  assert(C.enabled(original));
  const s={...original,demo:true,drill:'school',streak:1};
  assert(!C.enabled(s));
  assert(!C.can({...s,reward:true},'gold'));
  assert(!C.valid(s));
  assert.equal(G.preview({...s,drill:'harmony'},4).schoolHit,undefined);
  const {black,state}=G.play(s,4);
  assert.equal(black.schoolHit.value,100);
  assert.equal(state.trace.points,black.points-black.traceBonus-100);
  assert.equal(state.school.hits,1);
});

test('Guard checks the actual immediately preceding interruption, even across fusion',()=>{
  move(row(active('guard',3),'lock'),280);
  const s=row(active('guard'),'lock');
  s.threat=46; s.bans[46]=null;
  const stopped=move(s,0,46);
  assert.equal(stopped.reply,'interrupted');
  move(stopped,140);
  move(G.fuse(stopped,'gold'),140);
  move(move(stopped,0,14),0);
  move({...stopped,reply:'redirected'},0);
  move({...stopped,reply:'blocked'},0);
});

test('Star pays once for an edge diagonal or a crossing, including on expanded boards',()=>{
  const s=active('star');
  for(const j of [8,16,24,32]) s.board[j]='normal';
  move(s,0,40);
  move(s,120,0);
  const crossing=row(active('star',3));
  move(crossing,0);
  for(const j of [11,18,25,32]) crossing.board[j]='normal';
  move(crossing,240);
  const wide=G.upgrade({...active('star'),reward:true,clears:4},'edge','E');
  for(const j of [14,21,28,35]) wide.board[j]='normal';
  move(wide,120,7);
});

test('switching leaves old skills in place, deactivates the old school and shares the three-hit cap',()=>{
  const a=row(active('wood'),'anchor');
  const first=move({...a,clears:3},90);
  const next=G.upgrade({...first,skills:first.skills.concat('edgewise'),reward:true,clears:8},'school','star');
  assert.deepEqual(next.skills,['root','echo','edgewise','slant']);
  assert.deepEqual(next.school,{id:'star',uses:2,hits:1,bonus:90,at:next.turn,risk:false,mode:'study',studyId:'star'});
  assert.equal(G.upgrade({...next,clears:12,reward:true},'school','tide'),null);
  move(row({...next,board:Array(49).fill(null)},'anchor'),0);
  function diagonal(start,value) {
    const s={...start,board:Array(start.board.length).fill(null)};
    for(const j of [8,16,24,32]) s.board[j]='normal';
    return move(s,value,0);
  }
  const end=diagonal(diagonal(diagonal(next,240),240),0);
  assert.equal(end.school.bonus,570);
  assert.equal(end.school.hits,3);
});

test('save validation rejects unknown schools, inconsistent study and out-of-range accounting',()=>{
  const s=active('wood');
  assert(C.valid(s));
  assert(!C.valid({...s,rulesVersion:22}));
  assert(!C.valid({...s,skills:['echo']}));
  for(const bad of [{uses:0},{uses:3},{hits:4},{hits:-1},{hits:1,bonus:370},{bonus:1},
    {at:s.turn+1},{at:-1},{risk:1},{risk:true},{id:'constructor'}]) {
    assert(!C.valid({...s,school:{...s.school,...bad}}));
  }
});

test('seed 3 forms Star from normal picks, while old choices keep their exact score path',()=>{
  const {select}=require('./scripts/adventure.cjs');
  for(const legacy of [false,true]) {
    let s=G.adventure(3,'plain',24);
    const picks=['edgewise','gold','slant','gold','echo'];
    while(s.turn<25) {
      const {s:before,move}=select(s,false);
      s=G.play(before,move.i,move.slot).state;
      if(!s.reward) continue;
      const id=picks.shift();
      s=G.upgrade(s,id,undefined,legacy?false:undefined);
      assert(s);
      if(legacy || s.clears<3) assert.equal(s.school,undefined);
      else {
        assert.deepEqual(s.school,{id:'star',uses:0,hits:0,bonus:0,at:15,risk:false,mode:'auto'});
        assert(C.valid(s));
      }
    }
    assert.deepEqual(s.skills,['edgewise','slant','echo']);
    if(!legacy) assert.equal(C.info(s).level,3);
  }
});

test('natural Wood and Guard without their first skills inspect real stones, not skill triggers',()=>{
  for(const [id,seed,owned,skill,stone,value] of [
    ['wood',11,'heal','echo','anchor',90],['wood',11,'heal','echo','temp',90],
    ['guard',8,'cross','patience','lock',140]
  ]) {
    const p={...prompt(3,seed),skills:[owned]};
    assert.deepEqual(C.choices(p,skill),[id]);
    const s=G.upgrade(p,skill,'risk',id);
    assert.deepEqual(s.school,{id,uses:0,hits:0,bonus:0,at:p.turn,risk:true,mode:'auto'});
    assert.equal(s.bag.length,p.bag.length-1);
    assert.equal(C.info(s).next,id==='wood'?'root':'seal');
    assert(C.valid(s));
    move(row(s),0);
    move(row(s,stone),value);
    row(s);
    s.board[0]=stone;
    move(s,value);
    const legacy=G.upgrade(p,skill,'risk',false);
    assert.deepEqual(legacy,P.upgrade(p,'risk',skill));
    assert.equal(G.upgrade(p,skill,'risk','star'),null);
  }
});

test('a shared skill can form two schools without spending a directed choice',()=>{
  for(const [skills,id,options] of [
    [['root','edgewise'],'echo',['wood','star']],
    [['moon','cross'],'patience',['tide','guard']]
  ]) {
    const p={...prompt(5,1),skills};
    assert.deepEqual(C.choices(p,id),options);
    for(const major of options) {
      const s=G.upgrade(p,id,undefined,major);
      assert.equal(s.school.id,major);
      assert.equal(s.school.uses,0);
      assert.equal(C.info(s).level,2);
      assert(C.valid(s));
      assert.deepEqual(C.choices(s,'forge'),[]);
    }
    assert.equal(G.upgrade(p,id,undefined,'gold'),null);
    assert.equal(G.upgrade(p,id,undefined,'__proto__'),null);
    assert.equal(G.upgrade(p,id).school.id,options[0]);
  }
});

test('other schools can be selected at formation and mastery, with their shared cap intact',()=>{
  const original={...prompt(5,1),skills:['root','edgewise']};
  const formed=G.upgrade(original,'echo',undefined,'wood');
  const p={...formed,reward:true,turn:26,clears:8,school:{...formed.school,hits:2,bonus:180}};
  assert.deepEqual(C.choices(p,'heal'),[]);
  assert.deepEqual(C.choices(p,'slant'),['wood','star']);
  assert.deepEqual(C.choices(p,'slant','star'),['star','wood']);
  for(const major of ['wood','star']) {
    const natural=G.upgrade(p,'slant',undefined,major);
    const study=G.upgrade(p,'school','star',major);
    for(const s of [natural,study]) {
      assert.equal(s.school.id,major);
      assert.equal(s.school.bonus,180);
      assert.equal(s.school.hits,2);
      assert.equal(C.info(s,'star').level,3);
      assert(C.valid(s));
    }
    assert.equal(study.school.studyId,'star');
    assert.equal(natural.school.uses,0);
    assert.equal(study.school.uses,1);
  }
  // A side study grants its skill but cannot turn off the active build.
  const side=G.upgrade(p,'school','gold');
  assert.equal(side.school.id,'wood');
  assert.equal(side.school.studyId,'gold');
  assert(C.valid(side));
  assert.equal(G.upgrade(p,'school','gold','gold'),null);
  assert.deepEqual(G.upgrade(p,'school','gold',false).school,
    {id:'gold',uses:1,hits:2,bonus:180,at:26,risk:false});

  const spent={...p,school:{...p.school,hits:3,bonus:270}};
  assert.deepEqual(C.choices(spent,'slant'),[]);
  assert.deepEqual(C.choices(spent,'slant','star'),['wood']);
  assert.equal(G.upgrade(spent,'slant').school.id,'wood');
  assert.equal(G.upgrade(spent,'school','star').school.id,'wood');
  assert.equal(G.upgrade(spent,'school','star','star'),null);
});

test('unclaimed sets in a v1.27 save are recognized at the next skill pick with no back pay',()=>{
  const p={...prompt(8,7),skills:['forge','storm','greed'],score:1750};
  assert.deepEqual(C.choices(p,'root'),['gold']);
  const s=G.upgrade(p,'root');
  assert.equal(s.score,1750);
  assert.deepEqual(s.school,{id:'gold',uses:0,hits:0,bonus:0,at:p.turn,risk:false,mode:'auto'});
  assert.equal(G.upgrade(p,'root',undefined,false).school,undefined);
  assert(C.valid(s));
  for(const patch of [{mode:'invalid'},{mode:undefined},{studyId:'gold'},{mode:'study',studyId:'gold'},
    {id:'wood'},{uses:-1}]) assert(!C.valid({...s,school:{...s.school,...patch}}));
  for(const patch of [{rulesVersion:22},{intro:true},{demo:true}]) {
    assert.deepEqual(C.choices({...p,...patch},'root'),[]);
    assert.equal(G.upgrade({...p,...patch},'root',undefined,'gold'),null);
  }
});
