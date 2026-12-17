'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('./engine.js');
const Turns=require('./turns.js');
const R=require('./recap.js');

function play(s,i,slot=0) {
  const move=G.play(s,i,slot);
  const {state:next,black:b}=move;
  next.action=Turns.record(move,s.w);
  if(b.points) next.receipt={...b,turn:next.turn,count:b.lines.length};
  else delete next.receipt;
  return next;
}

function four() {
  const s=G.create(5);
  s.bag=['normal'];
  s.bans.fill('white');
  s.board.fill('normal',0,4);
  return s;
}

test('a missed last-stone rescue names the playable alternative and leaves the branch intact',()=>{
  const before=four();
  const end=play(before,7);
  assert.equal(end.over,'empty');
  const states=[before,end], original=JSON.stringify(states);
  assert.match(R.html(states),/悔棋后用普通棋下 E1，可得 100 分，还能继续下/);
  assert.equal(JSON.stringify(states),original);
  assert.equal(R.html([before]),'');
  assert.equal(R.html([before,play(before,4)]),'');
});

test('an alternative that still ends the run never promises a rescue',()=>{
  const before=four();
  before.board.fill('anchor',0,4);
  before.bag=['anchor'];
  assert.equal(G.play(before,4).state.over,'empty');
  const result=R.html([before,play(before,7)]);
  assert.match(result,/尚未连五/);
  assert.doesNotMatch(result,/悔棋/);
});

test('a missed borrow reports only a legal stone and the original hand and coordinates',()=>{
  const s={...G.demo(),demo:false,bag:['normal','gold','normal','normal']};
  // Remove a second possible finish on row six to isolate the earlier choice.
  for(const i of [36,37,39]) s.board[i]=null;
  const setup=play(s,17);
  const miss=play(setup,0,1);
  const end=play(miss,2);
  assert.equal(end.over,'empty');
  assert.match(R.html([s,setup,miss,end]),/第 16 手若用翻倍棋下 D4，可借位得 800 分/);
  assert.equal(play(setup,24).score-setup.score,800);
  const denied={...setup,bans:setup.bans.slice()};
  denied.bans[24]='black';
  assert.doesNotMatch(R.html([s,denied,miss,end]),/借位得 800/);
});

test('the same turn after expansion and fusion counts once and undo drops it',()=>{
  const start={...G.demo(),demo:false,bag:['normal','gold','normal','normal']};
  const setup=play(start,17);
  const after=G.upgrade(play(setup,24),'edge','W');
  const fused=G.fuse(after,'gold');
  assert.equal(fused.w,8);
  assert.equal(after.turn,fused.turn);
  const states=[start,setup,after,fused];
  while(!states.at(-1).over) {
    const s=states.at(-1);
    const i=s.board.findIndex((_,j)=>G.preview(s,j)?.points===0);
    assert.notEqual(i,-1);
    states.push(play(s,i));
  }
  assert.match(R.html(states),/一手多线.*1 手共得 800 分/);
  const alt=play(setup,0,1);
  assert.doesNotMatch(R.html([start,setup,alt,play(alt,2)]),/一手多线/);
});

test('a legacy branch without receipts still displays verified first gain',()=>{
  const s=four(), clear=play(s,4);
  delete clear.receipt;
  const chosen=G.upgrade(clear,G.offers(clear)[0]);
  const history=[s,chosen];
  for(const i of [14,15,16]) history.push(play(history.at(-1),i));
  assert.match(R.html(history),/第 1 手首次得分/);
  assert.equal(R.html([]),'');
  assert.equal(R.html([{...s,over:'empty'}]),'');
  assert.equal(R.html([s,{...play(s,7),demo:true}]),'');
});

test('a specific anti-block suggestion requires a usable lock plus the next move',()=>{
  function line(bag) {
    const s=G.create(15);
    s.bans.fill(null);
    s.board.fill('normal',0,3);
    s.bag=bag;
    const states=[s];
    for(const i of [3,7,8].slice(0,bag.length)) states.push(play(states.at(-1),i));
    assert.equal(states[1].defense,'block');
    return R.html(states);
  }
  assert.match(line(['normal','normal','normal']),/先炼出封锁棋下 D1，白棋就堵不住 E1/);
  assert.match(line(['normal','lock','normal']),/换用封锁棋下 D1，白棋就堵不住 E1/);
  assert.doesNotMatch(line(['normal','gold','anchor']),/封锁棋/);
  assert.doesNotMatch(line(['normal','normal']),/封锁棋/); // Would have no next turn.
});
