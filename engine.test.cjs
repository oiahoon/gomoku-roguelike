'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');

// In fixtures index zero is A1; coordinate conversion deliberately lives
// outside the engine, like the renderer's mapping.
const pos = (cell, width = 7) => cell.charCodeAt(0) - 65 + (Number(cell.slice(1)) - 1) * width;
function put(s, names, type = 'normal') {
  for (const name of names.split(' ')) s.board[pos(name, s.w)] = type;
}
function fixture() {
  const s = G.create(0);
  s.bans.fill(null);
  s.bag.fill('normal');
  return s;
}

test('seeded runs are deterministic, 24 pieces include 3 in hand, and bans never overlap', () => {
  for (let seed = 0; seed < 32; seed++) {
    const s = G.create(seed);
    assert.deepEqual(s, G.create(seed));
    assert.deepEqual(s.bag.slice().sort(), [
      'anchor', 'anchor', 'gold', 'gold', 'lock', 'lock', ...Array(18).fill('normal'),
    ]);
    assert.equal(s.bans[pos('D4')], null);
    for (const color of ['black', 'white']) {
      const points = s.bans.flatMap((v, i) => v === color ? [i] : []);
      assert.equal(points.length, 2);
      for (const i of points) {
        assert.equal(G.legal(s, i, color), false);
        assert.equal(G.legal(s, i, color === 'black' ? 'white' : 'black'), true);
      }
    }
  }
  assert.notDeepEqual(G.create(1), G.create(2));
});

test('moves reject malformed indexes, banned and occupied cells, exhausted runs and pending rewards', () => {
  const s = fixture();
  put(s, 'A1', 'white');
  s.bans[1] = 'black';
  for (const i of [-1, 0, 1, 49, 3.5, '2', null]) assert.equal(G.play(s, i), null);
  for (const slot of [-1, 3, 0.5, '0']) assert.equal(G.play(s, 2, slot), null);
  assert.equal(G.upgrade(s, 'gold'), null);
  assert.equal(G.preview({ ...s, reward: true }, 2), null);
  assert.equal(G.play({ ...s, over: 'empty' }, 2), null);
});

test('a lock forbids only adjacent white moves, without east/west wrapping or displacing pieces', () => {
  const s = fixture();
  put(s, 'G2', 'lock');
  for (const name of ['G1', 'G3', 'F2']) {
    assert.equal(G.legal(s, pos(name)), true);
    assert.equal(G.legal(s, pos(name), 'white'), false);
  }
  for (const name of ['A3', 'F1', 'E2']) assert.equal(G.legal(s, pos(name), 'white'), true);
  put(s, 'C2 D2 E2 F2');
  const r = G.play(s, pos('B2'));
  assert.equal(G.blocked(r.state, pos('G1')), false);
  assert.equal(r.black.removed.length, 6);
  assert.equal(r.black.lines.length, 1);
  assert.equal(r.black.returned, 3);
});

test('white commits to an announced win and skips if black occupies or locks its point', () => {
  const s = G.demo();
  assert.deepEqual(G.threatLines(s), [[8, 16, 24, 32, 40]]);
  s.bag[0] = 'lock';
  const lock = G.play(s, pos('F5'));
  assert.equal(lock.black.stops, true);
  assert.equal(lock.white, null);
  assert.equal(lock.state.board[pos('E5')], 'white');
  assert.equal(lock.state.threat, null);
  s.board[pos('B6')] = null;
  const occupy = G.play(s, pos('F6'), 2);
  assert.equal(occupy.black.stops, true);
  assert.equal(occupy.white, null);
  assert.deepEqual(occupy.state.borrow, []);
});

test('training: cashing out reopens F6 but removes the setup, so the following gold gets only ×2', () => {
  const s = G.demo();
  const move = G.play(s, pos('F6'));
  assert.equal(move.black.stops, false);
  assert.equal(move.white.i, pos('F6'));
  assert.equal(move.state.bag.length, 13);
  assert.equal(move.state.reward, false);
  const r = G.play(move.state, pos('D4'));
  assert.equal(r.black.gold, true);
  assert.equal(r.black.borrow, false);
  assert.equal(r.state.score, 400);
  assert.equal(r.state.bag.length, 15);
});

test('training: D3 setup, white clears F6 and D4 scores ×2 ×2 on both axes, counting the pivot once', () => {
  const move = G.play(G.demo(), pos('D3'));
  assert.equal(move.white.cost, 1);
  assert.deepEqual(move.state.borrow, [8, 16, 24, 32, 40]);
  const r = G.play(move.state, pos('D4'));
  assert.equal(r.black.borrow, true);
  assert.equal(r.black.points, 800);
  assert.equal(r.black.removed.length, 8);
  assert.equal(r.black.returned, 4);
  assert.equal(r.state.board[pos('D2')], 'anchor');
  assert.equal(r.state.bag.length, 13);
  assert.equal(r.state.score, 900);
  assert.equal(r.state.lines, 3);
  assert.equal(r.state.clears, 2);
  assert.deepEqual(r.state.borrow, []);
});

test('one-use retention reverts to normal; gold never stacks with another gold', () => {
  const s = fixture();
  put(s, 'B4 C4', 'gold');
  put(s, 'D4', 'temp');
  put(s, 'E4', 'anchor');
  const r = G.play(s, pos('F4'));
  assert.equal(r.black.points, 200);
  assert.equal(r.black.removed.length, 3);
  assert.equal(r.black.returned, 1);
  assert.equal(r.state.board[pos('D4')], 'normal');
  assert.equal(r.state.board[pos('E4')], 'anchor');
  assert.deepEqual(r.state.bag, Array(24).fill('normal'));
});

test('last move resolves before exhaustion and white cannot take the final stone', () => {
  const s = G.demo();
  s.bag = ['normal'];
  const lose = G.play(s, pos('D3'));
  assert.equal(lose.state.over, 'empty');
  assert.equal(lose.white, null);
  const survive = G.play(s, pos('F6'));
  assert.equal(survive.state.over, null);
  assert.equal(survive.state.bag.length, 2);
  s.bag = ['normal', 'gold'];
  const protectedMove = G.play(s, pos('D3'));
  assert.equal(protectedMove.white.cost, 0);
  assert.deepEqual(protectedMove.state.bag, ['gold']);
});

test('white prioritizes completing a five, then blocking a black four', () => {
  const s = fixture();
  put(s, 'A2 B2 C2');
  assert.equal(G.play(s, pos('D2')).white.i, pos('E2'));
  put(s, 'A5 B5 C5 D5', 'white');
  s.threat = pos('E5');
  const r = G.play(s, pos('D2'));
  assert.equal(r.white.i, pos('E5'));
  assert.equal(r.state.board[pos('A5')], null);
});

test('white with no legal move skips, black with no legal move ends the run', () => {
  const s = fixture();
  s.bans.fill('white');
  assert.equal(G.play(s, 0).white, null);
  s.bans.fill('black');
  s.bans[0] = null;
  const r = G.play(s, 0);
  assert.equal(r.state.over, 'stuck');
  assert.ok(r.state.bag.length);
});

test('rewards interrupt exactly the second and fourth clear and resolve once', () => {
  for (const previous of [0, 1, 2, 3, 4]) {
    const s = fixture();
    put(s, 'A2 B2 C2 D2 C4');
    s.clears = previous;
    const r = G.play(s, pos('E2')).state;
    assert.equal(r.reward, previous === 1 || previous === 3);
    if (r.reward) {
      assert.equal(G.upgrade(r, 'temp', pos('A2')), null);
      assert.equal(G.upgrade(r, 'edge', 'NE'), null);
      const u = G.upgrade(r, 'temp', pos('C4'));
      assert.equal(u.board[pos('C4')], 'temp');
      assert.equal(G.upgrade(u, 'gold'), null);
      assert.equal(u.reward, false);
      assert.equal(r.board[pos('C4')], 'normal');
    }
  }
});

test('next-draw gold preserves the current hand and works for a nearly empty bag', () => {
  const s = fixture();
  s.reward = true;
  s.bag = ['normal', 'anchor', 'normal', 'lock', 'normal'];
  assert.deepEqual(G.upgrade(s, 'gold').bag, ['normal', 'anchor', 'normal', 'gold', 'lock']);
  s.bag = ['normal', 'anchor'];
  assert.deepEqual(G.upgrade(s, 'gold').bag, ['gold', 'anchor']);
  s.bag = ['anchor'];
  assert.equal(G.upgrade(s, 'gold'), null);
});

test('all four expansion directions preserve pieces, bans, past moves, announced targets and borrow points', () => {
  for (const side of ['N', 'W', 'E', 'S']) {
    const s = G.demo();
    s.reward = true;
    s.borrow = [2, 3];
    const u = G.upgrade(s, 'edge', side);
    assert.deepEqual([u.w, u.h], 'WE'.includes(side) ? [8, 7] : [7, 8]);
    const map = i => (Math.floor(i / 7) + Number(side === 'N')) * u.w + i % 7 + Number(side === 'W');
    for (let i = 0; i < 49; i++) {
      assert.equal(u.board[map(i)], s.board[i]);
      assert.equal(u.bans[map(i)], s.bans[i]);
    }
    for (const k of ['lastWhite', 'lastBlack', 'threat']) assert.equal(u[k], map(s[k]));
    assert.deepEqual(u.borrow, s.borrow.map(map));
    assert.equal(G.play(G.play(u, map(17)).state, map(24)).black.points, 800);
  }
});

test('complete runs: JSON restore replays identically, forecasts match, amounts and hand sizes balance', () => {
  for (let seed = 0; seed < 20; seed++) {
    let s = G.create(seed);
    while (!s.over) {
      const slot = s.turn % Math.min(3, s.bag.length);
      const cells = s.board.map((_, i) => G.preview(s, i, slot)).filter(Boolean);
      const p = cells.sort((a, b) => b.points - a.points || b.length - a.length)[0];
      const saved = JSON.stringify(s);
      const r = G.play(s, p.i, slot);
      assert.equal(JSON.stringify(s), saved);
      assert.deepEqual(r, G.play(JSON.parse(saved), p.i, slot));
      assert.deepEqual(r.black, p);
      assert.equal(r.state.bag.length, s.bag.length + p.net - (r.white?.cost ?? 0));
      assert.equal(r.state.score, s.score + p.points);
      if (s.threat !== null && r.state.over !== 'empty') {
        assert.equal(r.white?.i ?? null, p.stops ? null : s.threat);
      }
      s = r.state;
      assert.ok(s.turn <= 60);
      if (s.reward) s = G.upgrade(s, 'edge', ['N', 'W', 'E', 'S'][(seed + s.turn) % 4]);
    }
    assert.ok(s.over === 'empty' || s.over === 'stuck');
  }
});

test('curated opening: four legal moves leave a diagonal, gold in slot 1, and a block tutorial', () => {
  let s = G.create(14793);
  for (const [point, slot] of [['D4', 1], ['E3', 0], ['C5', 0], ['F2', 0]]) {
    s = G.play(s, pos(point), slot).state;
  }
  assert.equal(s.turn, 4);
  assert.equal(s.threat, null);
  assert.deepEqual(s.bag.slice(0, 3), ['normal', 'gold', 'lock']);
  const r = G.play(s, pos('B6'), 1);
  assert.equal(r.black.points, 200);
  assert.equal(r.black.returned, 2);
  assert.equal(r.state.board[pos('D4')], 'anchor');
  assert.equal(r.state.threat, pos('B1'));
  assert.equal(r.state.bag[1], 'lock');
  assert.equal(G.play(r.state, pos('A1'), 1).white, null);
});
