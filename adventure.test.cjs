'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');

const copy = x => JSON.parse(JSON.stringify(x));
const at = (s, coord) => (Number(coord.slice(1)) - 1) * s.w + coord.charCodeAt(0) - 65;
function put(s, coords, type = 'normal') {
  for (const coord of coords.split(' ')) s.board[at(s, coord)] = type;
}

// Isolate a single settlement from the opening draw, terrain and white play.
// Tests that need a real white reply explicitly remove the white bans.
function setup(skills = [], clears = 0) {
  const s = G.adventure(123);
  s.bans.fill('white');
  s.terrain.fill(null);
  s.bag.fill('normal');
  s.skills = skills;
  s.clears = s.lines = clears;
  while (G.target(s) <= clears) s.stage++;
  s.level = clears >= 10 ? 'expert' : 'standard';
  return s;
}

function move(s, coord) {
  const original = copy(s);
  const i = at(s, coord);
  const p = G.preview(s, i);
  const r = G.play(s, i);
  assert.ok(r, 'Expected playable ' + coord);
  assert.deepEqual(s, original, 'The original state must remain usable for undo');
  assert.deepEqual(r.black, p);
  assert.deepEqual(G.play(original, i), r, 'JSON restore must replay the same turn');
  return r;
}

test('starters share a seeded board and trade ordinary stones for one extra anchor or two gold/lock stones', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const base = G.adventure(seed);
    assert.equal(base.adventure, true);
    assert.equal(base.starter, 'plain');
    assert.equal(base.stage, 0);
    assert.equal(base.level, 'standard');
    assert.equal(G.adventure(seed,'plain',26).level, 'casual');
    assert.deepEqual(base, G.adventure(seed, 'plain'));
    assert.deepEqual(base, G.adventure(seed, 'unknown'));
    assert.deepEqual(base.bag.slice().sort(), G.create(seed).bag.slice().sort());
    for (const starter of ['gold', 'lock', 'anchor']) {
      const s = G.adventure(seed, starter);
      const counts = type => s.bag.filter(value => value === type).length;
      assert.equal(s.starter, starter);
      assert.equal(s.bag.length, 24);
      assert.equal(s.bag[0], starter);
      const extra = starter === 'anchor' ? 1 : 2;
      assert.equal(counts('normal'), 18 - extra);
      assert.equal(counts(starter), 2 + extra);
      assert.deepEqual(s.bans, base.bans);
      assert.deepEqual(s.terrain, base.terrain);
    }
  }
});

test('stages count scoring turns, increase white difficulty and continue beyond the fifth goal', () => {
  const stages = [3, 6, 10, 15, 21, 23, 26, 35, 42];
  const grants = [3, 4, 4, 4, 4, 4, 4, 2, 2];
  for (let n = 1; n <= 42; n++) {
    const s = setup([], n - 1);
    const goal = stages[s.stage];
    const grant = G.supply(s);
    assert.equal(G.target(s), goal);
    assert.equal(grant, grants[s.stage]);
    put(s, 'A1 B1 C1 D1');
    const {state:u} = move(s, 'E1');
    assert.equal(u.clears, n);
    assert.equal(u.stage, s.stage + Number(n === goal));
    assert.equal(u.level, n >= 10 ? 'expert' : 'standard');
    assert.equal(u.event.stage, n === goal ? grant : 0);
    const loss = n > 28 ? 3 : n > 21 ? 2 : n > 15 ? 1 : 0;
    assert.equal(G.decay(s), loss);
    assert.equal(u.bag.length, 24 - 1 + 3 - loss + u.event.stage + Number(n===28) + Number(n===10 || n===15));
    assert.equal(u.w + u.h, n === 6 || n === 10 ? 15 : 14);
  }
  assert.equal(G.supply(setup([], 200)), 1);
});

test('the new supply cap changes only new journey stock, not existing draws or endless rewards', () => {
  assert.equal(G.adventure(1).rulesVersion, 31);
  for (const [clear, legacy] of [[10,5],[15,6],[21,7],[28,6]]) {
    const s = setup([], clear - 1);
    if(clear===28) Object.assign(s,{rulesVersion:23,stage:5});
    s.bag = ['normal', 'gold', 'anchor', 'normal', 'lock'];
    put(s, 'A1 B1 C1 D1');
    const amount = clear === 28 ? 6 : 4;
    const now = move(s, 'E1').state;
    assert.equal(now.event.stage, amount);
    assert.deepEqual(move({...s, daily:'2026-12-17'}, 'E1').state.bag, now.bag);
    assert.equal(G.supply({...s, rulesVersion:undefined}), legacy);
    for (const rulesVersion of [2, 16, 17, 18]) {
      const old = move({...s, rulesVersion}, 'E1').state;
      assert.equal(old.event.stage, legacy);
      assert.deepEqual(old.bag, move({...s,rulesVersion:clear===28?23:29}, 'E1').state.bag.concat(Array(legacy-amount).fill('normal')));
      assert.equal(old.rng, now.rng);
    }
    for (const patch of [{demo:true},{intro:true},{adventure:false}])
      assert.equal(G.supply({...s,...patch}), legacy);
  }
});

test('late decay only takes actual returns and caps even stacked bonuses in endless play', () => {
  const s = setup(['heal', 'forge', 'patience', 'cross', 'spring'], 29);
  put(s, 'A3 B3 D3 E3 C1 C2 C4 C5');
  s.dry = 6;
  s.terrain[at(s, 'B3')] = s.terrain[at(s, 'D3')] = 'spring';
  const {black} = move(s, 'C3');
  assert.equal(black.removed.length, 9);
  // 6 from heal + 2 tiles + 2 patience + 3 cross + 1 spring + 1 late spring/HEAL.
  assert.equal(black.returned, 8);
  assert.equal(black.decay, 15 - 8);
  const small = setup(['forge'], 28);
  put(small, 'A1 B1 C1', 'anchor');
  put(small, 'D1');
  const result = move(small, 'E1').black;
  assert.equal(result.decay, 1);
  assert.equal(result.returned, 0);
  assert.ok(!result.effects.includes('forge'));
  assert.equal(G.preview(small, at(small, 'G7')).decay, 0);
  assert.equal(G.decay({...G.create(1), clears:100}), 0);
});

test('six distinct skill choices alternate with two early upgrades; no legacy bonus at clear five', () => {
  const milestones = [1, 3, 5, 7, 12, 18];
  assert.deepEqual(G.journeyMilestones, milestones);
  const known = [...G.skills, ...G.resources];
  const learned = [];
  for (let n = 1; n <= 22; n++) {
    const s = setup(learned.slice(), n - 1);
    put(s, 'A1 B1 C1 D1');
    const {state:u} = move(s, 'E1');
    const options = G.offers(u);
    assert.equal(u.reward, milestones.includes(n) || n === 2 || n === 4 || (n===21 && !!require('./schools.js').recastOptions({...u,reward:true}).swap));
    if (milestones.includes(n)) {
      assert.equal(new Set(options).size, 3);
      assert.deepEqual(options, G.offers(copy(u)));
      assert.ok(options.every(id => known.includes(id) && !learned.includes(id)));
      assert.equal(G.play(u, 10), null);
      assert.equal(G.fuse(u, 'lock'), null);
      assert.equal(G.upgrade(u, 'gold'), null);
      const v = G.upgrade(u, options[0]);
      learned.push(options[0]);
      assert.deepEqual(v.skills, learned);
      assert.deepEqual(v.bag, u.bag);
      assert.equal(v.reward, false);
      assert.equal(G.upgrade(v, options[1]), null);
    } else {
      assert.deepEqual(options, []);
      if (u.reward && n===21) {
        assert.equal(G.upgrade(u,'keep').reward,false);
        assert.equal(G.upgrade(u,'gold'),null);
      } else if (u.reward) {
        assert.equal(G.upgrade(u, 'heal'), null);
        assert.ok(G.upgrade(u, 'gold'));
      }
    }
  }
  assert.equal(learned.length, 6);
});

test('a final move with zero removals can earn supplies and does not spend a revival', () => {
  const s = setup(['revive'], 2);
  put(s, 'A1 B1 C1 D1', 'anchor');
  s.bag = ['temp'];
  const {state:u, black} = move(s, 'E1');
  assert.equal(black.removed.length, 0);
  assert.equal(black.returned, 0);
  assert.equal(u.bag.length, 3);
  assert.equal(u.revived, false);
  assert.equal(u.over, null);
  assert.equal(u.reward, true);
  assert.equal(u.stage, 1);
  const v = G.upgrade(u, G.offers(u)[0]);
  const later = move(v, 'F2').state;
  assert.equal(later.event.stage, 0);
  assert.equal(later.stage, 1);
});

test('revival is a one-time emergency supply, not a way out of a full board', () => {
  const s = setup(['revive']);
  s.bag = ['normal'];
  const u = move(s, 'A1').state;
  assert.equal(u.revived, true);
  assert.equal(u.bag.length, 4);
  assert.equal(u.event.revive, 4);
  assert.equal(u.triggers.revive, 1);
  assert.equal(u.over, null);
  u.bag = ['normal'];
  const v = move(u, 'B1').state;
  assert.equal(v.over, 'empty');
  assert.equal(v.event.revive, 0);
  assert.equal(v.triggers.revive, 1);
  const stuck = setup(['revive']);
  stuck.bans.fill('black');
  stuck.bans[0] = null;
  assert.equal(move(stuck, 'A1').state.over, 'stuck');
});

test('heal counts actual removals, wager boosts greed once and cannot make a negative return', () => {
  const s = setup(['heal', 'greed', 'forge', 'storm']);
  put(s, 'A1 B1 C1 D1');
  put(s, 'B1', 'anchor');
  s.bag = ['gold', 'normal'];
  assert.equal(move({...s,rulesVersion:19},'E1').black.points,100 * 2 * 2 * 2);
  const {state:u, black} = move(s, 'E1');
  assert.deepEqual(black.duets, ['wager']);
  assert.equal(black.duetBonus,180);
  assert.equal(move({...s,rulesVersion:25},'E1').black.points,100 * 2 * 2 * 3 + 180);
  assert.equal(black.points, 100 * 2 * 2 * 4 + 180);
  assert.equal(black.removed.length, 4);
  assert.equal(black.returned, 2);
  assert.deepEqual(u.bag, ['normal', 'gold', 'normal']);
  put(s, 'A1 C1 D1', 'anchor');
  const poor = move(s, 'E1');
  assert.equal(poor.black.returned, 0);
  assert.equal(poor.black.effects.includes('forge'), false);
  assert.deepEqual(poor.state.bag, ['normal']);
});

test('spring pays every third scoring turn; a crossing grants cross and stage only once', () => {
  const s = setup(['cross', 'spring'], 2);
  put(s, 'A3 B3 D3 E3 C1 C2 C4 C5');
  const {state:u, black} = move(s, 'C3');
  assert.equal(black.lines.length, 2);
  assert.equal(black.removed.length, 9);
  assert.equal(black.returned, 5 + 1 + 3);
  assert.equal(u.clears, 3);
  assert.equal(u.lines, 4);
  assert.equal(u.stage, 1);
  assert.equal(u.triggers.cross, 1);
  assert.equal(u.triggers.spring, 1);
  assert.equal(u.bag.length, 24 - 1 + 9 + 3);
  const before = setup(['cross', 'spring'], 1);
  put(before, 'A3 B3 D3 E3');
  assert.equal(move(before, 'C3').black.returned, 3);
});

test('patience activates after six consecutive misses and resets on scoring', () => {
  let s = setup(['patience']);
  put(s, 'A1 B1 C1 D1');
  for (const c of ['A7', 'C7', 'E7', 'G7', 'B5']) s = move(s, c).state;
  assert.equal(s.dry, 5);
  assert.equal(G.preview(s, at(s, 'E1')).returned, 3);
  s = move(s, 'F5').state;
  const {state:u, black} = move(s, 'E1');
  assert.equal(black.returned, 5);
  assert.equal(u.dry, 0);
  assert.equal(u.triggers.patience, 1);
});

test('wind prevents white penalties without creating new stones', () => {
  let s = setup(['wind']);
  s.bans.fill(null);
  for (const c of ['A1', 'B1', 'C1']) {
    put(s, 'A7 B7 C7 D7', 'white');
    s.threat = at(s, 'E7');
    const {state:u, white} = move(s, c);
    assert.equal(white.cost, 0);
    assert.equal(white.bonus, 0);
    assert.equal(white.wind, true);
    assert.equal(u.windCount, s.windCount + 1);
    assert.equal(u.bag.length, s.bag.length - 1);
    assert.equal(u.borrow.length, 5);
    s = u;
  }
  put(s, 'A7 B7 C7 D7', 'white');
  s.threat = at(s, 'E7');
  const redirect = move(s, 'E7');
  assert.equal(redirect.state.reply, 'redirected');
  assert.equal(redirect.white.lines.length, 0);
  assert.equal(redirect.state.windCount, s.windCount);
  s.bag[0] = 'lock';
  const skip = move(s, 'E7');
  assert.equal(skip.state.reply, 'interrupted');
  assert.equal(skip.white, null);
  assert.equal(skip.state.windCount, s.windCount);
});

test('terrain is legal and varied on a seeded board, and is consumed by a black line only', () => {
  const layouts = new Set();
  for (let seed = 0; seed < 12; seed++) {
    const s = G.adventure(seed);
    assert.equal(s.terrain.length, s.board.length);
    assert.equal(s.terrain.filter(t => t === 'gold').length, 2);
    assert.equal(s.terrain.filter(t => t === 'spring').length, 2);
    for (const [i, tile] of s.terrain.entries()) {
      if (tile) assert.equal(s.bans[i], null);
    }
    layouts.add(JSON.stringify(s.terrain));
  }
  assert.ok(layouts.size > 1);

  const s = setup();
  s.bans.fill(null);
  s.terrain[at(s, 'C1')] = 'gold';
  s.terrain[at(s, 'A7')] = 'spring';
  put(s, 'A7 B7 C7 D7', 'white');
  s.threat = at(s, 'E7');
  const {state:u, black, white} = move(s, 'C1');
  assert.equal(white.lines.length, 1);
  assert.equal(black.points, 0);
  assert.equal(black.returned, 0);
  assert.deepEqual(u.terrain, s.terrain);
});

test('a terrain tile at an intersection pays once, even when the pivot stays on the board', () => {
  const s = setup(['echo']);
  put(s, 'A3 B3 D3 E3 C1 C2 C4 C5');
  put(s, 'A3', 'gold');
  s.terrain[at(s, 'C3')] = 'gold';
  s.terrain[at(s, 'D3')] = 'spring';
  s.terrain[at(s, 'F4')] = 'spring';
  const {black, state:u} = move(s, 'C3');
  assert.deepEqual(black.tiles, {gold:1, spring:1});
  assert.equal(black.flat, 100 + 100);
  assert.equal(black.points, (2 * 100 + 100 + 100) * 2);
  assert.equal(black.returned, Math.floor(8 * 0.6) + 1);
  assert.equal(u.board[at(u, 'C3')], 'normal');
  assert.equal(u.terrain[at(u, 'C3')], null);
  assert.equal(u.terrain[at(u, 'D3')], null);
  assert.equal(u.terrain[at(u, 'F4')], 'spring');
});

test('new terrain only fills missing tiles on open points when a stage is reached', () => {
  const s = setup([], 2);
  s.bans.fill(null);
  s.bans[at(s, 'A7')] = 'black';
  s.bans[at(s, 'G7')] = 'white';
  put(s, 'A3 B3 D3 E3 F5');
  s.terrain[at(s, 'F5')] = 'spring';
  s.terrain[at(s, 'D3')] = 'gold';
  const u = move(s, 'C3').state;
  assert.equal(u.terrain[at(u, 'F5')], 'spring');
  assert.equal(u.terrain.filter(t => t === 'gold').length, 2);
  assert.equal(u.terrain.filter(t => t === 'spring').length, 2);
  for (const [i, tile] of u.terrain.entries()) {
    if (!tile || i === at(u, 'F5')) continue;
    assert.equal(u.bans[i], null);
    assert.equal(u.board[i], null);
  }
});

test('manual expansion remaps terrain and a promised white move, grants land once, and respects 9×9', () => {
  for (const side of ['N', 'S', 'W', 'E']) {
    const s = setup(['land'], 2);
    s.bans.fill(null);
    s.reward = true;
    put(s, 'A2 B2 C2 D2', 'white');
    s.threat = at(s, 'E2');
    s.terrain[at(s, 'C3')] = 'gold';
    s.terrain[at(s, 'D4')] = 'spring';
    const before = copy(s);
    const u = G.upgrade(s, 'edge', side);
    assert.deepEqual(s, before);
    assert.equal(u.bag.length, 26);
    assert.equal(u.event.land, 2);
    assert.equal(u.triggers.land, 1);
    assert.equal(u.terrain.length, u.board.length);
    const remap = i => (Math.floor(i / 7) + Number(side === 'N')) * u.w + i % 7 + Number(side === 'W');
    s.terrain.forEach((tile, i) => assert.equal(u.terrain[remap(i)], tile));
    assert.equal(u.threat, remap(s.threat));
    const redirected = G.play(u, u.threat);
    assert.equal(redirected.state.reply, 'redirected');
    assert.notEqual(redirected.white.i, u.threat);
    assert.equal(G.upgrade(u, 'edge', side), null);
    const v = G.upgrade({...u, reward:true, clears:4}, 'edge', side);
    assert.equal(G.canExpand(v, side), false);
    assert.equal(G.upgrade({...v, reward:true}, 'edge', side), null);
  }
});

test('automatic expansion preserves white settlement positions, borrow points and updated forecasts', () => {
  const s = setup(['land'], 5);
  s.bans.fill(null);
  put(s, 'A1 B1 C1 D1');
  put(s, 'A7 B7 C7 D7 A6 B6 C6 D6', 'white');
  s.threat = at(s, 'E7');
  const {state:u, white, beforeExpand} = move(s, 'E1');
  assert.equal(white.i, s.threat);
  assert.deepEqual(white.removed, [42, 43, 44, 45, 46]);
  assert.equal(beforeExpand.w, 7);
  assert.equal(beforeExpand.h, 7);
  assert.equal(beforeExpand.replyAt, white.i);
  assert.equal(beforeExpand.aim, s.threat);
  assert.equal(u.replyAt, at(u, 'E7'));
  assert.equal(u.aim, at(u, 'E7'));
  assert.equal(u.w, 8);
  assert.equal(u.h, 7);
  assert.equal(u.event.edge, 'E');
  assert.equal(u.event.land, 2);
  assert.equal(u.triggers.land, 1);
  assert.equal(u.bag.length, 24 - 1 + 3 - 1 + 4 + 2);
  assert.deepEqual(u.borrow, [48, 49, 50, 51, 52]);
  assert.equal(u.threat, at(u, 'E6'));
  assert.ok(G.threatLines(u).length);
  const r = move(u, 'E6');
  assert.equal(r.state.reply, 'redirected');
  assert.equal(r.state.aim, u.threat);
  assert.notEqual(r.white.i, u.threat);
  assert.equal(r.state.event.land, 0);
  assert.equal(r.state.event.stage, 0);
});

test('manual and automatic growth share the limit, including a board with no open cells', () => {
  let s = setup([], 2);
  for (const count of [2, 4]) s = G.upgrade({...s, reward:true, clears:count}, 'edge', 'E');
  assert.equal(s.w, 9);
  assert.equal(G.canExpand(s, 'W'), false);
  assert.equal(G.canExpand(s, 'S'), true);
  s.clears = 5;
  s.stage = 1;
  s.level = 'standard';
  s.board.fill('anchor');
  s.board[0] = null;
  s.bag[0] = 'anchor';
  const u = move(s, 'A1').state;
  assert.equal(u.over, null);
  assert.deepEqual([u.w, u.h], [9, 8]);
  assert.ok(u.board.some((_, i) => G.legal(u, i)));
  const v = move({...u, stage:2, clears:9}, 'A8').state;
  assert.deepEqual([v.w, v.h], [9, 9]);
  for (const side of ['N', 'S', 'W', 'E']) assert.equal(G.canExpand(v, side), false);
});

const sustain = id => G.resources.includes(id) && id !== 'greed';
test('each skill draft includes sustain and two scoring choices, no obsolete expansion skill', () => {
  for (let seed = 1; seed <= 32; seed++) {
    let s = G.adventure(seed);
    for (const n of G.journeyMilestones) {
      s = {...s, clears:n, reward:true};
      const options = G.offers(s);
      const resources = options.filter(sustain);
      assert.equal(resources.length, 1);
      assert.equal(new Set(options).size, 3);
      if (n === 1) assert.ok(['heal', 'land', 'spring', 'revive'].includes(resources[0]));
      if (n >= 10) assert.ok(!options.includes('land'));
      s = G.upgrade(s, resources[0]);
    }
    assert.equal(new Set(s.skills).size, 6);
  }
});

// These seeds previously built up an ever larger bag on the same board.
// A safety limit here guards against regressions, it is not a game rule.
test('sustain combinations resolve without runaway inventory and replay after each checkpoint', () => {
  for (const [seed, starter] of [[40, 'plain'], [21, 'anchor'], [53, 'anchor'], [81, 'anchor']]) {
    let s = G.adventure(seed, starter);
    while (!s.over) {
      assert.ok(s.turn < 500, 'Check for a resource loop in seed ' + seed);
      const p = s.board.map((_, i) => G.preview(s, i)).filter(Boolean)
        .sort((a,b) => b.points - a.points || b.length - a.length)[0];
      assert.ok(p, 'Live board must have a legal move');
      const r = G.play(s, p.i);
      const u = r.state;
      assert.deepEqual(G.play(copy(s), p.i), r);
      assert.deepEqual(r.black, p);
      assert.equal(u.score, s.score + p.points);
      assert.equal(u.clears, s.clears + Number(p.lines.length > 0));
      assert.equal(u.stage, s.stage + Number(u.clears === G.target(s)));
      const {stage, land, revive} = u.event;
      assert.equal(u.bag.length, s.bag.length + p.net + stage + land + revive + Number(!!u.event.anchor)
        + (r.white?.bonus ?? 0) - (r.white?.cost ?? 0));
      assert.equal(u.w * u.h, u.terrain.length);
      if (u.threat !== null) {
        assert.ok(G.legal(u, u.threat, 'white'));
        assert.ok(G.threatLines(u).length);
      }
      s = u;
      if (s.reward) {
        const skills = G.offers(s);
        const choice = skills.length ? [skills.find(sustain) ?? skills[0]] :
          ['edge', s.w <= s.h ? 'W' : 'N'];
        const next = G.upgrade(s, ...choice);
        assert.ok(next && !next.reward);
        assert.deepEqual(next, G.upgrade(copy(s), ...choice));
        s = next;
      }
    }
    assert.ok(s.over === 'empty' || s.over === 'stuck');
    assert.equal(s.reward, false);
    assert.equal(G.play(s, 0), null);
  }
});

for (const version of ['v1.10','v1.27','v1.31']) test('seed 24 walkthrough interrupts C6 before a Greed clear and automatic expansion, '+version, () => {
  const legacy=version==='v1.10', natural=version==='v1.31';
  let s = G.adventure(24, 'plain', legacy ? 19 : natural ? 24 : 23);
  for (const [coords, points, choice, trace=0, spirit=0, omen=0, wood=0] of [
    ['D3 E3 D4 D5 D2 D1', 200, 'echo'],
    ['D2 C1 F4 F2 F3 F6 F5', 600, 'gold'],
    ['G5 E2 F4', 625, 'heal',500,210],
    ['D2 C2 B2', 650, 'gold',300,0,0,90],
    ['D3 F3', 275, 'greed',300,0,75,90],
    ['D7 D5 D6 D4', natural?1800:1200, null],
  ]) {
    const before = s.score;
    for (const coord of coords.split(' ')) {
      const {state,black}=move(s,coord);
      if (black.points && !legacy) {
        assert.deepEqual([black.traceBonus,black.spiritBonus,black.omenBonus],[trace,spirit,omen]);
        // The normal Echo + Heal pair forms Wood even without Root.
        assert.deepEqual(black.schoolHit,natural && wood ? {id:'wood',level:2,value:wood} : undefined);
        assert.equal(black.points-black.extra,points);
      }
      s = state;
      if (s.turn === 24) {
        assert.equal(s.board[at(s, 'D6')], 'lock');
        assert.equal(s.aim, at(s, 'C6'));
        assert.equal(s.reply, 'interrupted');
        assert.equal(s.replyAt, null);
        assert.equal(s.threat, at(s, 'C1'));
      }
    }
    assert.equal(s.score - before, points + (legacy ? 0 : trace+spirit+omen) + (natural?wood+(s.turn===21?250:0):0));
    if (choice) s = G.upgrade(copy(s),choice,undefined,version==='v1.27'?false:undefined);
  }
  assert.deepEqual([s.turn,s.score,s.peak,s.clears,s.bag.length,s.w,s.h,s.level],
    [25,legacy?3550:natural?5965:4935,legacy?1200:natural?1800:1335,6,14,8,7,'standard']);
  assert.equal(s.bestStreak, 4);
  assert.equal(s.replyAt, at(s, 'C1'));
});
