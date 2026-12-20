'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('./engine');
const I=require('./insight');

function openFour() {
  const s=G.adventure(24);
  s.bans.fill(null);
  s.board.fill('white',1,5);
  s.threat=5;
  return s;
}

test('red markers put the announced finish first, including a black-only ban',()=>{
  const s=openFour();
  s.bans[0]='black';
  const before=structuredClone(s);
  assert.deepEqual(I.whiteFinishes(s),[5,0]);
  assert.deepEqual(s,before);
  assert.equal(G.play(s,5).white.i,0);
  s.bans[0]='white';
  assert.deepEqual(I.whiteFinishes(s),[5]);
  s.bans[0]=null;
  s.board[7]='lock';
  assert.deepEqual(I.whiteFinishes(s),[5]);
});

test('no secondary markers without a live, legal forecast or while choosing',()=>{
  const s=openFour();
  for(const patch of [{threat:null},{threat:6},{reward:true},{over:'empty'}])
    assert.deepEqual(I.whiteFinishes({...s,...patch}),[]);
  s.board[12]='lock';
  assert.deepEqual(I.whiteFinishes(s),[]);
});

test('multi-line finishes are marked once per intersection on expanded boards',()=>{
  const s=openFour();
  s.w=9; s.h=8;
  s.board=Array(s.w*s.h).fill(null);
  s.bans=Array(s.board.length).fill(null);
  s.threat=40;
  for(const i of [37,38,39,41,13,22,31,49,55,56,57,58]) s.board[i]='white';
  assert.equal(G.threatLines(s).length,2);
  Object.defineProperty(s.bag,'3',{get(){throw Error('hidden draw read')}});
  assert.deepEqual(I.whiteFinishes(s),[40,54,59]);
  assert.equal(I.forecast(s).double,true);
});
