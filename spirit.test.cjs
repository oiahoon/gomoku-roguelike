'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js'), Spirit = require('./spirit.js');
const Replay = require('./replay.js');
const {select,upgrade} = require('./scripts/adventure.cjs');

function game(bag=Array(12).fill('normal')) {
  const s=G.adventure(42);
  s.terrain.fill(null);
  s.bans.fill('white');
  s.bag=bag;
  s.spirit=Spirit.start(s);
  return s;
}
function put(s,i,slot=0) {
  const before=structuredClone(s);
  const b=G.preview(s,i,slot), move=G.play(s,i,slot);
  assert.deepEqual(s,before);
  assert.deepEqual(b,move.black);
  assert.deepEqual(move,G.play(JSON.parse(JSON.stringify(s)),i,slot));
  return move;
}

test('one seeded ordinary carries the spirit, without changing the draw or enabling legacy play',()=>{
  for (const starter of ['plain','anchor','gold','lock']) for (let seed=0;seed<32;seed++) {
    const s=G.adventure(seed,starter);
    assert.equal(s.spirit.slot,s.bag.indexOf('normal'));
    assert.deepEqual(s.spirit,{slot:s.spirit.slot,i:null,form:null,spent:false});
    assert.deepEqual(Spirit.start(s),s.spirit);
  }
  const s=game();
  s.board.fill('normal',0,4);
  for (const patch of [{rulesVersion:21},{demo:true},{intro:true},{adventure:false}]) {
    const old={...s,...patch};
    assert.equal(Spirit.start(old),null);
    assert.equal(G.preview(old,4).spiritHit??null,null);
    assert(G.same(old,0,1));
  }
  assert.deepEqual(Spirit.start({...s,demo:true,drill:'spirit'}),s.spirit);
});

test('an ordinary and the marked stone remain selectable separately, including a retained finisher',()=>{
  const s=game();
  s.board.fill('normal',0,4);
  s.skills=['echo'];
  assert(!G.same(s,0,1));
  assert(G.same(s,1,2));
  const plain=put(s,4,1), marked=put(s,4);
  assert.equal(plain.black.spiritHit,null);
  assert.equal(marked.black.spiritBonus,0);
  assert.deepEqual(marked.black.spiritHit,{i:4,form:'thunder',awake:true});
  assert.equal(marked.black.points,plain.black.points);
  assert.deepEqual(marked.state.bag,plain.state.bag);
  assert.equal(marked.state.board[4],'normal');
  assert.deepEqual(marked.state.spirit,{slot:0,i:null,form:'thunder',spent:false});
  assert.equal(plain.state.spirit.form,null);
});

test('first participation on the board awakens once, then grants one fixed bonus even at a crossing',()=>{
  const s=game();
  s.board.fill('normal',0,3);
  const placed=put(s,3).state;
  assert.deepEqual(placed.spirit,{slot:null,i:3,form:null,spent:false});
  const first=put(placed,4);
  assert.deepEqual(first.black.spiritHit,{i:3,form:'thunder',awake:true});
  const ready=G.upgrade(first.state,G.offers(first.state)[0]);
  for (const i of [10,17,31,38,22,23,25,26]) ready.board[i]='normal';
  const payout=put(ready,24);
  assert.equal(payout.black.lines.length,2);
  assert.equal(payout.black.spiritBonus,200);
  assert.deepEqual(payout.black.spiritHit,{i:24,form:'thunder',awake:false});
  assert.deepEqual(payout.state.spirit,{slot:null,i:null,form:'thunder',spent:true});
  const spent=G.upgrade(payout.state,'gold');
  spent.board.fill('normal',0,4);
  assert.equal(put(spent,4).black.spiritBonus,0);
});

test('borrow takes precedence over gold, and no spirit reward is multiplied',()=>{
  for (const form of ['moon','flame','thunder']) {
    const s=game();
    s.board.fill('normal',0,4);
    if (form!=='thunder') s.board[0]='gold';
    if (form==='moon') {s.borrow=[4];s.lastBlack=3}
    const first=put(s,4);
    assert.equal(first.state.spirit.form,form);
    const ready=G.upgrade(first.state,G.offers(first.state)[0]);
    ready.board.fill('normal',7,11);
    const {bonus,enhanced}=Spirit.forms[form];
    assert.equal(put(ready,11).black.spiritBonus,bonus);
    ready.board[7]='gold';
    ready.lastBlack=8;
    ready.borrow=[11];
    ready.skills=['storm','greed','moon'];
    ready.bag=ready.bag.slice(0,6);
    const withMark=put(ready,11);
    const without=put({...ready,spirit:null},11);
    assert.equal(withMark.black.points-without.black.points,form==='thunder'?bonus:enhanced);
    assert.deepEqual(withMark.state.bag,without.state.bag);
  }
});

test('the mark follows fusion, in-place infusion, prepared stones and a forge insertion',()=>{
  const s=game(['gold','normal','normal','gold','normal','lock']);
  for (const type of ['gold','temp','lock']) {
    const crafted=G.fuse(s,type);
    assert.equal(crafted.spirit.slot,0);
    assert.equal(put(crafted,0).state.spirit.i,0);
    assert.equal(s.spirit.slot,1);
  }
  const others=G.fuse({...s,spirit:{...s.spirit,slot:4}},'temp');
  assert.equal(others.spirit.slot,3);
  const prep=game(['gold','lock','gold','gold','normal','normal']);
  prep.reward=true;prep.clears=2;
  const moved=G.upgrade(prep,'gold');
  assert.equal(moved.spirit.slot,3);
  assert.equal(moved.bag[3],'gold');
  assert.equal(prep.spirit.slot,4);
  prep.reward=false;
  prep.skills=['forge'];
  prep.board.fill('normal',0,4);
  const forged=put(prep,4).state;
  assert.equal(forged.spirit.slot,4);
  assert.equal(forged.bag[4],'normal');
  prep.skills=[];prep.clears=5;prep.stage=1;
  const infused=put(prep,4).state;
  assert.equal(infused.spirit.slot,3);
  assert.equal(infused.bag[3],'gold');
});

test('a white clear can remove a marked piece but preserves the mark on an existing survivor',()=>{
  const s=game(['gold','normal','lock']);
  s.bans.fill(null);
  s.board.fill('white',0,4);
  s.threat=4;
  const {white,state}=put(s,20);
  assert.equal(white.cost,1);
  assert.deepEqual(state.bag,['lock']);
  assert.equal(state.spirit.slot,0);
  assert.equal(state.spirit.form,null);
  assert.equal(put(state,24).state.spirit.i,24);
  const t=game(['normal','gold','temp']);
  t.bans.fill(null);t.threat=4;t.board.fill('white',0,4);
  t.spirit={...t.spirit,slot:2,form:'moon'};
  const paid=put(t,20).state;
  assert.deepEqual(paid.bag,['gold']);
  assert.equal(paid.spirit.slot,0);
  assert.equal(paid.spirit.form,'moon');
});

test('board marks retain the exact point on manual and automatic expansions',()=>{
  const s=put(game(),16).state;
  s.reward=true;s.clears=2;
  for (const [edge,i] of [['N',23],['S',16],['W',19],['E',18]]) {
    const next=G.upgrade(s,'edge',edge);
    assert.equal(next.board[i],'normal');
    assert.equal(next.spirit.i,i);
    assert.equal(s.spirit.i,16);
  }
  s.clears=5;s.stage=1;s.reward=false;
  s.board.fill('normal',0,4);
  const grown=put(s,4);
  assert.equal(grown.beforeExpand.spirit.i,16);
  assert.equal(grown.state.spirit.i,18);
});

test('the leaderboard replays an unmarked ordinary chosen over its marked twin',()=>{
  const s=G.adventure(41),first=put(s,24,1).state;
  assert.equal(s.bag[0],s.bag[1]);
  assert(!G.same(s,0,1));
  const history=[s,first];
  while (!history.at(-1).over) {
    const {s:before,move}=select(history.at(-1),false);
    const next=G.play(before,move.i,move.slot).state;
    history.push(next.reward?upgrade(next,false):next);
    assert(history.length<300);
  }
  const moves=Replay.encode(history);
  assert.equal(parseInt(moves.slice(0,2),36),24*3+1);
  const replay=Replay.verify({seed:s.seed,starter:s.starter,moves,score:history.at(-1).score});
  assert.deepEqual(replay,history.at(-1));
});
