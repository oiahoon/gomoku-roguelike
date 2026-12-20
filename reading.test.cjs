'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const G=require('./engine.js'),I=require('./insight.js'),Festival=require('./festival.js');

// The third digit, when present, is the one-based hand slot in the playtest.
function run(s,moves) {
  for(const m of moves.split(' ')) {
    if(m.startsWith('+')) s=G.upgrade(s,...m.slice(1).split(':'));
    else s=G.play(s,m.charCodeAt(0)-65+(m[1]-1)*s.w,Number(m[2]||1)-1).state;
    assert.ok(s,m);
  }
  return s;
}
const flight=()=>run(G.adventure(108,'plain',24),'D42 C52 C32 E53 F63 G7 +edgewise F52 D52 E52 G5 +gold C6 D6 E63 B6 F6 +root:risk C62 F6 C3 C42');
const daily=()=>run(Festival.open(G.adventure(20261219,'plain',24),'2026-12-19'),'A12 B22 D42 E52');

function follow(s,h) {
  const start=h.fuse ? G.fuse(s,'lock') : s;
  const first=G.play(start,h.i,h.slot);
  assert.equal(first.black.points,0);
  const reply=I.finish(first.state,h);
  assert.ok(reply);
  const second=G.play(first.state,reply.cell,reply.slot);
  assert.ok(second.black.points);
  if(h.risk) {
    assert.equal(second.state.path.risk.status,'won');
    assert.equal(second.state.event.reclaimed,1);
  }
  return {reply,second};
}

test('108, turn 19: C7 protects the last step of Flight at C5 despite 12 stones left',()=>{
  const s=flight(),before=structuredClone(s);
  assert.deepEqual([s.turn,s.bag.length,s.dry,s.path.risk.left],[19,12,4,2]);
  const h=I.escape(s);
  assert.deepEqual(h,{i:44,slot:0,type:'normal',kind:'safe',ends:[30],fuse:false,risk:'fly'});
  const {reply,second}=follow(s,h);
  assert.deepEqual(reply,{cell:30,slot:0});
  assert.deepEqual([second.black.points,second.state.score,second.state.bag.length],[540,1810,13]);
  assert.deepEqual(s,before);
  for(const left of [1,3,4]) {
    const a={...s,path:{risk:{...s.path.risk,left}}};
    assert.deepEqual(I.escape(a),left===3?h:null);
  }
  for(const patch of [{id:'sun'},{id:'find'},{status:'lost'},{status:'won'}]) {
    const a={...s,path:{risk:{...s.path.risk,...patch}}};
    assert.equal(I.escape(a),null);
  }
  Object.defineProperty(s.bag,'3',{get(){throw Error('hidden draw read')}});
  assert.deepEqual(I.escape(s),h);
});

test('108, turn 44: two remaining stones after Spring allow a 590-point comeback even at dry=0',()=>{
  const s=run(flight(),'C7 C5 +gold F4 D6 G62 +moon F6 D6 F3 F7 F5 D5 E4 D4 F42 C42 E52 B4 C5 A5 C4 C3 C2 +spring H2 G6 F6');
  assert.deepEqual([s.turn,s.w,s.bag.length,s.dry,s.score,s.threat],[44,8,2,0,3970,9]);
  const h=I.escape(s);
  assert.deepEqual(h,{i:34,slot:0,type:'normal',kind:'borrow',ends:[33],fuse:false,points:590});
  assert.equal(I.forecast(s).borrow,true);
  const {reply,second}=follow(s,h);
  assert.deepEqual(reply,{cell:33,slot:0});
  assert.deepEqual([second.black.borrowFactor,second.state.score,second.state.bag.length],[3,4560,7]);
  assert.equal(I.escape({...s,bag:[...s.bag,'normal']}),null);
});

test('daily 2026-12-19: both white finishes are legal and giving way really earns a borrow',()=>{
  const s=daily(),before=structuredClone(s);
  assert.equal(s.threat,19); // F3 with A3 banned to black
  assert.deepEqual(I.forecast(s),{double:true,borrow:true});
  assert.equal(I.escape(s),null);
  assert.equal(run(s,'F33 C32').score,600);
  assert.equal(run(s,'F63 C32').score,1200);
  assert.deepEqual(s,before);
  Object.defineProperty(s.bag,'3',{get(){throw Error('hidden draw read')}});
  assert.deepEqual(I.forecast(s),{double:true,borrow:true});
  s.bans[14]='white';
  assert.deepEqual(I.forecast(s),{double:false,borrow:true});
  s.bans[14]=null;
  s.board[7]='lock';
  assert.equal(I.forecast(s).double,false);
  s.bans[16]='black';
  assert.equal(I.forecast(s).borrow,false);
  for(const patch of [{threat:null},{reward:true},{over:'empty'}])
    assert.deepEqual(I.forecast({...before,...patch}),{double:false,borrow:false});
});

function challenge(id) {
  const s=G.adventure(1);
  s.bans.fill(null);s.terrain.fill(null);
  s.board.fill('normal',0,3);s.bag.fill('normal');
  s.path={risk:{id,status:'active',left:2}};
  return s;
}

test('Sun: identify the surviving gold by its actual slot, including after a paid fusion',()=>{
  const s=challenge('sun');
  s.bag[3]='gold';
  assert.equal(I.escape(s),null); // hidden
  s.bag[2]='gold';
  const h=I.escape(s);
  assert.equal(h.fuse,true);
  assert.deepEqual(follow(s,h).reply,{cell:4,slot:0});
  s.bans[4]='white';
  const safe=I.escape(s);
  assert.equal(safe.fuse,false);
  assert.deepEqual(follow(s,safe).reply,{cell:4,slot:1});
  const next=G.play(s,safe.i,safe.slot).state;
  assert.equal(I.finish({...next,bag:['normal']},safe),null);
  next.board[4]='white';
  assert.equal(I.finish(next,safe),null);
});

test('Treasure: an expiring mark or a fork with only one qualifying unprotected end is unsafe',()=>{
  const s=challenge('find');
  s.omen={kind:'meteor',marks:[2],left:1};
  assert.equal(I.escape(s),null);
  s.omen.left=2;
  follow(s,I.escape(s));
  s.omen=null;s.fused=true;
  s.board[0]=null;s.board[3]='normal';
  s.terrain[0]='spring';
  assert.equal(I.escape(s),null);
  s.terrain[5]='gold';
  const h=I.escape(s);
  assert.equal(h.kind,'fork');
  follow(s,h);
});

test('An unrelated immediate five does not hide a wager win, and a direct win takes precedence',()=>{
  const s=challenge('find');
  s.bans[4]='white';
  s.board.fill('normal',42,46);
  s.terrain[1]='gold';
  follow(s,I.escape(s));
  s.terrain[45]='gold';
  assert.equal(I.escape(s),null);
});

test('Sun can rely on a forecasted borrow, without revealing an unannounced white move',()=>{
  const s=daily();
  s.bag.fill('normal');
  s.path={risk:{id:'sun',status:'active',left:2}};
  const h=I.escape(s);
  assert.equal(h.kind,'borrow');
  assert.equal(h.risk,'sun');
  assert.ok(follow(s,h).second.black.borrow);
  assert.equal(I.escape({...s,threat:null}),null);
});
