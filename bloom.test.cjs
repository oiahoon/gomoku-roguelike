'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js'), M = require('./moments.js');
const Payout = require('./payout.js'), Bloom = require('./bloom.js');
const Showcase = require('./showcase.js');

function inspect({before,move:{black:b,state}},options) {
  const plan = Payout.plan(b,before);
  const award = M.explain(b,before,state);
  const snapshot = structuredClone({plan,award});
  const clock = Bloom.timeline(plan,award,options);
  assert.deepEqual({plan,award},snapshot);
  const {items,cues,final,flight,duration} = clock;
  assert.equal(items[0].at,0);
  assert(items.every((e,i)=>e.at<duration && (!i || e.at>=items[i-1].at)));
  assert.deepEqual(items.slice(0,plan.steps.length).map(({at,...step})=>step),plan.steps);
  assert.deepEqual(items[plan.steps.length],{kind:'final',at:final});
  assert(items[plan.steps.length-1].at<final);
  assert.deepEqual(cues.map(c=>[c.kind,c.at,c.value]),
    items.filter(e=>e.kind!=='launch').map(e=>[e.kind==='land'?'return':e.kind,e.at,e.value]));
  const launches = items.filter(e=>e.kind==='launch'), lands = items.filter(e=>e.kind==='land');
  assert.equal(launches.length,b.returned);
  assert.equal(lands.length,b.returned);
  assert.deepEqual(launches.filter(e=>e.first).map(e=>e.group),plan.returns);
  for (const [i,e] of launches.entries()) {
    assert(e.at>final);
    assert.equal(e.index,i);
    assert.deepEqual(lands[i],{kind:'land',index:i,at:e.at+flight});
  }
  return clock;
}

test('all five scenes sync sound, score and actual returns at each playback speed',()=>{
  const tiers = {plain:1,cross:3,skills:4,peak:4,rescue:3};
  for (const {id} of Showcase.list) {
    const scene = Showcase.scene(id);
    const normal = inspect(scene), quick = inspect(scene,{quick:true}), slow = inspect(scene,{slow:true});
    assert.equal(normal.tier,tiers[id]);
    assert(normal.duration<=(id==='plain'?900:1900));
    assert(quick.duration<normal.duration && normal.duration<slow.duration);
    assert(quick.final<normal.final && normal.final<slow.final);
  }
});

test('reduced motion supersedes speed settings and only plays a single closing chord',()=>{
  for (const {id} of Showcase.list) {
    const {before,move:{black:b,state}} = Showcase.scene(id);
    const plan = Payout.plan(b,before), award = M.explain(b,before,state);
    for (const speed of [{quick:true},{slow:true},{}]) {
      const clock = Bloom.timeline(plan,award,{...speed,reduce:true});
      assert(clock.still && clock.duration>0 && clock.duration<=600);
      assert.equal(clock.final,0);
      assert.deepEqual(clock.items,[]);
      assert.deepEqual(clock.cues,[{kind:'final',at:0,tone:award.tone||'clear'}]);
    }
  }
});

test('a personal best preserves the original moment and upgrades its closing chord',()=>{
  const scene = Showcase.scene('rescue');
  const record = inspect(scene,{record:true});
  assert.equal(record.tier,5);
  assert.equal(record.title,inspect(scene).title);
  assert.equal(record.cues.find(c=>c.kind==='final').tone,'peak');
});

test('a four-way clear fits the playback cap even with many returns or no removals',()=>{
  const before = G.adventure(42);
  before.bans.fill(null);
  before.terrain.fill(null);
  before.skills = ['cross','heal','moon','greed','storm'];
  before.borrow = [24];
  before.bag = ['gold','normal'];
  for (const delta of [1,6,7,8]) {
    for (const offset of [-3,-2,-1,1,2,3]) before.board[24+delta*offset] = 'normal';
  }
  const move = G.play(before,24);
  assert.equal(move.black.lines.length,4);
  assert(move.black.returned>10 && move.black.points>=2000);
  const clock = inspect({before,move});
  assert.equal(clock.tier,5);
  assert.match(clock.title,/天元/);
  assert(clock.duration<=1900);
  assert.equal(clock.items.filter(e=>e.i===24 && e.kind==='stone').length,4);

  before.skills = [];
  before.bag[0] = 'anchor';
  before.board = before.board.map(p=>p && 'anchor');
  const anchored = G.play(before,24);
  assert.equal(anchored.black.returned,0);
  assert.equal(inspect({before,move:anchored}).items.at(-1).kind,'final');
});

test('the score ribbon avoids a winning row and gives priority to the pivot on a vertical line',()=>{
  const xy = i=>[i%7*13+11,Math.floor(i/7)*13+11];
  for (const [i,expected] of [[0,84],[42,16]]) {
    const lines = [[0,1,2,3,4].map(dx=>i+dx)];
    assert.equal(Bloom.side({i,lines},xy),expected);
    assert.equal(Bloom.side({i,lines:[[0,7,14,21,28,35,42]]},xy),expected);
  }
});
