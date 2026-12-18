'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const A = require('./arts.js');

const state = overrides => ({
  adventure:true,rulesVersion:21,w:7,h:7,board:Array(49).fill(null),
  bag:['normal','gold','normal'],skills:[],echoes:[],...overrides
});
const empty = {traceBonus:0,traceHit:null,duetBonus:0,duets:[]};
const trace = {lines:[[1,8,15,22,29]],left:1,points:200};
const finish = {i:15,type:'gold',lines:[[15,16,17,18,19]],streakBonus:0};

test('seed 63 finish on turn 12 keeps the fourth placement eligible and distinguishes B3 from G3',()=>{
  const s=state({rulesVersion:20,trace}), snapshot=structuredClone(s);
  const win=A.preview(s,finish);
  assert.deepEqual(win,{...empty,traceBonus:200,traceHit:{i:15,precise:true,line:trace.lines[0]}});
  win.traceHit.line.pop();
  assert.deepEqual(A.preview(s,{...finish,i:20,lines:[[16,17,18,19,20]]}),empty);
  assert.deepEqual(A.preview(s,{...finish,lines:[]}),empty);
  assert.deepEqual(A.preview(state({trace:{...trace,left:0}}),finish),empty);
  assert.deepEqual(s,snapshot);
});

test('trace pays once, floors ordinary hits, caps each tier and prefers a precise crossing',()=>{
  const line=[2,9,16,23,30];
  const score=(points,i,lines)=>A.preview(state({trace:{left:4,points,lines}}),{...finish,i});
  assert.deepEqual(score(225,15,[line]),{...empty,traceBonus:112,traceHit:{i:16,precise:false,line}});
  assert.equal(score(1800,19,[line,...trace.lines]).traceBonus,300);
  const exact=score(1800,15,[line,...trace.lines]);
  assert.equal(exact.traceBonus,500);
  assert.equal(exact.traceHit.i,15);
  assert.deepEqual(score(500,15,[[20,19,18,17,16,15]]),empty);
  // Two slanting lines intersect between consecutive grid points.
  const s=state({trace:{...trace,lines:[[0,8,16,24,32]]}});
  assert.deepEqual(A.preview(s,{...finish,i:5,lines:[[5,11,17,23,29]]}),empty);
});

test('original saves, free matches and legacy puzzles receive no new bonuses',()=>{
  const s=state({trace,skills:['greed','storm']});
  for(const change of [{rulesVersion:19},{rulesVersion:undefined},{intro:true},{adventure:false},
    {demo:true},{demo:true,drill:'skills'}]) assert.deepEqual(A.preview({...s,...change},finish),empty);
  assert.equal(A.preview({...s,rulesVersion:20},finish).duetBonus,0);
  for(const drill of ['trace','duet']) {
    const result=A.preview({...s,demo:true,drill},finish);
    assert.equal(result.traceBonus,200);
    assert.equal(result.duetBonus,180);
  }
});

test('evergreen requires a previous echo at another point, and multiple eligible stones pay once',()=>{
  const s=state({skills:['echo','root'],echoes:[16,17]});
  s.board[16]=s.board[17]='normal';
  assert.deepEqual(A.preview(s,finish),{...empty,duets:['evergreen'],duetBonus:120});
  assert.deepEqual(A.preview({...s,echoes:[15]},finish),empty);
  assert.deepEqual(A.preview({...s,skills:['echo']},finish),empty);
});

test('starfall requires a single edge-reaching diagonal, including after expansion',()=>{
  const s=state({skills:['slant','edgewise'],w:8,h:7});
  const b={...finish,i:27,lines:[[9,18,27,36,45],[24,25,26,27,28]]};
  assert.deepEqual(A.preview(s,b),empty);
  b.lines[0].push(54);
  assert.deepEqual(A.preview(s,b),{...empty,duets:['starfall'],duetBonus:120});
  assert.equal(A.preview(s,{...b,lines:[[6,13,20,27,34]]}).duetBonus,120);
});

test('wager checks pre-move stock and reversal checks for a participating lock in a chain or cross',()=>{
  const s=state({skills:['storm','greed','seal','cross'],trace});
  const b={...finish,type:'lock'};
  assert.deepEqual(A.preview(s,b).duets,['wager']);
  const multi=A.preview(s,{...b,lines:[...finish.lines,[1,8,15,22,29]]});
  assert.deepEqual(multi.duets,['wager','reversal']);
  assert.equal(multi.duetBonus,320);
  assert.equal(multi.traceBonus,200);
  s.bag.push('normal');
  assert.deepEqual(A.preview(s,b).duets,[]);
  s.board[16]='lock';
  assert.deepEqual(A.preview(s,{...finish,streakBonus:25}).duets,['reversal']);
  s.board[16]=null;s.board[14]='lock';
  assert.deepEqual(A.preview(s,{...finish,streakBonus:25}).duets,[]);
});
