'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');
const Festival = require('./festival.js');

const at = c => c.charCodeAt(0) - 65 + 7 * (Number(c.slice(1)) - 1);
const cells = list => list.split(' ').map(at);

function diagram(black, white, stage = 0, version = 27) {
  const s = G.adventure(12, 'plain', version);
  s.bans.fill(null);
  s.terrain.fill(null);
  s.bag.fill('normal');
  s.spirit = null;
  s.stage = stage;
  s.clears = [0, 3, 6, 10, 15, 21][stage];
  if (stage) s.level = stage >= 3 ? 'expert' : 'standard';
  for (const i of cells(black)) s.board[i] = 'normal';
  for (const i of cells(white)) s.board[i] = 'white';
  return s;
}

test('adventure and the rotating daily openings start at standard while the old five-move game still scores', () => {
  const start = G.adventure(64);
  const old = G.adventure(64, 'plain', 26);
  assert.equal(start.level, 'standard');
  assert.equal(old.level, 'casual');
  assert.deepEqual(start.bag, old.bag);
  assert.deepEqual(start.terrain, old.terrain);
  for (let d = 19; d <= 24; d++) {
    const daily = Festival.open(G.adventure(20261200 + d), '2026-12-' + d);
    assert.equal(daily.level, 'standard');
  }

  function straightFive(s) {
    for (const i of cells('D4 C4 E4 B4 F4')) {
      if (!G.legal(s, i)) break;
      s = G.play(s, i, s.bag.indexOf('normal')).state;
    }
    return s;
  }
  assert.equal(straightFive(old).clears, 1);
  assert.equal(straightFive(start).clears, 0);
});

test('a fresh opponent takes one of the two real cuts on every open-three axis', () => {
  for (const [black, move, ends] of [
    ['C4 D4', 'E4', 'B4 F4'], ['D3 D4', 'D5', 'D2 D6'],
    ['C3 E5', 'D4', 'B2 F6'], ['C5 E3', 'D4', 'B6 F2']
  ]) {
    const s = diagram(black, 'A3 G5');
    const r = G.play(s, at(move));
    assert(cells(ends).includes(r.white.i), black + ' ' + move);
  }
});

// Black has an open four. White can close either end but not both. Before
// this move both routes used the same four stones. Only one finish crosses
// a live gold trace. When it expires the gold terrain is the greater threat.
function race(stage, left, end, version) {
  const s = diagram('B4 C4 D4', 'C2 E2 D3', stage, version);
  s.trace = {points:500, left, lines:[[2, 3, 4, 5, 6].map(y => at(end + y))]};
  const other = end === 'A' ? 'F' : 'A';
  s.terrain[at(other + '4')] = 'gold';
  return {s, trace:at(end + '4'), gold:at(other + '4')};
}

test('expert cuts the more valuable visible finish, respecting trace expiry and terrain on both ends', () => {
  for (const stage of [3, 4, 5]) for (const end of ['A', 'F']) for (const left of [4, 1]) {
    const {s, trace, gold} = race(stage, left, end);
    const snapshot = JSON.stringify(s);
    const r = G.play(s, at('E4'));
    assert.equal(JSON.stringify(s), snapshot);
    assert.equal(r.white.i, left > 1 ? trace : gold, [stage, end, left].join('/'));
    const remaining = G.preview(r.state, left > 1 ? gold : trace);
    assert.equal(remaining.traceBonus, 0);
    assert.equal(remaining.tiles.gold, left > 1 ? 1 : 0);
    const alt = JSON.parse(snapshot);
    alt.bag.splice(3, 4, 'gold', 'temp', 'anchor', 'lock');
    const other = G.play(alt, at('E4'));
    assert.deepEqual(other.white, r.white);
    assert.equal(other.state.threat, r.state.threat);
    assert.equal(other.state.rng, r.state.rng);
  }
  const {s, trace, gold} = race(3, 4, 'A', 26);
  const before = G.play(s, at('E4'));
  assert.equal(before.white.i, gold);
  assert(G.preview(before.state, trace).traceBonus > 0);
});

test('a promised white five survives saving and outranks a new black finish, except when interrupted', () => {
  for (const stage of [0, 1, 2, 3, 4, 5]) {
    const s = diagram('A1 B1 C1', 'B7 C7 D7 E7', stage);
    s.threat = at('A7');
    s.bag[1] = 'lock';
    const saved = JSON.parse(JSON.stringify(s));
    const r = G.play(saved, at('D1'));
    assert.equal(r.white.i, s.threat);
    assert.equal(r.white.lines.length, 1);
    assert.deepEqual(r, G.play(s, at('D1')));
    const stopped = G.play(s, at('A6'), 1);
    assert.equal(stopped.white, null);
    assert.equal(stopped.state.reply, 'interrupted');
    assert.equal(G.play(s, s.threat).white.i, at('F7'));
  }
});

test('expert presses a quiet line but declines a four that would also unlock a strong borrow', () => {
  for (const stage of [3, 4, 5]) {
    const position = (version, extra) => {
      const s = diagram('A1 B1 B3 B4' + extra, 'B2 A7 B7 C7', stage, version);
      s.dry = 3;
      s.terrain[at('B7')] = 'gold';
      return G.play(s, at('C1')).state;
    };
    const quiet = position(27, '');
    assert(quiet.threat != null);
    assert(G.threatLines(quiet).length > 0);

    // The old promise clears row 7 just in time for B6 → B7 to cross
    // the gold tile. Black could instead finish row 1 in two moves.
    const old = position(26, ' B5');
    const next = G.play(old, at('B6'));
    assert.equal(next.white.i, old.threat);
    const counter = G.preview(next.state, at('B7'));
    assert(counter.points > 0 && counter.borrowFactor > 1 && counter.tiles.gold);

    const alert = position(27, ' B5');
    assert.equal(alert.threat, null);
    assert(cells('D1 E1').includes(alert.replyAt));
  }
});
