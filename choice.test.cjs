'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('./engine.js');
const UI=require('./paths-ui.js');

// Seed 108 from the playtest. Coordinates end in the one-based hand slot.
function play(s,moves) {
  for(const [x,y,slot] of moves.split(' ')) {
    s=G.play(s,x.charCodeAt(0)-65+(y-1)*s.w,slot-1).state;
  }
  return s;
}
function thirdClear() {
  let s=play(G.adventure(108,'plain',24),'D42 C52 C32 E53 F63 G71');
  s=play(G.upgrade(s,'edgewise'),'F52 D52 E52 G51');
  return play(G.upgrade(s,'gold'),'C61 D61 E63 B61 F61');
}
function reopen(s) {
  assert.match(UI.offer(s),/奇遇 · 飞渡/);
  const input={};
  UI.bindRisk(s,input);
  return input;
}
function set(input,checked) {
  input.checked=checked;
  input.onchange();
}

test('viewing the board keeps the draft without charging, retry and undo start unchecked',()=>{
  const s=thirdClear(), saved=JSON.stringify(s);
  const input=reopen(s);
  assert.equal(input.checked,false);
  set(input,true);
  assert.equal(reopen(s).checked,true);
  assert.equal(reopen(thirdClear()).checked,false);
  assert.equal(reopen(JSON.parse(saved)).checked,false);
  assert.equal(JSON.stringify(s),saved);
  const confirmed=G.upgrade(s,'root',reopen(s).checked?'risk':undefined);
  assert.equal(confirmed.bag.length,17);
  assert.equal(confirmed.path.risk.left,6);
  assert.equal(G.upgrade(confirmed,'root','risk'),null);
  assert.equal(s.bag.length,18);
});

test('cancelling the draft survives another peek and keeps all stones',()=>{
  const s=thirdClear();
  set(reopen(s),true);
  set(reopen(s),false);
  const input=reopen(s);
  assert.equal(input.checked,false);
  const next=G.upgrade(s,'root',input.checked?'risk':undefined);
  assert.equal(next.bag.length,18);
  assert.equal(next.path?.risk,undefined);
  assert.equal(next.skills.at(-1),'root');
});

test('skill hints follow the actual board and spring pays on the next clear at eight',()=>{
  const third=thirdClear();
  assert.match(UI.skillHint(third,'root'),/1 颗/);
  assert.match(UI.skillHint(third,'spring'),/3 次/);
  let s=play(G.upgrade(third,'root','risk'),'C62 F61 C31 C42 C71 C51');
  s=play(G.upgrade(s,'gold'),'F41 D61 G62');
  s=play(G.upgrade(s,'moon'),'F61 D61 F31 F71 F51 D51 E41 D41 F42 C42 E52 B41 C51 A51 C41 C31 C21');
  assert.equal(s.clears,8);
  assert.equal(s.board.includes('lock'),false);
  assert.match(UI.skillHint(s,'seal'),/暂无封锁棋/);
  assert.match(UI.skillHint(s,'spring'),/下次连五/);
  const spring=play(G.upgrade(s,'spring'),'H21 G61 F61');
  const seal=play(G.upgrade(s,'seal'),'H21 G61 F61');
  assert.equal(spring.triggers.spring,1);
  assert.equal(spring.bag.length,2);
  assert.equal(seal.bag.length,1);
});
