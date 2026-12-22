'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');
const Festival = require('./festival.js');

const row = [0,1,2,3,4];
function ready(count=2) {
  const s = G.adventure(61,'anchor');
  s.terrain.fill(null);
  s.bag = Array(12).fill('normal');
  s.bans.fill('white');
  s.board.fill('anchor',0,3);
  s.board[3]='normal';
  return Object.assign(s,{turn:45,clears:10,lines:10,stage:3,spirit:null,
    lineRun:[{cells:row,count}]});
}

function play(s,i) {
  const before=structuredClone(s);
  const p=G.preview(s,i);
  const {black,state}=G.play(s,i);
  assert.deepEqual(s,before);
  assert.deepEqual(p,black);
  assert(G.validLineRun(state));
  return state;
}

test('a protected five warns, pays three full clears and only then stops a single-line finish',()=>{
  let s=ready();
  delete s.lineRun;
  for (const count of [1,2,3]) {
    if(count>1) {
      assert(G.legal(s,3));
      s=play(s,3);
      assert.equal(s.lineRun[0].count,count-1);
    }
    const old=G.preview({...s,rulesVersion:28},4), p=G.preview(s,4);
    assert.deepEqual([p.points,p.returned,p.effects],[old.points,old.returned,old.effects]);
    s=play(s,4);
    const expected=count===1?null:{cells:row,count,closed:count===3};
    assert.deepEqual(G.lineStatus(s),expected);
    assert.deepEqual(p.lineStatus??null,expected);
    if(s.reward)s=G.upgrade(s,G.offers(s)[0]);
  }
  assert.equal(G.exhausted(s,3),false);
  s=play(s,3);
  for(const slot of [0,1,2]) {
    assert.equal(G.preview(s,4,slot),null);
    assert.equal(G.play(s,4,slot),null);
  }
  assert.equal(G.legal(s,4),false);
  assert.equal(G.exhausted(s,4),true);
  assert(G.legal({...s,rulesVersion:28},4));
  for(const i of [8,16,24,30]) s=play(s,i);
  assert(G.exhausted(s,4),'quiet moves do not reset the scoring history');
});

test('a lock must still be on the board after scoring to protect its neighbours',()=>{
  const s=ready();
  s.bans.fill(null);
  s.bans[3]='white';
  s.board[3]='lock';
  assert.equal(G.legal(s,4,'white'),false);
  assert.equal(G.preview(s,4).lineStatus,undefined);
  s.board[11]='lock';
  assert.equal(G.preview(s,4).lineStatus.closed,true);
  s.bans[3]=null;
  assert.equal(G.preview(s,4).lineStatus,undefined);
  s.board[10]='lock';
  assert.equal(G.preview(s,4).lineStatus.closed,true);
  s.board[10]=null;
  s.board[3]='anchor';
  s.board[2]='normal';
  assert.equal(G.preview(s,4).lineStatus,undefined);
});

test('a crossing on the final gap scores both directions and removes exhaustion',()=>{
  let s=ready();
  s.skills=['echo','cross','heal'];
  s=play(s,4);
  assert(G.exhausted(s,3));
  for(const i of [10,17,24,31]) s.board[i]='normal';
  assert.equal(G.exhausted(s,3),false);
  const p=G.preview(s,3);
  assert.equal(p.lines.length,2);
  assert.equal(p.crossBonus,3);
  assert.equal(p.linkBonus,150);
  const after=play(s,3);
  assert.equal(after.score-s.score,p.points);
  assert.equal(after.lineRun,undefined);
  assert.equal(G.lineStatus(after),null);
});

test('a longer run cannot bypass a protected five, and north/west expansion keeps the same line',()=>{
  const s=ready();
  Object.assign(s,{skills:['echo'],clears:1,lines:1,stage:0});
  s.board[5]='normal';
  const reward=play(s,4);
  assert.equal(reward.lineRun.length,2);
  assert.deepEqual(G.lineStatus(reward).cells,row);
  for(const [edge,shift] of [['W',1],['N',7],['S',0],['E',0]]) {
    const next=G.upgrade(reward,'edge',edge);
    assert(G.validLineRun(next));
    assert.deepEqual(G.lineStatus(next).cells,row.map(j=>j+shift));
    next.board[5+shift]='normal';
    assert(G.exhausted(next,3+shift));
    assert(G.legal(next,3+shift+next.w));
  }
  assert.deepEqual(G.lineStatus(reward).cells,row);
});

test('the last available point reopens after a last-stone revival in a daily challenge',()=>{
  const s=ready();
  s.daily='2026-12-23';
  s.bag=['normal'];
  s.bans.fill('black');
  s.bans[3]=s.bans[4]='white';
  s.skills=['echo','revive'];
  const next=play(s,4);
  assert.equal(next.over,null);
  assert(next.revived);
  assert.equal(G.lineStatus(next),null);
  assert(G.legal(next,3));
});

test('protected lines do not affect legacy saves, demos, or a white reply',()=>{
  for(const changes of [{rulesVersion:28},{demo:true},{intro:true},{adventure:false}]){
    const s=Object.assign(ready(),changes);
    delete s.lineRun;
    assert.equal(play(s,4).lineRun,undefined);
  }
  const s=ready();
  s.bans[4]=null;
  assert.equal(G.preview(s,4).lineStatus,undefined);
  assert(G.legal(s,4,'white'));
});

test('saved line runs are bounded, consecutive five-cell windows with a valid stage',()=>{
  const s=ready();
  for(const lineRun of [[],1,[null],[{cells:[5,6,7,8,9],count:3,closed:true}],
    [{cells:row,count:4}],[{cells:row,count:2,closed:true}],[{cells:row,count:2},{cells:row,count:1}]]){
    assert(!G.validLineRun({...s,lineRun}));
  }
  assert(G.validLineRun(s));
});

test('only the evergreen starter adds a third anchor, including daily preplacements',()=>{
  const count=s=>s.bag.concat(s.board).filter(v=>v==='anchor').length;
  for(const id of ['plain','lock','gold','anchor'])assert.equal(count(G.adventure(12,id)),id==='anchor'?3:2);
  assert.equal(count(G.create(12)),2);
  for(let d=19;d<=24;d++)assert.equal(count(Festival.open(G.adventure(20261200+d),'2026-12-'+d)),2);
});
