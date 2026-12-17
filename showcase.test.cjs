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
