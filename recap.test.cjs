'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('./engine.js');
const Turns=require('./turns.js');
const R=require('./recap.js');
const Replay=require('./replay.js');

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

// Rebuild just the two test runs from legal actions, including the reward
// replacing the latest state and fusions taking a separate undo slot.
function history(seed,starter,actions) {
  const states=[G.adventure(seed,starter,31)];
  for(const token of actions.match(/../g)) {
    const code=parseInt(token,36),s=states.at(-1);
    if(s.reward) states[states.length-1]=Replay.step(s,code);
    else {
      const move=Replay.placement(s,code);
      if(!move) states.push(Replay.step(s,code));
      else {
        const {state:next,black:b}=move;
        next.action=Turns.record(move,s.w);
        if(b.points) next.receipt={...b,w:s.w,slot:code%3,count:b.lines.length,turn:next.turn};
        else delete next.receipt;
        states.push(next);
      }
    }
    assert.ok(states.at(-1));
  }
  assert.ok(states.at(-1).over);
  return states;
}

test('two earned empowered relays outrank ordinary recovery and count only surviving receipts',()=>{
  const states=history(937110,'anchor',
    '2u291o6s130j6w2x1k0u10201x2t1l3e266x1f0x0r6s13106v2c161r3j6z2u3f1i3j46i53l2x490x3x2gi53x0x2f132u2a2f3x336s4f53562q2r0k2i2g443a4y413x3u6w3x1b20193u506s40446s2r2119031d13161f135e33430f3u');
  const hits=states.filter(s=>s.receipt?.turn===s.turn && s.receipt.relayBonus===400);
  assert.deepEqual(hits.map(s=>s.turn),[46,58]);
  assert.match(R.report(states).summary,/强化传势.*2 次 · 合计 \+800/);
  const prev=states.indexOf(hits[0]);
  const fused=states.slice();
  fused.splice(prev+1,0,{...hits[0],fused:true});
  assert.match(R.report(fused).summary,/2 次 · 合计 \+800/);
  for(const receipt of [undefined,{...hits[0].receipt,turn:45},{...hits[0].receipt,points:1},{...hits[0].receipt,relayBonus:250}]) {
    const incomplete=states.slice();
    incomplete[prev]={...hits[0],receipt};
    assert.doesNotMatch(R.html(incomplete),/强化传势/);
  }
});

test('the opening run separates the build from its best hand and the suggested drill',()=>{
  const states=history(2959026753,'plain','20241j2j110y0e2p6u2m2p2r2v6x231x281i312p0y0w071uhe0o0r6x1u2v6u201g2m091f262x341m040s4a4d3o');
  const {summary,guidance,lesson}=R.report(states,{primary:true});
  assert.match(summary,/青木绝学.*3 次 · 合计 \+270/);
  assert.doesNotMatch(summary,/解法|重练/);
  assert.equal(lesson.before.turn,38);
  assert.match(guidance,/两手内连五.*primary.*重练第 39 手.*查看解法/);
  const M=require('./moments.js'), best=M.best(M.list(states));
  assert.deepEqual([best.turn,best.points],[30,1565]);
});

test('the advance and cloud view are milestones only in current endless runs',()=>{
  for(const [clears,text] of [[26,'再连五 2 次，提前补 1 颗'],[27,'再连五 1 次，提前补 1 颗'],
      [28,'再连五 2 次，见云海'],[29,'再连五 1 次，见云海'],[30,''],[35,'']]) {
    const s={...G.adventure(1,'plain',31),stage:7,clears};
    assert.equal(R.nextStop(s),text);
    for(const other of [{rulesVersion:30},{intro:true},{demo:true},{stage:6}])
      assert.equal(R.nextStop({...s,...other}),'');
  }
});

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

test('same-board pursuit starts at the completed score and never lowers the bar on retry',()=>{
  for(const s of [G.adventure(17),G.create(23,'standard')]){
    const end={...s,over:'empty',score:2380};
    assert.equal(R.rematch(s),undefined);
    assert.equal(R.rematch({...end,over:null}),undefined);
    assert.equal(R.rematch({...end,score:0}),undefined);
    assert.equal(R.rematch(end),2380);
    const run={...s,chase:R.rematch(end)};
    assert.equal(R.chase(run).label,'追 2,380');
    assert.equal(R.chase({...run,score:2300}).label,'差 80');
    assert.equal(R.chase({...run,score:2380}).label,'已追平');
    assert.equal(R.chase({...run,score:2385}).label,'已超越');
    assert.equal(R.rematch({...end,chase:4500}),4500);
    assert.equal(R.rematch({...end,chase:1900}),2380);
    const first=G.play(run,24);
    assert.equal(first.state.chase,2380);
    assert.deepEqual(first.black,G.play(s,24).black);
    assert.deepEqual(first.white,G.play(s,24).white);
  }
});
test('invitations, legacy opponents, practice and invalid data cannot start a personal race',()=>{
  const end={...G.adventure(17),over:'empty',score:2880};
  for(const patch of [{goal:3000},{intro:true},{demo:true},{rulesVersion:30},{aiVersion:2},{score:Infinity},{score:-1}]){
    assert.equal(R.rematch({...end,...patch}),undefined);
  }
  assert.equal(R.chase({chase:'3000',score:0}),undefined);
  assert.equal(R.chase({goal:5,chase:100,score:0}),undefined);
});
