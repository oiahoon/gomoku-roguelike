'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const G=require('./engine'), C=require('./schools'), O=require('./omens'), Pay=require('./payout');

// Play one scoring move on a quiet board. n denotes the incoming clear.
function row(n,id,version=32) {
  const s=G.adventure(22,'plain',version);
  Object.assign(s,{turn:n*5,clears:n-1,lines:n-1,spirit:null,dry:6,bag:Array(6).fill('normal')});
  while(G.target(s)<n) s.stage++;
  s.bans.fill('white');
  s.board.fill('normal',0,4);
  s.terrain.fill(null);
  if(id) {
    s.school={id,hits:0,bonus:0,mode:'auto',at:12,risk:false,uses:0};
    s.skills=C.info(s,id).skills.slice();
  }
  return s;
}
function place(s,i=4) {
  const before=structuredClone(s), preview=G.preview(s,i);
  const {black:b,state:t}=G.play(s,i);
  assert.deepEqual(s,before);
  assert.deepEqual(b,preview);
  assert.equal(Pay.plan(b,s).total,b.points);
  assert.equal(t.score-s.score,b.points);
  if(s.rulesVersion>=32) {
    const {stage,advance=0,reserve=0,revive,anchor}=t.event;
    assert.equal(b.gift||0,stage+advance+reserve);
    assert.equal(t.bag.length,s.bag.length-1+b.returned+(b.gift||0)+revive+Number(!!anchor));
  }
  return {b,t};
}

test('only an active skill of the formed school can assist its first clear',()=>{
  for(const [id,skills] of Object.entries({
    gold:['forge','storm'],wood:['echo','heal'],tide:['patience','wind'],
    guard:['cross','patience'],star:['slant','echo']
  })) {
    const s=row(9,id);
    s.skills=skills;
    const {b,t}=place(s);
    assert(b.schoolFirst);
    assert.deepEqual(b.schoolHit,{id,level:2,value:C.info(s).bonus});
    assert.equal(t.school.hits,1);
    assert.equal(t.relayLeft,4);
    assert.equal(t.trace.points,b.points-b.schoolHit.value);
    assert(C.valid(t));
    for(const patch of [{rulesVersion:31},{tidePaid:true},{school:t.school},{skills:skills.slice(0,1)}])
      assert(!G.preview({...s,...patch},4).schoolHit);
  }
  const inactive=row(9,'gold');
  inactive.skills=['storm','greed','edgewise'];
  inactive.bag=Array(12).fill('normal');
  inactive.holdGreed=true;
  const b=G.preview(inactive,4);
  assert.deepEqual(b.effects,['edgewise']);
  assert(!b.schoolHit);
});

test('Tide introduction has priority over assistance, but a regular school hit still wins',()=>{
  const s=row(9,'tide');
  s.skills=['patience','wind']; s.tideReady=true;
  const {b,t}=place(s);
  assert.equal(b.tideBonus,180);
  assert(!b.schoolHit && !t.school.hits && t.tidePaid);
  const natural=place({...s,borrow:[4],lastBlack:3});
  assert.equal(natural.b.schoolHit.value,180);
  assert(!natural.b.schoolFirst && !natural.b.tideBonus);
  assert.equal(natural.t.school.hits,1);
});

test('mastery rescues a spent school once, upgrades pending relays and stacks with the endless refresh',()=>{
  for(const d of C.list) {
    const s=row(9,d.id);
    const last=s.skills.pop();
    Object.assign(s.school,{hits:3,bonus:3*d.bonus});
    assert.equal(C.hitLimit(s),3);
    const full=C.learn({...s,relayLeft:1},last,false);
    assert.equal(C.hitLimit(full),4);
    const {b,t}=place(full);
    assert.equal(b.relayBonus,400);
    assert(!t.relayLeft && !t.strongRelay);
    assert.equal(G.relayValue({...full,rulesVersion:31}),250);
    assert.equal(C.hitLimit({...full,rulesVersion:31}),3);
    const refresh=C.recast({...t,clears:21,stage:5,reward:true,event:{stage:4}},'refresh');
    assert.equal(C.hitLimit(refresh),5);
    assert(C.valid(refresh));
    assert(!C.valid({...refresh,school:{...refresh.school,hits:6}}));
  }
  const wood=row(9,'wood');
  wood.board[0]='anchor';
  Object.assign(wood.school,{hits:3,bonus:270});
  const {t}=place(wood);
  assert.equal(t.school.hits,4);
  assert(!G.preview({...wood,school:t.school},4).schoolHit);
});

test('all six refill previews include guaranteed stock exactly once, before any extra anchor',()=>{
  assert.equal(G.rulesVersion,32);
  for(const [n,base,next] of [[12,0,15],[15,4,18],[18,0,21],[28,1,31],[31,0,35],[35,2,42]]){
    const s=row(n,n<21?'gold':null);
    assert.deepEqual([G.nextGift(s),G.giftSize(s),G.refill(s)],[n,base,true]);
    const {b,t}=place(s);
    assert.equal(b.gift,12-(s.bag.length-1+b.returned));
    assert.equal(b.refill,b.gift-base);
    assert.equal(t.bag.length,12+Number(n===15));
    assert.equal(G.nextGift(t),next);
    assert.equal(t.stage,s.stage+Number(n===15 || n===35));
    if(n<21) assert.equal(t.event.reserve,b.refill);
    if(n===31 || n===28) assert.equal(t.event.advance,b.gift);
    if(n===35) assert.equal(t.event.stage,b.gift);
    const rich=place({...s,bag:Array(16).fill('normal')});
    assert(!rich.b.refill);
    assert.equal(rich.b.gift||0,base);
    const old=place({...s,rulesVersion:31});
    assert(!old.b.refill && !old.b.gift && !old.t.event.reserve);
    assert.equal(old.t.event.stage+(old.t.event.advance||0),base);
  }
  for(const n of [9,10,11,13,14,16,17,19,21,23,26,29,30,32,33,34,36,42,49])
    assert(!place(row(n,'gold')).b.refill);
  const incomplete=row(12,'gold');
  incomplete.skills.pop();
  const {b,t}=place(incomplete);
  assert(!b.refill && t.reward);
  assert.equal(G.nextGift(incomplete),15);
  assert(G.refill(C.learn(t,'greed',false)));
});

test('full removal or a live crossing earns stock, a retained line never farms it',()=>{
  for(const n of [12,15,18,28,31,35]) {
    const s=row(n,n<21?'gold':null);
    s.board[0]='anchor';
    assert(place(s).b.refill>0);
    s.board[1]='temp';
    const retained=place(s);
    assert.equal(retained.b.removed.length,3);
    assert(!G.canRefill(retained.b));
    assert.equal(retained.b.gift||0,G.giftSize(s));
    s.board.fill('anchor',0,4);
    for(const i of [11,18,25,32]) s.board[i]='temp';
    const multi=place(s);
    assert.equal(multi.b.lines.length,2);
    assert.equal(multi.b.removed.length,1);
    assert(G.canRefill(multi.b));
    assert(multi.b.refill>0);
    s.bag[0]='temp';
    const empty=place(s);
    assert.equal(empty.b.removed.length,0);
    assert(!G.canRefill(empty.b));
    assert(!empty.b.returned && !empty.b.refill);
  }
  const s=row(31);
  s.skills=['revive']; s.bag=['normal']; s.greedStage=7;
  const {t}=place(s);
  assert(!t.revived && !t.over);
  assert.equal(t.greedStage,7);
  assert.equal(t.bag.length,12);
  s.board.fill('anchor',0,4);
  assert(place(s).t.revived);
});

test('endless skies alternate independently of play RNG and only refresh empty marks on 31',()=>{
  const skies=[];
  for(const n of [21,23,26,31]){
    const s=row(n),old=place({...s,rulesVersion:31}).t;
    const {t}=place(s);
    assert(O.endless(t) && !old.omen);
    assert.equal(t.rng,old.rng);
    assert.equal(t.omen.left,999);
    skies.push(t.omen.kind);
    assert.equal(!!t.event.omenRefresh,n===31);
  }
  assert.deepEqual(new Set(skies),new Set(['meteor','twins']));
  assert.deepEqual(skies.slice(0,2),skies.slice(2));
  const s=row(31);
  s.omen={kind:'twins',left:945,marks:[4,12],charged:false};
  const {t}=place(s);
  assert.deepEqual(t.omen,{kind:'twins',left:944,marks:[12],charged:true});
  assert(!t.event.omenRefresh);
  s.omen={kind:'meteor',left:941,marks:[4],charged:false};
  assert(place(s).t.event.omenRefresh);
  assert(!place(row(28)).t.omen);
  const last=place({...row(35),omen:t.omen}).t;
  assert(!last.omen && !O.endless(last));
});
