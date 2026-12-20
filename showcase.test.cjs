'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const G = require('./engine.js');
const M = require('./moments.js');
const Showcase = require('./showcase.js');

test('all five examples replay the visible hand with real scoring, returns and white replies', () => {
  const expected = {
    plain:  [26, 1, 100,  3, null],
    cross:  [24, 2, 200,  5, 'cross'],
    skills: [24, 2, 1800, 7, 'peak'],
    peak:   [18, 1, 1200, 2, 'peak'],
    rescue: [50, 1, 500,  7, 'rescue']
  };
  assert.deepEqual(Showcase.list.map(x=>x.id),Object.keys(expected));
  for (const {id,title,caption} of Showcase.list) {
    assert(title && caption);
    const {before,move} = Showcase.scene(id);
    const {state,black:b} = move;
    const [i,lines,points,returned,tone] = expected[id];
    assert.equal(before.rulesVersion,id==='cross' || id==='skills' ? 24 : 19);
    assert(before.demo && before.adventure && !before.reward && !before.over);
    assert.equal(before.board[i],null);
    assert.equal(before.bag[0],b.type);
    assert.deepEqual(move,G.play(before,i));
    assert.equal(b.lines.length,lines);
    assert.equal(b.points,points);
    assert.equal(b.returned,returned);
    assert.equal(M.explain(b,before,state).tone,tone);
    assert.equal(state.score,before.score+points);
    assert.equal(state.bag.length,before.bag.length-1+returned);
    assert(!state.over && !state.reward);
  }
});

test('examples show distinct causes for their payouts', () => {
  const black = id => Showcase.scene(id).move.black;
  const plain = black('plain');
  assert.deepEqual(plain.effects,[]);
  assert.equal(plain.flat,0);
  assert.equal(plain.removed.length,5);
  const cross = black('cross');
  assert.equal(cross.removed.length,9);
  assert.equal(cross.lines.filter(line=>line.includes(cross.i)).length,2);
  const skills = black('skills');
  assert.deepEqual(skills.effects,['echo','moon','cross']);
  assert(skills.gold && skills.borrowFactor===3 && skills.crossBonus===3);
  const peak = black('peak');
  assert(peak.gold && peak.borrowFactor===2 && peak.tiles.gold===2);
  const {before,move} = Showcase.scene('rescue');
  assert.equal(before.bag.length,1);
  assert.equal(move.black.length,7);
  assert.equal(move.black.link,'patience');
});

test('replaying or switching a scene cannot retain mutations from previous renders', () => {
  const scene = Showcase.scene('skills');
  const original = structuredClone(scene);
  scene.before.board.fill(null);
  scene.before.bag.length = 0;
  scene.move.black.lines[0].pop();
  scene.move.state.skills.push('forge');
  Showcase.scene('cross');
  assert.deepEqual(Showcase.scene('skills'),original);
  for (const id of [null,'constructor','__proto__','missing']) assert.equal(Showcase.scene(id),null);
});

test('new gallery routes pay real awards and start fresh on every replay',()=>{
  const expected={
    trace:[15,600,2], duet:[41,420,2], spirit:[25,640,1], omen:[8,1020,1], epic:[19,12300,4]
  };
  assert.deepEqual(Showcase.special.map(item=>item.id),Object.keys(expected));
  for (const {id,title,caption} of Showcase.special) {
    assert(title && caption);
    const [i,points,returned]=expected[id];
    const {before,move}=Showcase.scene(id);
    const {black:b,state}=move;
    assert.equal(before.rulesVersion,24);
    assert(before.demo && before.adventure && !before.over && !before.reward);
    assert.equal(before.board[i],null);
    assert.equal(before.score,0);
    assert.deepEqual(move,G.play(before,i));
    assert.deepEqual(b,G.preview(before,i));
    assert.deepEqual([b.points,b.returned,state.score],[points,returned,points]);
    assert.equal(state.bag.length,before.bag.length-1+returned);
    assert(!state.reward && !state.over);
    before.board.fill('white');
    b.lines[0].pop();
    assert.equal(Showcase.scene(id).move.black.points,points);
  }
});

test('special scenes isolate the four new mechanics and finish with two duets at 24x',()=>{
  const trace=Showcase.scene('trace');
  assert.equal(trace.before.trace.left,1);
  assert(trace.move.black.traceHit.precise && trace.move.black.traceBonus===200);
  assert.equal(G.preview(trace.before,20).points,200);
  assert.deepEqual(Showcase.scene('duet').move.black.duets,['starfall']);
  const spirit=Showcase.scene('spirit');
  assert.equal(spirit.before.spirit.form,'moon');
  assert(spirit.move.black.borrow && spirit.move.black.spiritBonus===240);
  assert(spirit.move.state.spirit.spent);
  const omen=Showcase.scene('omen');
  assert.equal(omen.move.black.omenHit.count,3);
  assert.equal(omen.move.black.omenBonus,800);
  assert.equal(omen.move.state.omen,null);
  const {before,move:{black:b}}=Showcase.scene('epic');
  assert.equal(before.bag.length,3);
  assert(before.borrow.includes(b.i) && b.strict && b.gold);
  assert.equal(b.lines.length,2);
  assert.deepEqual(b.duets,['starfall','wager']);
  assert.equal(b.points,(b.lines.length*100+b.flat)*24+b.duetBonus);
});
