'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const G=require('./engine.js'), C=require('./campaign.js'), J=require('./journey.js');
const end=(state=G.adventure(123),extra={})=>({...state,turn:27,clears:3,score:450,
  peak:200,bestStreak:2,over:'empty',...extra});
function store() {
  const port=new Map();
  let writes=0;
  const open=()=>J.create(key=>JSON.parse(port.get(key)??'null'), (key,value)=>{
    writes++;port.set(key,JSON.stringify(value));return true;
  });
  return {port,open,writes:()=>writes};
}

test('new careers leave existing high scores intact and do not invent a record opening',()=>{
  const db=store();
  db.port.set('record','625');
  const first=db.open();
  const {html,challenge}=first.panel('casual',625);
  assert.match(html,/旧版休闲最高分可能包含教学成绩/);
  assert.match(html,/625/);
  assert.equal(challenge,null);
  assert.equal(db.writes(),0);
  assert.equal(first.best('casual'),null);
  assert.match(first.finish(end(G.create(3,'casual'))),/首次入册/);
  assert.equal(db.port.get('record'),'625');
});

test('incomplete runs, drills, and tutorials cannot raise a career record',()=>{
  const db=store(), book=db.open();
  for (const extra of [{demo:true},{drill:'tide'},{lockTrial:true},{intro:true},{over:null},{turn:0}])
    assert.equal(book.finish(end(undefined,extra)),'');
  assert.equal(db.writes(),0);
  assert.equal(book.best('adventure'),null);
  assert.equal(book.finish(end(G.create(12,'standard'),{score:0,clears:0,peak:0})), '标准 · 首次入册');
  assert.equal(book.panel('standard',0).challenge,null);
});

test('undoing a finish and replaying it, or reloading a result, cannot multiply records',()=>{
  const db=store(), a=db.open(), b=db.open();
  const original=end();
  assert.match(a.finish(original),/山海行 · 首次入册/);
  assert.equal(a.finish(original),'');
  assert.equal(b.finish(original),'');
  assert.equal(db.open().finish(original),'');
  assert.equal(db.writes(),1);
  assert.equal(a.finish(end(G.adventure(44),{score:430,peak:350})),'单手得分新高 · 200 → 350');
  assert.equal(b.finish(end(G.adventure(87),{over:'stuck',score:480})),'终局得分新高 · 450 → 480');
  assert.equal(a.finish(end(undefined,{clears:4})),'连五次数新高 · 3 → 4');
  assert.equal(a.finish(end(undefined,{clears:4,bestStreak:3})),'最长连击新高 · 2 → 3');
  assert.deepEqual(db.open().best('adventure'),{score:480,peak:350,turn:27,clears:4,streak:3,query:C.query(G.adventure(87))});
});

test('each mode keeps its own opening even when difficulty changes or days roll over',()=>{
  const db=store(), a=db.open();
  const d1=C.daily('2024-04-30'),d2=C.daily('2024-05-01');
  const modes=[G.adventure(0,'gold'),d1,...G.levels.map((level,i)=>G.create(200+i,level))];
  for (const state of modes) a.finish(end(state,{goal:777}));
  a.finish(end(d2,{score:700}));
  assert.equal(db.port.size,5);
  for (const state of [modes[0],d2,...modes.slice(2)]) {
    const id=J.mode(state), {challenge}=db.open().panel(id,720);
    assert.deepEqual(challenge,{...C.fromQuery(new URLSearchParams(C.query(state))),goal:id==='daily'?700:450});
    assert.equal(challenge.goal,db.open().best(id).score);
  }
  assert.match(a.panel('daily',0).html,/2024-05-01/);
  assert.match(a.finish(end(G.create(34),{turn:29})),/最多手数新高/);
  assert.match(a.panel('standard',450).html,/最多手数/);
  assert.doesNotMatch(a.panel('standard',450).html,/最长连击/);
});

test('career records persist only primitive numbers and canonical public openings',()=>{
  const db=store(), a=db.open();
  a.finish(end(undefined,{token:'sensitive',name:'x',action:{i:25},goal:1234567}));
  const keys=Object.keys(JSON.parse(db.port.get('career.adventure')));
  assert.deepEqual(keys.sort(),['clears','peak','query','score','streak','turn']);
  const clean=JSON.parse(db.port.get('career.adventure'));
  for (const query of ['?seed=12&level=expert',C.query(end())+'&goal=100','<img>',{},null,[]]) {
    const corrupt=J.create(()=>({...clean,query}),()=>true);
    assert.equal(corrupt.best('adventure'),null);
    assert.equal(corrupt.panel('adventure',8).challenge,null);
  }
  const hostile=J.create(()=>({...clean,peak:'<script>',turn:'999'}),()=>true);
  assert.doesNotMatch(hostile.panel('adventure','<img>').html,/<script>|<img>/);
  assert.equal(hostile.best('__proto__'),null);
});

test('a disabled or full store falls back to session-only personal bests',()=>{
  const fail=()=>{throw Error('unavailable')};
  for (const save of [fail,()=>false]) {
    const a=J.create(fail,save);
    assert.match(a.finish(end()),/首次入册/);
    assert.equal(a.finish(end()),'');
    const r=a.panel('adventure',0);
    assert.match(r.html,/仅在本页保留/);
    assert.equal(r.challenge.goal,450);
  }
});

test('finishing a real run stores no extra replay bytes and opens the same seed and bag for a rematch',()=>{
  const {choose}=require('./scripts/balance.cjs'),Replay=require('./replay.js');
  const db=store();
  let s=G.adventure(72,'anchor');
  const history=[s];
  while (!s.over) {
    assert.ok(s.turn<Replay.maxTurns);
    const {i,slot}=choose(G,s);
    const next=G.play(s,i,slot).state;
    if(next.score>s.score) next.receipt={turn:next.turn,i,w:s.w};
    s=next.reward?G.upgrade(next,G.offers(next)[0]??'gold'):next;
    history.push(s);
  }
  const moves=Replay.encode(history);
  s.landmark=db.open().finish(s);
  const reloaded=JSON.parse(JSON.stringify(history));
  assert.equal(Replay.encode(reloaded),moves);
  assert.equal(db.open().finish(reloaded.at(-1)),'');
  const {challenge}=db.open().panel('adventure',s.score);
  assert.deepEqual(challenge,{adventure:true,seed:72,starter:'anchor',goal:s.score});
  assert.equal(Replay.verify({...challenge,moves}).score,s.score);
});
