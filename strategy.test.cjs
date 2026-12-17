'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');

const cell = c => (Number(c[1]) - 1) * 7 + c.charCodeAt(0) - 65;
const play = (s, c) => G.play(s, cell(c));
function crossing() {
  const s = G.create(3, 'expert');
  s.bag.fill('normal');
  s.bans.fill(null);
  for (const c of ['A4','B4','C4']) s.board[cell(c)] = 'white';
  for (const c of ['C3','C5']) s.board[cell(c)] = 'normal';
  return s;
}

test('expert keeps C4 closed instead of releasing an open four two black moves later', () => {
  const s = crossing();
  assert.equal(s.aiVersion, 3);
  // White promises E4. Black gets a free setup before the clear, then
  // uses the vacated C4 to threaten both C1 and C6. Neither was a five.
  const old = play({...s, aiVersion:2}, 'G7').state;
  assert.equal(old.threat, cell('E4'));
  const setup = play(old, 'C2').state;
  assert.equal(setup.replyAt, old.threat);
  const fork = play(setup, 'C4');
  assert.equal(fork.black.points, 0);
  assert.equal(fork.white.i, cell('C6'));
  assert.equal(play(fork.state, 'C1').black.points, 100);

  const current = play(s, 'G7').state;
  assert.equal(current.threat, null);
  assert.equal(current.defense, 'counter');
  assert.equal(play(current, 'C2').state.board[cell('C4')], 'white');
});

test('a single reopened line is safe unless white cannot block the finish', () => {
  const s = crossing();
  s.bans[cell('C1')] = s.bans[cell('C7')] = 'black';
  assert.equal(play(s, 'G7').state.threat, cell('E4'));
  s.bans[cell('C6')] = 'white';
  assert.equal(play(s, 'G7').state.threat, null);
  s.bans[cell('C4')] = 'black';
  assert.equal(play(s, 'G7').state.threat, cell('E4'));
});

test('the forecast search leaves public state intact and ignores remaining stones', () => {
  const s = crossing();
  const snapshot = JSON.stringify(s);
  const a = play(s, 'G7');
  assert.equal(JSON.stringify(s), snapshot);
  const b = play({...s, bag:['normal','lock','gold','anchor']}, 'G7');
  assert.deepEqual(a.white, b.white);
  assert.equal(a.state.rng, b.state.rng);
  assert.equal(a.state.threat, b.state.threat);
  assert.equal(a.state.defense, b.state.defense);
});
