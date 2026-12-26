'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('./engine.js');
const R=require('./recap.js');
const P=require('./practice.js');
const Turns=require('./turns.js');

function place(s,i,slot=0) {
  const move=G.play(s,i,slot);
  return {...move.state,action:Turns.record(move,s.w)};
}

function seed108() {
  const states=[G.adventure(108,'plain',24)];
  const path='D42 C52 C32 E53 F63 G7 +edgewise F52 D52 E52 G5 +gold C6 D6 E63 B6 F6 +root:risk '+
    'C62 F6 C3 C42 C7 C5 +gold F4 D6 G62 +moon F6 D6 F3 F7 F5 D5 E4 D4 F42 C42 E52 B4 C5 '+
    'A5 C4 C3 C2 +seal H2 G6 F6 A1';
  for(const step of path.split(' ')) {
    const s=states.at(-1);
    if(step[0]==='+') states.push(G.upgrade(s,...step.slice(1).split(':')));
    else states.push(place(s,step.charCodeAt(0)-65+s.w*(step[1]-1),(step[2]||1)-1));
  }
  return states;
}

test('山海行 108 · replay the missed lock without touching score, rewards or history',()=>{
  const states=seed108(),end=states.at(-1);
  assert.equal(end.score,3970);
  assert.equal(end.turn,45);
  assert.equal(end.over,'empty');
  const copy=structuredClone(states);
  const {html,lesson}=R.report(states);
  assert.match(html,/data-act="rehearse".*重练第 38 手/);
  assert.match(html,/<details><summary>查看解法.*封锁棋下 A5.*B5/);
  assert.equal(lesson.before.turn,37);
  assert.equal(lesson.before.w,8);
  const again=P.start(lesson);
  const blocked=P.play(again,32);
  assert.equal(blocked.state.board[33],'white');
  assert.equal(P.play(blocked,33),null);
  const first=P.fuse(P.start(lesson),'lock');
  assert.equal(first.left,2);
  assert.equal(P.fuse(first,'gold'),null);
  const second=P.play(first,32);
  assert.equal(second.left,1);
  assert.equal(second.state.lastWhite,18);
  assert.equal(G.blocked(second.state,33),true);
  const win=P.play(second,33);
  assert.ok(win.won && win.done && win.state.reward);
  assert.equal(win.black.points,205);
  assert.equal(P.play(win,0),null);
  assert.equal(P.fuse(win,'temp'),null);
  assert.deepEqual(P.start(lesson),again);
  assert.deepEqual(states,copy);
});

test('last stone must keep the player alive, with no drills for a generic tip or unfinished game',()=>{
  const s=G.create(5);
  s.bag=['normal'];
  s.bans.fill('white');
  s.board.fill('normal',0,4);
  const unfinished=R.report([s]);
  assert.deepEqual(unfinished,{lesson:null,html:'',summary:'',guidance:''});
  const {lesson}=R.report([s,place(s,7)]);
  const start=P.start(lesson);
  assert.equal(start.left,1);
  assert.equal(P.play(start,0),null);
  const missed=P.play(start,8);
  assert.ok(missed.done && !missed.won);
  assert.equal(P.play(start,4).won,true);
  s.board.fill('anchor',0,4);
  s.bag=['anchor'];
  const generic=R.report([s,place(s,7)]);
  assert.equal(generic.lesson,null);
  assert.doesNotMatch(generic.html,/rehearse/);
});

test('a one-move borrow requires the promised multiplier and points, using the original hand',()=>{
  const s={...G.demo(),demo:false,bag:['normal','gold','normal','normal']};
  for(const i of [36,37,39]) s.board[i]=null;
  const setup=place(s,17), miss=place(setup,0,1);
  const {lesson}=R.report([s,setup,miss,place(miss,2)]);
  assert.equal(lesson.kind,'borrow');
  const retry=P.start(lesson);
  assert.ok(P.play(retry,24,0).won);
  const lower=P.play(retry,24,1);
  assert.ok(lower.done && !lower.won);
  assert.equal(lower.black.points,400);
  assert.deepEqual(P.breakdown(lower),[]);
  assert.equal(P.play(retry,24,0).black.points,800);
});

test('rehearsal explains the actual winning line in payout order without changing the branch',()=>{
  const s=G.adventure(1);
  s.terrain.fill(null);
  s.bans.fill('white');
  s.board.fill('normal',0,4);
  s.spirit=null;
  s.lastBlack=3;
  const finish=changes=>P.play(P.start({before:{...s,bag:['normal'],...changes},kind:'save',steps:1}),4);
  const win=finish({skills:['heal','greed'],bag:['gold'],borrow:[4]});
  const copy=structuredClone(win);
  assert.equal(win.black.points,3000);
  assert.deepEqual(P.breakdown(win),['连五 100','生生不息联动 +150','翻倍棋 ×2','借位 ×2','贪狼 ×3']);
  assert.deepEqual(win,copy);
  assert.deepEqual(P.breakdown(finish({})),[]);
  const relay=finish({bag:['gold'],strongRelay:true,relayLeft:4});
  assert.equal(relay.black.points,600);
  assert.deepEqual(P.breakdown(relay),['底分 100','翻倍棋 ×2','强化传势 +400']);
  s.terrain[0]='gold';
  const chain=finish({skills:['edgewise'],strongRelay:true,relayLeft:4});
  assert.equal(chain.black.points,680);
  assert.deepEqual(P.breakdown(chain),['连五 100','强化传势 +400','其他 +180']);
});

test('in a two-ended escape, the solution names only the end still playable after white replies',()=>{
  const s=G.adventure(1);
  s.bans.fill(null);
  s.terrain.fill(null);
  s.bag=['normal','normal'];
  s.board.fill('normal',1,4);
  s.level='expert';
  const miss=place(s,42);
  const {lesson}=R.report([s,miss,place(miss,43)]);
  assert.equal(lesson.kind,'escape');
  const step=P.play(P.start(lesson),4);
  assert.equal(step.state.lastWhite,5);
  assert.equal(P.play(step,5),null);
  assert.match(lesson.solution,/下 E1.*A1/);
  assert.doesNotMatch(lesson.solution,/F1/);
  assert.equal(P.play(step,0).won,true);
});

test('a two-step five with no refund cannot be offered as a way to continue',()=>{
  const s=G.adventure(1);
  s.bans.fill(null);
  s.terrain.fill(null);
  s.bag=['anchor','anchor'];
  s.board.fill('anchor',1,4);
  s.level='expert';
  const miss=place(s,42);
  const line=place(place(s,4),0);
  assert.equal(line.score,100);
  assert.equal(line.over,'empty');
  const {lesson}=R.report([s,miss,place(miss,43)]);
  assert.equal(lesson,null);
});

test('登峰 · the three-stone rehearsal really crosses into 问月 and preserves the finished run',()=>{
  // Snapshot before move 75 of the reviewed 1.30.2 game. The original
  // branch exhausted all three stones without reaching the supply.
  const s={...G.adventure(2436254478),rulesVersion:23,level:'expert',stage:3,w:8,h:8,
    rng:533171168,turn:74,score:3497,clears:14,lines:14,bag:['normal','gold','normal'],
    lastBlack:11,lastWhite:12,skills:['spring','cross','land','revive','wind'],revived:true,streak:1,dry:2,
    board:Array(64).fill(null),terrain:Array(64).fill(null),bans:Array(64).fill(null),spirit:null};
  for(const i of [1,7,12,20,29,36,42,45,50,55]) s.board[i]='white';
  for(const i of [11,13,14,21,34,41]) s.board[i]='normal';
  s.board[32]=s.board[37]='anchor';
  s.bans[16]=s.bans[44]='black';s.bans[3]=s.bans[46]='white';
  s.terrain[6]=s.terrain[38]='gold';s.terrain[41]='spring';
  const a=place(s,25),b=place(a,33,1),c=place(b,57);
  assert.equal(c.over,'empty');
  const history=[s,a,b,c],original=structuredClone(history);
  const {lesson,html}=R.report(history,{showButton:false});
  assert.equal(lesson.kind,'crossing');
  assert.equal(lesson.before.turn,74);
  assert.match(lesson.solution,/普通棋下 A1.*翻倍棋下 C2.*普通棋下 E2/);
  assert.doesNotMatch(html,/data-act="rehearse"/);
  const setup=P.play(P.play(P.start(lesson),0),10);
  assert.equal(setup.left,1);
  assert.ok(setup.state.borrow.includes(12));
  const win=P.play(setup,12);
  assert.ok(win.done && win.won);
  assert.equal(win.state.stage,4);
  assert.equal(win.state.score,4497);
  assert.equal(win.state.bag.length,8);
  const miss=P.play(P.play(P.play(P.start(lesson),25),33,1),57);
  assert.ok(miss.done && !miss.won);
  assert.deepEqual(history,original);
});
