'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('./engine.js');
const R=require('./replay.js');
const Link=require('./highlight-link.js');

function position(clears,starter='plain',version=30){
  const s=G.adventure(3,starter,version);
  Object.assign(s,{clears,lines:clears,turn:60,stage:clears===9?2:3,
    bag:Array(12).fill('normal'),spirit:{...s.spirit,slot:6}});
  s.bans.fill(null);
  s.terrain.fill(null);
  s.board.fill('normal',0,4);
  return s;
}

test('milestone gifts retain the hand, queued gold and spirit, and stop at four',()=>{
  for(const starter of ['plain','anchor','lock','gold'])for(const n of [9,14]){
    const s=position(n,starter);
    const old=G.play({...s,rulesVersion:29},4).state;
    const next=G.play(s,4).state;
    const gift=n===9||starter!=='anchor';
    assert.equal(!!next.event.anchor,gift);
    assert.equal(next.event.stage,4);
    assert.equal(next.spirit.slot,old.spirit.slot+Number(gift));
    const bag=old.bag.slice();
    if(gift)bag.splice(n===9?4:3,0,'anchor');
    assert.deepEqual(next.bag,bag);
    assert.equal(next.rng,old.rng);
  }
});

test('alternating protected ends exhausts one lane while a real crossing stays legal',()=>{
  let s=position(12);
  s.board.fill(null);
  s.board.fill('anchor',1,5);
  s.bans[0]=s.bans[5]='white';
  for(const i of [0,5,0]){
    s=G.play(s,i).state;
    assert(G.validLineRun(s));
  }
  assert(G.lineStatus(s).closed);
  assert(G.exhausted(s,0));
  assert(G.exhausted(s,5));
  s.bans[5]=null;
  assert(G.legal(s,5));
  s.bans[5]='white';
  for(const j of [12,19,26,33])s.board[j]='normal';
  assert.equal(G.preview(s,5).lines.length,2);
});

test('only the latest trace gets an eternal precise hit after reaching the summit',()=>{
  const s=position(10);
  s.board[2]='anchor';
  s.trace={left:3,lines:[[2,9,16,23,30]],points:800};
  const b=G.preview(s,4);
  assert(b.traceHit.anchor && b.traceHit.precise);
  assert.equal(b.traceBonus,500);
  for(const patch of [{rulesVersion:29},{clears:9}])assert.equal(G.preview({...s,...patch},4).traceBonus,300);
  s.board[2]='normal';
  assert.equal(G.preview(s,4).traceBonus,300);
});

test('four-anchor game replays three alternating bursts and verifies its final score',()=>{
  const input={"seed":510756,"starter":"anchor","board":"journey","rulesVersion":30,"score":10726,"moves":"1x1c1f0x0r100u0o6u1k6s1o1l6x232o3b3v6u1f2r1l2l1c197x392o201u27ib201u2639126w1l031r1u1k1r183i30103o3o101n3c3v2r1f1c290x3nib2r25430u103c333u110v0y2s11312g3m19"};
  assert.equal(R.verify(input,30).score,10726);
  assert.throws(()=>R.verify({...input,score:10727},30));
  let s=G.adventure(input.seed,input.starter,30);
  const history=[s];
  for(const action of input.moves.match(/../g)){
    const code=parseInt(action,36);
    s=R.step(s,code);
    if(R.isReward(code))history.pop();
    history.push(s);
  }
  assert.equal(R.encode(JSON.parse(JSON.stringify(history)),30),input.moves);
  for(const [turn,points] of [[57,1210],[59,1785],[61,1620]]){
    const {move}=Link.decode(Link.encode(history,turn));
    assert.equal(move.black.points,points);
    assert(move.black.traceHit.anchor);
  }
});
