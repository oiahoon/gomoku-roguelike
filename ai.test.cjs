'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');

const pos = c => (Number(c[1]) - 1) * 7 + c.charCodeAt(0) - 65;
const name = i => String.fromCharCode(65 + i % 7) + (1 + Math.floor(i / 7));
const cells = list => list ? list.split(' ').map(pos) : [];

function position(level, { black, white, lock, banWhite, banBlack }) {
  const s = G.create(12, level);
  s.bans.fill(null);
  s.bag.fill('normal');
  for (const i of cells(black)) s.board[i] = 'normal';
  for (const i of cells(white)) s.board[i] = 'white';
  for (const i of cells(lock)) s.board[i] = 'lock';
  for (const i of cells(banWhite)) s.bans[i] = 'white';
  for (const i of cells(banBlack)) s.bans[i] = 'black';
  s.turn = cells(white).length;
  return s;
}

test('seed 255: on v3 casual the old five-move sequence remains replayable', () => {
  let s = G.create(255, 'casual',3);
  for (const [point, slot] of [['D4', 0], ['C4', 0], ['E4', 0], ['B4', 1], ['F4', 2]]) {
    s = G.play(s, pos(point), slot).state;
  }
  assert.equal(s.score, 100);
});

// Either preventing the three itself or stopping the resulting open four is sound.
test('seed 255: the default opponent stops the free horizontal five from v0.2', () => {
  let s = G.create(255);
  for (const point of ['D4', 'C4', 'E4']) {
    const i = pos(point);
    if (s.board[i] === 'white') return;
    s = G.play(s, i).state;
  }
  assert.ok(cells('B4 F4').some(i => s.board[i] === 'white'));
});

const problems = [
  {
    title: 'intercept a broken four at its only winning point',
    black: 'B4 C4 F4', white: 'B2 D2 F7', play: 'E4', defend: 'D4',
  },
  {
    title: 'answer an open three before either side makes an open four',
    black: 'C4 D4', white: 'C2 E2', play: 'E4', defend: 'B4 F4',
  },
  {
    title: 'spot a rising diagonal even when the newest stone is in the middle',
    black: 'C5 E3', white: 'C2 E2', play: 'D4', defend: 'B6 F2',
  },
  {
    title: 'stop a broken three by taking the gap or closing an end',
    black: 'C4 D4', white: 'C2 E2', play: 'F4', defend: 'B4 E4 G4',
  },
  {
    title: 'take the gap when neither outer point is playable by white',
    black: 'C4 D4', white: 'C2 E2 G2', lock: 'B3', banWhite: 'G4',
    play: 'F4', defend: 'E4',
  },
  {
    title: 'block the sole legal end after the latest stone locks the other end',
    black: 'C4 D4', white: 'C2 E2', piece: 'lock', banBlack: 'G4', play: 'E4', defend: 'B4',
  },
  {
    // D4 would create E4 and D5, neither of which white could intercept.
    title: 'occupy the crossing of two closed threes before a double threat',
    black: 'A4 B4 C4 D1 D2', white: 'F4 D6 F6 A7 G1', banWhite: 'E4 D5',
    play: 'D3', defend: 'D4',
  },
  {
    // D4 creates three independent winning points E4, D5 and E5.
    title: 'one intersection prevents three winning continuations',
    black: 'A4 B4 C4 D1 D2 D3 A1 B2', white: 'F4 D6 F6 G1 E2 E7 A7 G5',
    play: 'C3', defend: 'D4',
  },
  {
    title: 'ignore an apparent four when its gap forbids black',
    black: 'A1 B1 D1 E1 C4 D4', white: 'A3 G1 G5 E7 A7 D6', banBlack: 'C1',
    play: 'E4', defend: 'B4 F4',
  },
];

for (const level of ['standard', 'expert']) {
  for (const problem of problems) {
    test(level + ': ' + problem.title, () => {
      const s = position(level, problem);
      s.bag[0] = problem.piece ?? 'normal';
      const result = G.play(s, pos(problem.play));
      assert.ok(result.white);
      const i = result.white.i;
      assert.ok(cells(problem.defend).includes(i),
        'White played ' + name(i) + ', expected one of ' + problem.defend);
    });
  }

  test(level + ': a black clear releases a locked white win immediately', () => {
    const s = position(level, {black:'B2 C2 D2', lock:'E2', white:'A1 B1 C1 D1'});
    assert.equal(G.legal(s, pos('E1'), 'white'), false);
    const r = G.play(s, pos('A2'));
    assert.equal(r.white.i, pos('E1'));
    assert.equal(r.white.lines.length, 1);
    assert.deepEqual(r.state.borrow, cells('A1 B1 C1 D1 E1'));
  });

  test(level + ': a restored forecast is honored until occupied, then white chooses again', () => {
    const s = position(level, {black:'A7 G7 A3', white:'C4 D4 E4'});
    const r = G.play(s, pos('G1'));
    const next = JSON.parse(JSON.stringify(r.state));
    assert.ok(G.threatLines(next).length);
    assert.ok(G.legal(next, next.threat, 'white'));
    assert.equal(G.play(next, pos('G3')).white.i, next.threat);
    const redirected = G.play(next, next.threat);
    assert.equal(redirected.state.reply, 'redirected');
    assert.notEqual(redirected.white.i, next.threat);
    assert.deepEqual(redirected, G.play(r.state, r.state.threat));
  });
}

for (const level of G.levels) {
  test(level + ': an ordinary block leaves the second winning end live, a lock preempts both', () => {
    const s = position(level, {white:'B1 C1 D1 E1'});
    s.threat = 0;
    s.bag[1] = 'lock';
    const r = G.play(s, 0);
    assert.equal(r.state.reply, 'redirected');
    assert.equal(r.state.aim, 0);
    assert.equal(r.state.replyAt, pos('F1'));
    assert.equal(r.white.cost, 1);
    assert.deepEqual(r.state.borrow, cells('B1 C1 D1 E1 F1'));
    assert.equal(r.state.lastWhite, null);
    const lock = G.play(s, 0, 1);
    assert.equal(lock.white, null);
    assert.equal(lock.state.reply, 'interrupted');
    assert.equal(lock.state.threat, pos('F1'));
    assert.equal(lock.state.bag.length, s.bag.length - 1);
    assert.equal(G.play(lock.state, pos('G7')).white.i, pos('F1'));
  });
}

test('expert avoids giving a borrow counter when another white clear is available', () => {
  // Closing row 2 would release C2 and complete C1–C5 on the next black turn.
  const s = position('expert', {white:'A2 B2 C2 D2 A7 B7 C7 D7', black:'C1 C3 C4'});
  const r = G.play(s, pos('C5'));
  assert.equal(r.white.i, pos('E7'));
  assert.deepEqual(r.state.borrow, cells('A7 B7 C7 D7 E7'));
  // If a different move was already promised, the promise takes priority.
  s.threat = pos('E2');
  const forced = G.play(s, pos('C5'));
  assert.equal(forced.white.i, pos('E2'));
  assert.equal(G.preview(forced.state, pos('C2')).borrowFactor, 2);
});

test('levels preserve opening resources, old saves, replay and independence from hidden stones', () => {
  assert.equal(G.create(19).level, 'standard');
  const original = G.create(19, 'casual');
  const legacy = {...original};
  delete legacy.level;
  assert.deepEqual(G.play(original, pos('D4')).white, G.play(legacy, pos('D4')).white);
  for (const level of G.levels) {
    const start = G.create(19, level);
    assert.deepEqual(start.bag, original.bag);
    assert.deepEqual(start.bans, original.bans);
    const saved = JSON.stringify(start);
    const r = G.play(start, pos('D4'));
    assert.deepEqual(G.play(JSON.parse(saved), pos('D4')), r);
    assert.equal(r.state.level, level);
    assert.equal(JSON.stringify(start), saved);
    const alt = {...start, bag:[...start.bag.slice(0,3), ...start.bag.slice(3).reverse()]};
    assert.deepEqual(G.play(alt, pos('D4')).white, r.white);
    const expanded = G.upgrade({...r.state, reward:true, clears:2}, 'edge', 'W');
    assert.equal(expanded.level, level);
    assert.equal(expanded.w, 8);
    assert.equal(G.play(expanded, 0).state.level, level);
  }
});

test('expert avoids committing a forecast while black can set up a free finish', () => {
  const s = position('expert', {black:'A2 B2 E1', white:'B4 C4 D4'});
  const r = G.play(s, pos('C2'));
  assert.ok(cells('D2 E2').includes(r.white.i));
  assert.equal(r.state.threat, null);
  assert.equal(r.state.defense, 'guard');
});

test('a defensive reply reports the blocked tactic, cleared on the next turn', () => {
  const s = position('standard', {black:'C4 D4', white:'C2 E2'});
  const r = G.play(s, pos('E4'));
  assert.equal(r.state.defense, 'fork');
  const q = G.play(r.state, pos('G7'));
  assert.notEqual(q.state.defense, 'fork');
});

test('seed 2: standard and expert now deny the two free moves caused by a white forecast', () => {
  function afterOpening(level,version=G.aiVersion) {
    let s = G.create(2, level);
    s.aiVersion=version;
    for (const i of cells('A2 G1 A3 A1')) s = G.play(s, i).state;
    return s;
  }
  const attack = afterOpening('standard',2);
  assert.equal(attack.lastWhite, pos('D6'));
  assert.equal(attack.threat, pos('D7'));
  const after = G.play(attack, pos('A4')).state;
  assert.equal(G.play(after, pos('A5')).black.points, 200);
  for(const level of ['standard','expert']) {
    const defense = afterOpening(level);
    assert.equal(defense.lastWhite, pos('A5'));
    assert.equal(defense.threat, null);
    assert.equal(G.legal(G.play(defense, pos('A4')).state, pos('A5')), false);
  }
});
