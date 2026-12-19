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
  const states=[G.adventure(108)];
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
  assert.deepEqual(unfinished,{lesson:null,html:''});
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
  assert.equal(P.play(retry,24,0).black.points,800);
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
