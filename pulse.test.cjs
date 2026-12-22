'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');

// Four permanent pivots let a single ordinary stone repeat a clear. Disable
// white moves on this fixture so that timing can be tested independently.
function pivots() {
  const s = G.adventure(552);
  s.bans.fill('white');
  s.terrain.fill(null);
  s.bag.fill('normal');
  s.board.fill('anchor', 0, 4);
  return s;
}

function place(s, i) {
  const before = structuredClone(s);
  const p = G.preview(s, i);
  const {state, black} = G.play(s, i);
  assert.deepEqual(s, before);
  assert.deepEqual(black, p);
  assert.equal(state.streak, p.streak);
  assert.equal(state.score - before.score, p.points);
  assert.equal(p.streakBonus, p.lines.length ? G.streakBonus(s) : 0);
  return state;
}

test('the third black move can extend a chain, but a fourth starts again', () => {
  let s = pivots();
  assert.equal(G.streakLeft(s), 0);
  assert.equal(G.streakBonus(s), 0);
  s = place(s, 4);
  assert.deepEqual([s.streak, s.bestStreak, s.score], [1,1,100]);
  s = G.upgrade(s, G.offers(s)[0]);
  assert.equal(G.streakLeft(s), 3);
  s = place(s, 10);
  assert.equal(G.streakLeft(s), 2);
  s = place(s, 11);
  assert.equal(G.streakLeft(s), 1);
  const timely = place(s, 4);
  assert.equal(timely.streak, 2);
  assert.equal(G.streakLeft(timely), 3);
  const missed = place(s, 12);
  assert.equal(G.streakLeft(missed), 0);
  assert.equal(G.streakBonus(missed), 0);
  assert.equal(missed.streak, 0);
  assert.equal(missed.bestStreak, 1);
  assert.equal(place(missed,4).streak, 1);
});

for (const marked of [false,true]) test('chain payouts cap at 100 but the record continues beyond five clears '+(marked?'with a spirit':'without a spirit'), () => {
  let s = pivots();
  if (!marked) s.spirit=null;
  // Between clear 12 and 18 there are five uninterrupted scoring turns.
  Object.assign(s, {turn:55, clears:12, lines:12, stage:3, streak:1, bestStreak:1});
  // Switch rows for the fourth clear to keep the chain through exhaustion.
  s.board.fill('anchor',14,18);
  for (const [i, extra] of [25,50,75,100,100].entries()) {
    assert.equal(G.streakBonus(s), extra);
    const spirit=marked && i===1 ? 80 : 0;
    const at=i===3 ? 18 : 4;
    const p=G.preview(s,at);
    assert.equal(p.spiritBonus,spirit);
    assert.equal(p.points,100+extra+spirit);
    s = place(s, at);
    assert.equal(s.streak, i + 2);
    assert.equal(s.peak, marked && i>=1 ? 230 : 100 + extra);
  }
  assert.equal(s.score, marked ? 930 : 850);
  for (const i of [10,11,12]) s = place(s, i);
  assert.deepEqual([s.streak,s.bestStreak], [0,6]);
});

test('daily crossing earns one streak and one duet after terrain, borrow, gold, greed and storm', () => {
  const s = pivots();
  Object.assign(s, {daily:'2026-10-15', turn:9, clears:1, streak:1, bestStreak:1,
    skills:['storm','greed'], bag:['gold','normal'], borrow:[4], lastBlack:11});
  for (const i of [11,18,25,32]) s.board[i] = 'normal';
  s.terrain[4] = 'gold';
  const p = G.preview(s,4);
  assert.equal(p.lines.length, 2);
  assert.equal(p.flat, 100);
  assert.equal(p.streakBonus, 25);
  assert.equal(G.preview({...s,rulesVersion:19},4).points, (200+100) * 2 * 2 * 2 * 2 + 25);
  assert.deepEqual(p.duets,['wager']);
  assert.equal(p.duetBonus,180);
  assert.equal(G.preview({...s,rulesVersion:25},4).points, (200+100) * 2 * 2 * 2 * 3 + 25 + 180);
  assert.equal(p.points, (200+100) * 2 * 2 * 2 * 4 + 25 + 180);
  const next = place(s,4);
  assert.equal(next.streak, 2);
  assert.equal(next.peak, p.points);
});

test('fusion, manual expansion, white scoring, and save/restore do not spend extra moves', () => {
  const s = pivots();
  Object.assign(s, {turn:12, clears:2, streak:2, bestStreak:2, reward:true});
  const wider = G.upgrade(s,'edge','E');
  const fused = G.fuse(wider,'lock');
  assert.equal(G.streakLeft(fused), 3);
  assert.equal(G.streakBonus(fused), 50);
  fused.board.fill('white', 48, 52);
  fused.bans[52] = null;
  fused.threat = 52;
  const next = place(fused, 13);
  assert.equal(next.borrow.length, 5);
  assert.equal(G.streakLeft(next), 2);
  assert.equal(G.streakBonus(next), 50);
  const restored = JSON.parse(JSON.stringify(next));
  assert.deepEqual(G.play(restored,4), G.play(next,4));
  assert.equal(place(restored,4).bestStreak, 3);
});

test('v0.5 saves keep past scores and start a new chain without a retroactive payout', () => {
  const s = pivots();
  delete s.streak;
  delete s.bestStreak;
  Object.assign(s, {score:725, peak:325, turn:12, clears:2, lines:2, dry:1});
  assert.equal(G.streakLeft(s), 0);
  assert.equal(G.streakBonus(s), 0);
  const t = place(s,4);
  assert.deepEqual([t.score,t.peak,t.streak,t.bestStreak], [825,325,1,1]);
});

test('fixed-difficulty and tutorial games never use adventure streak scoring', () => {
  for (const level of G.levels) {
    const s = G.create(4,level);
    Object.assign(s, {clears:6, lines:6, turn:30, intro:level === 'casual'});
    s.board.fill('anchor', 0, 4);
    s.bans.fill('white');
    s.bag.fill('normal');
    const next = G.play(s,4).state;
    assert.equal(G.streakLeft(next), 0);
    assert.equal(G.streakBonus(next), 0);
    assert.equal(G.play(next,4).state.score, 200);
  }
});
