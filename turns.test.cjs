'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');
const T = require('./turns.js');

function trial() {
  let s = G.create(14793,'casual',3);
  for (const [i,k] of [[24,1],[18,0],[30,0],[12,0],[36,1]]) s = G.play(s,i,k).state;
  return G.upgrade(s,'echo');
}

test('the journal keeps both coordinates after an immediate redirected clear', () => {
  const s = trial();
  const move = G.play(s,1,0);
  assert.equal(move.state.lastWhite,null);
  const t = T.record(move,s.w);
  assert.deepEqual(t,{turn:6,width:7,i:1,type:'normal',points:0,reply:'redirected',
    aim:1,at:41,clear:true,cost:1,wind:false});
  const row = T.describe(t);
  assert.match(row.detail,/B1.*G6.*连五.*−1/);
  assert.match(row.short,/改走 G6/);
  assert.match(T.describe({...t,cost:0,wind:true}).detail,/借东风免扣/);
  assert.match(T.describe({...t,cost:0}).detail,/末子保护/);
});

test('a lock records the interrupted target separately from the next threat', () => {
  const s = trial();
  const move = G.play(s,0,1);
  assert.equal(move.state.threat,41);
  const t = T.record(move,s.w);
  assert.equal(t.at,null);
  const row = T.describe(t);
  assert.match(row.black,/封锁棋 A1/);
  assert.match(row.short,/阻断 B1/);
  assert.doesNotMatch(row.detail,/G6/);
});

test('the journal explains a preemptive defense without inferring it for legacy moves', () => {
  const s=G.create(3,'standard');
  s.bag.fill('normal');
  s.bans.fill(null);
  for (const i of [22,23,10,17]) s.board[i]='normal';
  for (const i of [42,43,44]) s.board[i]='white';
  const t=T.record(G.play(s,48),s.w);
  assert.equal(t.defense,'read');
  assert.match(T.describe(t).detail,/D4.*提前拆掉/);
  for (const defense of [undefined,'constructor','<img>']) {
    assert.equal(T.describe({...t,defense}).detail,'白棋落在 D4。');
  }
});

test('automatic expansion keeps coordinates from the original board in the journal', () => {
  const before = {turn:35,reply:'played',aim:null,replyAt:24};
  const after = {...before,replyAt:27};
  const move = {black:{i:40,type:'gold',points:200},white:{lines:[]},beforeExpand:before,state:after};
  const row = T.describe(T.record(move,7));
  assert.match(row.black,/F6.*200/);
  assert.match(row.short,/D4/);
});

test('journal follows undo, skips legacy states, rejects invalid entries and counts fusion once', () => {
  const states=[{turn:0}];
  const action=T.record(G.play(trial(),1,0),7);
  for(let turn=1;turn<=9;turn++) states.push({turn,action:{...action,turn}});
  states.push({...states.at(-1),fused:true});
  assert.deepEqual(T.recent(states).map(t=>t.turn),[9,8,7,6,5,4,3,2]);
  states.splice(-2);
  assert.equal(T.recent(states)[0].turn,8);
  assert.deepEqual(T.recent([{}, {turn:1}, {turn:7,action}]),[]);
  for(const bad of [{reply:'bogus'},{type:'constructor'},{at:67},{aim:null},{i:-1},{width:10}])
    assert.equal(T.describe({...action,...bad}),null);
});
