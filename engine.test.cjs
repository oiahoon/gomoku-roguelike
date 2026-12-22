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

test('only a surviving lock interrupts an announced win, whether on the point or adjacent to it', () => {
  const s = G.demo();
  assert.deepEqual(G.threatLines(s), [[8, 16, 24, 32, 40]]);
  s.board[pos('B6')] = null; // The lock at F6 must survive the black settlement.
  s.bag[0] = 'lock';
  for (const point of ['F5', 'F6', 'F7']) {
    const {black, white, state} = G.play(s, pos(point));
    assert.ok(black.stops && !black.diverts);
    assert.equal(white, null);
    assert.equal(state.reply, 'interrupted');
    assert.equal(state.aim, s.threat);
    assert.equal(state.replyAt, null);
    assert.equal(state.board[pos('E5')], 'white');
    assert.equal(state.threat, null);
    assert.equal(state.turn, s.turn + 1);
    assert.equal(state.bag.length, s.bag.length - 1);
    assert.deepEqual(state.borrow, []);
    // This is a single skipped reply, not a persistent stun.
    assert.equal(G.play(state, pos('A2'), 1).state.reply, 'played');
  }
});

test('a non-lock left at an announced point forces a fresh reply even when it is special', () => {
  for (const type of ['normal', 'gold', 'anchor', 'temp']) {
    const s = fixture();
    put(s, 'A1 B1 C1 D1', 'white');
    put(s, 'A2 B2 C2 D2');
    s.threat = pos('E1');
    s.bag[0] = type;
    const {black, white, state} = G.play(s, s.threat);
    assert.ok(black.diverts && !black.stops);
    assert.equal(state.reply, 'redirected');
    assert.equal(state.aim, s.threat);
    assert.equal(state.replyAt, pos('E2'));
    assert.equal(white.i, state.replyAt);
    assert.equal(state.board[s.threat], type);
    assert.equal(state.defense, 'block');
  }
});

test('clearing a lock immediately releases the target even if the lock was placed right on it', () => {
  for (const row of [1, 2]) {
    const s = fixture();
    put(s, 'A1 B1 C1 D1', 'white');
    put(s, 'E3 E4 E5 E6');
    if (row === 1) put(s, 'E2');
    s.threat = pos('E1');
    s.bag[0] = 'lock';
    const {black, white, state} = G.play(s, pos('E'+row));
    assert.ok(black.removed.includes(black.i));
    assert.ok(!black.stops && !black.diverts);
    assert.equal(state.reply, 'played');
    assert.equal(state.replyAt, s.threat);
    assert.equal(white.i, s.threat);
    assert.equal(state.lastWhite, null);
    assert.ok(state.borrow.includes(state.replyAt));
  }
});

test('diagonal locks, board-edge wrapping and unannounced locks never interrupt white', () => {
  const s = fixture();
  put(s, 'B2 C2 D2 E2', 'white');
  s.bag[0] = 'lock';
  s.threat = pos('A2');
  for (const target of ['G1', 'B1']) {
    const r = G.play(s, pos(target));
    assert.equal(r.state.reply, 'played');
    assert.equal(r.white.i, s.threat);
  }
  s.threat = null;
  const r = G.play(s, pos('A1'));
  assert.equal(r.state.reply, 'played');
  assert.equal(r.white.i, pos('F2'));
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
  assert.equal(lose.state.reply, 'ended');
  assert.equal(lose.state.replyAt, null);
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
  const skipped = G.play(s, 0);
  assert.equal(skipped.white, null);
  assert.equal(skipped.state.over, null);
  assert.equal(skipped.state.reply, 'blocked');
  assert.equal(skipped.state.replyAt, null);
  s.bans[0] = null;
  s.threat = 0;
  const noAlternative = G.play(s, 0);
  assert.ok(noAlternative.black.diverts && !noAlternative.black.stops);
  assert.equal(noAlternative.state.reply, 'blocked');
  assert.equal(noAlternative.state.aim, 0);
  s.bans.fill('black');
  s.bans[0] = null;
  const r = G.play(s, 0);
  assert.equal(r.state.over, 'stuck');
  assert.ok(r.state.bag.length);
});

test('the first five clears alternate skills with board upgrades, each resolving exactly once', () => {
  const all = ['root', 'echo', 'moon', 'slant', 'seal', 'edgewise', 'storm', 'forge'];
  let skills = [];
  for (let n = 1; n <= 7; n++) {
    const s = fixture();
    put(s, 'A2 B2 C2 D2 C4');
    s.clears = n - 1;
    s.skills = skills;
    assert.deepEqual(G.offers(s), []);
    const r = G.play(s, pos('E2')).state;
    assert.equal(r.reward, n <= 5);
    const snapshot = JSON.stringify(r);
    const choices = G.offers(r);
    assert.deepEqual(choices, G.offers(JSON.parse(snapshot)));
    if ([1, 3, 5].includes(n)) {
      assert.equal(choices.length, 3);
      assert.equal(new Set(choices).size, 3);
      assert.ok(choices.every(id => all.includes(id) && !skills.includes(id)));
      assert.equal(G.upgrade(r, 'gold'), null);
      assert.equal(G.upgrade(r, all.find(id => !choices.includes(id))), null);
      const u = G.upgrade(r, choices[0]);
      assert.deepEqual(u.skills, [...skills, choices[0]]);
      assert.equal(u.reward, false);
      assert.equal(u.rng, r.rng);
      assert.deepEqual(u.bag, n === 5 ? [...r.bag, ...Array(4).fill('normal')] : r.bag);
      assert.equal(G.upgrade(u, choices[0]), null);
      skills = u.skills;
    } else if (n <= 4) {
      assert.deepEqual(choices, []);
      assert.equal(G.upgrade(r, 'root'), null);
      assert.equal(G.upgrade(r, 'temp', pos('A2')), null);
      assert.equal(G.upgrade(r, 'edge', 'NE'), null);
      const u = G.upgrade(r, 'temp', pos('C4'));
      assert.equal(u.board[pos('C4')], 'temp');
      assert.equal(G.upgrade(u, 'gold'), null);
      assert.equal(u.reward, false);
      assert.equal(r.board[pos('C4')], 'normal');
      assert.deepEqual(u.skills, skills);
    } else assert.deepEqual(choices, []);
    assert.equal(JSON.stringify(r), snapshot);
  }
});

test('next-draw gold preserves the current hand and works for a nearly empty bag', () => {
  const s = fixture();
  s.reward = true;
  s.clears = 2;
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
    s.clears = 2;
    s.borrow = [2, 3];
    s.aim = pos('A1');
    s.replyAt = s.lastWhite;
    s.reply = 'redirected';
    const u = G.upgrade(s, 'edge', side);
    assert.deepEqual([u.w, u.h], 'WE'.includes(side) ? [8, 7] : [7, 8]);
    const map = i => (Math.floor(i / 7) + Number(side === 'N')) * u.w + i % 7 + Number(side === 'W');
    for (let i = 0; i < 49; i++) {
      assert.equal(u.board[map(i)], s.board[i]);
      assert.equal(u.bans[map(i)], s.bans[i]);
    }
    for (const k of ['lastWhite', 'lastBlack', 'threat', 'aim', 'replyAt']) assert.equal(u[k], map(s[k]));
    assert.equal(u.reply, s.reply);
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
      assert.equal(r.state.peak, Math.max(s.peak, p.points));
      for (const id of s.skills) {
        const hits = Number(p.effects.includes(id));
        assert.equal(r.state.triggers[id] ?? 0, (s.triggers[id] ?? 0) + hits);
      }
      assert.equal(r.state.aim, s.threat);
      assert.equal(r.state.replyAt, r.white?.i ?? null);
      if (r.state.over === 'empty') assert.equal(r.state.reply, 'ended');
      else if (p.stops) {
        assert.equal(p.type, 'lock');
        assert.equal(r.state.reply, 'interrupted');
        assert.equal(r.white, null);
      } else if (!r.white) {
        assert.equal(r.state.reply, 'blocked');
        assert.ok(!r.state.board.some((_, j) => G.legal(r.state, j, 'white')));
      } else if (p.diverts) {
        assert.equal(r.state.reply, 'redirected');
        assert.notEqual(r.white.i, s.threat);
      } else {
        assert.equal(r.state.reply, 'played');
        if (s.threat !== null) assert.equal(r.white.i, s.threat);
      }
      s = r.state;
      // 24 initial stones + 4 at clear 5. Returning at most 60% of each
      // removal bounds total placements by 28 / (1 - 0.6) = 70.
      assert.ok(s.turn <= 70);
      if (s.reward) {
        const offers = G.offers(s);
        s = offers.length ? G.upgrade(s, offers[seed % 3]) :
          G.upgrade(s, 'edge', ['N', 'W', 'E', 'S'][(seed + s.turn) % 4]);
      }
    }
    assert.ok(s.over === 'empty' || s.over === 'stuck');
  }
});

test('curated opening: four legal moves leave a diagonal, gold in slot 1, and a block tutorial', () => {
  let s = G.create(14793, 'casual',3);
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
  assert.deepEqual(G.offers(r.state), ['echo', 'slant', 'forge']);
  for (const id of G.offers(r.state)) {
    const ready = G.upgrade(r.state, id);
    assert.deepEqual(ready.bag.slice(0, 3), ['normal', 'lock', 'normal']);
    assert.equal(ready.bag.length, 21);
    const interrupt = G.play(ready, pos('A1'), 1);
    assert.equal(interrupt.white, null);
    assert.equal(interrupt.state.reply, 'interrupted');
    assert.equal(interrupt.state.threat, pos('G6'));
    assert.equal(interrupt.state.bag.length, 20);
    const redirect = G.play(ready, pos('B1'));
    assert.equal(redirect.state.reply, 'redirected');
    assert.equal(redirect.white.i, pos('G6'));
    assert.equal(redirect.white.cost, 1);
    assert.equal(redirect.state.threat, null);
    assert.equal(redirect.state.bag.length, 19);
  }
});

test('fusion charges one net stone from hand, preserves order and cannot be repeated until a clear', () => {
  const s = fixture();
  s.bag = ['normal', 'anchor', 'normal', 'lock', 'normal', 'normal', 'gold'];
  const copy = JSON.stringify(s);
  for (const type of ['gold', 'lock', 'temp']) {
    const u = G.fuse(s, type);
    assert.deepEqual(u.bag, [type, 'anchor', 'lock', 'normal', 'normal', 'gold']);
    assert.equal(u.turn, s.turn);
    assert.equal(u.rng, s.rng);
    assert.equal(u.fused, true);
    assert.equal(u.fusions, 1);
  }
  assert.equal(JSON.stringify(s), copy);
  for (const bad of ['anchor', 'normal', 'white', '']) assert.equal(G.fuse(s, bad), null);
  for (const patch of [{ reward: true }, { over: 'stuck' }, { demo: true },
    { bag: ['gold', 'normal', 'lock', 'normal'] }]) {
    assert.equal(G.fuse({ ...s, ...patch }, 'gold'), null);
  }
  assert.deepEqual(G.fuse({ ...s, bag: ['normal', 'normal'] }, 'lock').bag, ['lock']);
  const ready = fixture();
  ready.bans.fill('white');
  put(ready, 'A1 B1 C1');
  const u = G.play(G.fuse(ready, 'temp'), pos('D1')).state;
  assert.equal(G.fuse(u, 'gold'), null);
  const r = G.play(u, pos('E1')).state;
  assert.equal(r.board[pos('D1')], 'normal');
  assert.equal(r.fused, false);
  const again = G.fuse(G.upgrade(r, G.offers(r)[0]), 'gold');
  assert.equal(again.fusions, 2);
});

test('two crossing diagonals award each flat bonus only once, before gold', () => {
  const s = fixture();
  s.skills = ['root', 'slant', 'edgewise'];
  put(s, 'A1 B2 C3 E5 G1 F2 E3 C5');
  put(s, 'B2', 'temp');
  put(s, 'C5', 'anchor');
  s.bag[0] = 'gold';
  const r = G.play(s, pos('D4'));
  assert.deepEqual(r.black.effects, s.skills);
  assert.equal(r.black.points, (2 * 100 + 100 + 120 + 80) * 2);
  assert.equal(r.state.clears, 1);
  assert.equal(r.state.lines, 2);
  assert.equal(r.black.removed.length, 7);
  assert.deepEqual(r.state.triggers, { root: 1, slant: 1, edgewise: 1 });
  assert.deepEqual(s.triggers, {});
});

test('echo leaves only an ordinary pivot behind, changing returns and redirecting white', () => {
  const s = G.demo();
  s.demo = false;
  s.skills = ['echo'];
  const m = G.play(s, pos('F6'));
  assert.ok(!m.black.stops && m.black.diverts);
  assert.equal(m.black.points, 200);
  assert.equal(m.state.reply, 'redirected');
  assert.notEqual(m.white.i, s.threat);
  assert.equal(m.black.removed.length, 4);
  assert.equal(m.black.returned, 2);
  assert.equal(m.state.lastBlack, pos('F6'));
  assert.equal(m.state.board[pos('F6')], 'normal');
  const gold = G.play(s, pos('F6'), 1);
  assert.equal(gold.white.i, pos('F6'));
  assert.deepEqual(gold.black.effects, []);
  assert.deepEqual(G.preview(s, pos('D3')).effects, []);
});

test('moon grants ×2 for an unprepared opening but only for a scoring move on a freed point', () => {
  const s = G.play(G.demo(), pos('F6')).state;
  s.demo = false;
  s.skills = ['moon'];
  const p = G.preview(s, pos('D4'));
  assert.equal(p.strict, false);
  assert.equal(p.borrow, true);
  assert.equal(p.borrowFactor, 2);
  assert.equal(p.points, 400);
  assert.deepEqual(p.effects, ['moon']);
  assert.equal(G.preview(s, pos('C3')).borrow, false);
  assert.equal(G.preview({ ...s, borrow: [] }, pos('D4')).points, 200);
});

test('strict moon, gold and storm multiply seal points; storm uses stock before the move', () => {
  const s = G.play(G.demo(), pos('D3')).state;
  s.demo = false;
  s.skills = ['moon', 'seal', 'storm'];
  put(s, 'C4', 'lock');
  s.bag.length = 9;
  const p = G.preview(s, pos('D4'));
  assert.equal(p.borrowFactor, 3);
  assert.equal(p.strict, true);
  assert.equal(p.points, (200 + 140) * 2 * 3);
  s.bag.length = 8;
  const r = G.play(s, pos('D4'));
  assert.equal(r.black.points, p.points * 2);
  assert.equal(r.state.peak, r.black.points);
  assert.deepEqual(r.black.effects, s.skills);
});

test('forge changes one refund to gold at the next draw, only when a refund exists', () => {
  const s = fixture();
  s.skills = ['forge'];
  put(s, 'A1 B1 C1 D1');
  s.bag = ['normal', 'lock', 'temp', 'normal', 'anchor'];
  const r = G.play(s, pos('E1'));
  assert.deepEqual(r.state.bag, ['lock', 'temp', 'normal', 'gold', 'anchor', 'normal', 'normal']);
  assert.deepEqual(r.black.effects, ['forge']);
  s.bag = ['normal'];
  assert.deepEqual(G.play(s, pos('E1')).state.bag, ['gold', 'normal', 'normal']);
  put(s, 'A1 B1', 'temp');
  put(s, 'C1 D1', 'anchor');
  const end = G.play(s, pos('E1'));
  assert.equal(end.state.over, 'empty');
  assert.equal(end.state.reward, false);
  assert.deepEqual(end.black.effects, []);
});

test('v0.1 JSON snapshots can continue, fuse and acquire new skills without backfilling rewards', () => {
  const s = fixture();
  for (const k of ['skills', 'fused', 'fusions', 'triggers', 'peak']) delete s[k];
  s.clears = 2;
  s.upgrades = ['gold'];
  s.score = 300;
  s.reward = true;
  const upgraded = G.upgrade(s, 'edge', 'E');
  assert.equal(G.fuse(upgraded, 'lock').fusions, 1);
  put(upgraded, 'A1 B1 C1 D1');
  const r = G.play(upgraded, pos('E1', 8)).state;
  assert.equal(r.score, 400);
  assert.equal(r.peak, 100);
  const u = G.upgrade(r, G.offers(r)[0]);
  assert.equal(u.skills.length, 1);
  assert.deepEqual(u.upgrades, ['gold', 'edge']);
});

test('the tutorial can reach all five choices, combine skills and replenish after fusion', () => {
  let s = G.create(14793, 'casual',3);
  const payouts = [];
  function move(cell, slot = 0) {
    const r = G.play(s, pos(cell), slot);
    assert.ok(r, 'Expected a legal move at ' + cell);
    if (r.black.points) payouts.push(r.black.points);
    s = r.state;
  }
  function playToChoice(sequence, id) {
    for (const cell of sequence.split(' ')) move(cell);
    assert.equal(s.reward, true);
    s = G.upgrade(JSON.parse(JSON.stringify(s)), id);
    assert.ok(s, 'Expected choice ' + id);
  }
  move('D4', 1);
  move('E3');
  move('C5');
  move('F2');
  move('B6', 1);
  s = G.upgrade(s, 'echo');
  s = G.fuse(s, 'gold');
  assert.equal(s.bag.length, 20);
  playToChoice('C3 B2 A1 B1 C1 D1 E1', 'gold');
  playToChoice('A1 D2 B4 C2 A2 E2', 'edgewise');
  playToChoice('B2 C2 F2', 'gold');
  playToChoice('B2 C2 A5', 'moon');
  assert.deepEqual(payouts, [200, 400, 400, 200, 560]);
  assert.deepEqual(s.skills, ['echo', 'edgewise', 'moon']);
  assert.deepEqual(s.triggers, {echo: 4, edgewise: 1});
  assert.equal(s.score, 1760);
  assert.equal(s.peak, 560);
  assert.equal(s.turn, 24);
  assert.equal(s.bag.length, 6);
  assert.equal(s.fusions, 1);
  assert.equal(s.reward, false);
});
