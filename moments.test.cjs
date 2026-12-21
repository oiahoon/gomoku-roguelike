'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');
const Turns = require('./turns.js');
const M = require('./moments.js');

test('fixed drills keep their original rules and visible choices when the adventure deal changes', () => {
  const expected = {
    school:[24,'gold','gold','normal'], harmony:[24,'gold','normal','normal'],
    epic:[24,'normal','gold','normal'], spirit:[24,'normal','normal','normal'],
    trace:[20,'gold','normal','normal'], last:[19,'normal','normal'],
    link:[17,'gold','normal','normal'], tide:[19,'normal','normal','normal'],
    skills:[24,'gold','normal','normal'], peak:[19,'gold','normal','normal'],
    chain:[19,'lock','lock','normal']
  };
  for (const [id,hand] of Object.entries(expected)) {
    const s = M.trial(id);
    assert.deepEqual([s.rulesVersion,...s.bag.slice(0,3)],hand,id);
  }
});

// Persist the same two pieces of metadata the browser writes after a move.
function checkpoint(s, i, slot=0) {
  const move = G.play(s,i,slot);
  const {black:b,state:next} = move;
  next.action = Turns.record(move,s.w);
  if (b.points) next.receipt = {turn:next.turn,i,w:s.w,count:b.lines.length,
    flat:b.flat,points:b.points,gold:b.gold,borrowFactor:b.borrowFactor,returned:b.returned};
  else delete next.receipt;
  return next;
}

// E3 finishes A3–D3. Disable white play to isolate the score and geometry.
function four(clears=0) {
  const s = G.adventure(13);
  s.turn = 20;
  s.clears = s.lines = clears;
  s.stage = clears>=3 ? 1 : 0;
  s.level = s.stage ? 'standard' : 'casual';
  s.bans.fill('white');
  s.terrain.fill(null);
  s.bag.fill('normal');
  s.board.fill('normal',14,18);
  return s;
}

test('the peak trial earns 1,200 on E3 after the G5 setup, without a reward prompt', () => {
  const start = M.trial('peak');
  assert.deepEqual([start.demo,start.seed,start.turn,start.threat],[true,15,4,11]);
  const setup = checkpoint(start,34);
  assert.equal(setup.board[34],'gold');
  assert.ok(setup.borrow.includes(18));
  const end = checkpoint(setup,18);
  assert.deepEqual([end.turn,end.score,end.reward],[6,1200,false]);
  const [item] = M.list([start,setup,end]);
  assert.deepEqual([item.turn,item.i,item.score.tone,item.score.base,item.score.multiplier,
    item.score.bonus,item.score.total],[6,18,'peak',300,4,0,1200]);
  assert.deepEqual(item.lines,[[2,10,18,26,34]]);
  assert.equal(item.board[18],'normal');
  assert.equal(item.board[34],'gold');
  assert.equal(end.board[18],null);
  assert.deepEqual(M.trial('peak'),start);
  assert.equal(M.trial('constructor'),null);
});

test('the chain trial interrupts F2 then A7 and undo restores the surviving branch', () => {
  const start = M.trial('chain');
  assert.deepEqual([start.demo,start.seed,start.turn,start.threat],[true,12,4,12]);
  const first = checkpoint(start,12);
  assert.equal(first.threat,42);
  const second = checkpoint(first,42);
  const history = [start,first,second];
  assert.equal(M.chain(history),2);
  assert.equal(second.replyAt,null);
  assert.deepEqual(M.list(history),[]);
  history.pop();
  assert.equal(M.chain(history),1);
  history.push(checkpoint(first,42,1)); // Ordinary stone redirects white.
  assert.equal(history.at(-1).reply,'redirected');
  assert.equal(M.chain(history),0);
  assert.equal(M.chain([]),0);
});

test('a fusion keeps the current interruption count and never adds a second highlight', () => {
  const first = checkpoint({...M.trial('chain'),demo:false},12);
  const fused = G.fuse(first,'lock');
  assert.equal(M.chain([first,fused]),1);
  assert.equal(M.chain([first,fused,checkpoint(fused,42)]),2);
  const before = four();
  const scored = checkpoint(before,18);
  const chosen = G.upgrade(scored,G.offers(scored)[0]);
  const crafted = G.fuse(chosen,'gold');
  assert.equal(crafted.turn,chosen.turn);
  assert.deepEqual(M.list([before,chosen,crafted]).map(m=>m.turn),[21]);
});

test('review uses the original board before a clear and automatic or manual expansion', () => {
  for (const edge of ['E','N','W']) {
    const before = four(edge==='E' ? 5 : 1);
    before.terrain[18]='gold';
    before.board[16]='temp';
    const scored = checkpoint(before,18);
    const after = edge==='E' ? scored : G.upgrade(scored,'edge',edge);
    assert.equal(after.event.edge,edge);
    assert.equal(after.board.length,56);
    const history = JSON.parse(JSON.stringify([before,after]));
    const [m] = M.list(history);
    assert.deepEqual([m.w,m.h,m.i,m.points],[7,7,18,200]);
    assert.deepEqual(m.lines,[[14,15,16,17,18]]);
    assert.equal(m.terrain[18],'gold');
    assert.deepEqual(m.board.slice(14,19),['normal','normal','temp','normal','normal']);
    assert.notEqual(m.board,history[0].board);
    assert.deepEqual(history,[before,after]);
  }
});

for (const [version,greed,bonus,total] of [[19,2,100,4900],[25,3,280,7480],[26,4,280,9880]])
test('streak and duet points apply once after triple borrow, v'+version, () => {
  const before = four(4);
  before.rulesVersion = version;
  before.skills = ['moon','storm','greed'];
  before.bag = ['gold'];
  before.streak = 4;
  before.dry = 1;
  before.terrain[14]='gold';
  before.borrow = [18];
  before.lastBlack = 17;
  const {black,state} = G.play(before,18);
  const info = M.explain(black,before,state);
  assert.equal(black.streakBonus,100);
  if (version>=20) {
    assert.deepEqual(black.duets,['wager']);
    assert.equal(black.duetBonus,180);
  }
  assert.deepEqual([info.base,info.multiplier,info.bonus,info.total],[200,12*greed,bonus,total]);
  assert.deepEqual(info.sources,['翻倍 ×2','借位 ×3','破釜 ×2','贪狼 ×'+greed]);
  assert.equal(info.rescued,true);
  assert.equal(info.tone,'peak');
});

test('a double-gold review keeps the actual multiplier and rejects conflicting receipts',()=>{
  const before=four(7);
  before.school={id:'gold',hits:0};
  before.skills=['greed','storm','forge'];
  before.bag=['gold','normal','normal','normal'];
  before.board[14]='gold';
  const after=checkpoint(before,18);
  after.receipt.goldFactor=3;
  const [review]=M.list([before,after]);
  assert.equal(review.black.goldFactor,3);
  assert(review.score.sources.includes('金乌双金 ×3'));
  after.receipt.goldFactor=2;
  assert.deepEqual(M.list([before,after]),[]);
});

test('an armed tide counter away from a white opening shows no borrowed multiplier',()=>{
  const before=four(7);
  before.school={id:'tide',hits:3};
  before.skills=['moon','patience','wind'];
  before.wave=true;
  const {black,state}=G.play(before,18);
  const review=M.explain(black,before,state);
  assert(black.wave);
  assert.equal(review.title,'逐浪反击');
  assert.equal(review.multiplier,1);
  assert.doesNotMatch(review.subtitle,/借位/);
});

test('a star highlight combines both traces into one bonus and distinguishes the relay',()=>{
  const before=four(7);
  before.school={id:'star',hits:3};
  before.skills=['echo','slant','edgewise'];
  before.relayLeft=1;
  before.trace={left:3,points:100,lines:[[0,7,14,21,28]]};
  before.secondTrace={left:2,points:100,lines:[[2,10,18,26,34]],empowered:true};
  const {black,state}=G.play(before,18);
  assert.equal(black.traceBonus,250);
  assert.equal(black.relayBonus,250);
  const review=M.explain(black,before,state);
  assert.equal(review.title,'星落双回锋');
  assert.match(review.subtitle,/传势 \+250 · 星落双回锋 \+250/);
});

test('only a playable continuation qualifies as a last-stone rescue', () => {
  for (const keep of [false,true]) {
    const before = four();
    before.bag = [keep?'anchor':'normal'];
    if (keep) before.board.fill('anchor',14,18);
    const {black,state} = G.play(before,18);
    assert.equal(state.over,keep?'empty':null);
    const info = M.explain(black,before,state);
    assert.equal(info.rescued,!keep);
    assert.equal(info.tone,keep?null:'rescue');
  }
  assert.equal(M.explain(G.preview(four(),0)),null);
});

test('a legacy receipt needs a unique match and best selects the highest-scoring move', () => {
  const s = four();
  const a = checkpoint(s,18);
  delete a.action;
  const [first] = M.list([s,a]);
  assert.equal(first.black.type,'normal'); // Three identical slots are one choice.
  const ambiguous = {...s,bag:['normal','lock','normal']};
  assert.deepEqual(M.list([ambiguous,a]),[]);
  assert.deepEqual(M.list([s,{...a,receipt:{...a.receipt,flat:100}}]),[]);
  assert.deepEqual(M.list([s,{...a,receipt:null}]),[]);
  const d = checkpoint(G.demo(),17);
  const [second] = M.list([d,checkpoint(d,24,d.bag.indexOf('gold'))]);
  assert.equal(second.score.tone,'cross');
  assert.equal(second.points,800);
  assert.equal(M.best([second,first]),second);
  assert.equal(M.best([first,second]),second);
  assert.equal(M.best([]),null);
});

test('skill trial activates three skills on the actual crossing and keeps the two rewards distinct', () => {
  const start=M.trial('skills');
  assert.equal(start.turn,M.drills.skills.start);
  const first=checkpoint(start,17);
  assert.equal(first.board[17],'gold');
  assert.ok(first.borrow.includes(24));
  const end=checkpoint(first,24);
  assert.deepEqual([end.reward,end.turn,end.score-start.score,end.board[24]],[false,16,1800,'normal']);
  const {black,score}=M.best(M.list([start,first,end]));
  assert.deepEqual(black.effects,['echo','moon','cross']);
  assert.deepEqual([score.base,score.multiplier,black.returned],[300,6,7]);
  const alt=checkpoint(start,17,1), last=checkpoint(alt,24);
  assert.ok(last.score<end.score);
  assert.deepEqual(start,M.trial('skills'));
});
