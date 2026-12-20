'use strict';
// node scripts/bag-balance.cjs [seed count=100] [first seed=1]
// POLICY=score|survival|chain|all, JSON=1 for machine-readable results.
// Same plain starter, seeds and strategies. Each version plays to completion.
const assert = require('node:assert/strict');
const G = require('../engine.js');
const Schools = require('../schools.js');
const {select, upgrade} = require('./adventure.cjs');
const {choose} = require('./balance.cjs');
const count = Number(process.argv[2] ?? 100), first = Number(process.argv[3] ?? 1);
assert(Number.isSafeInteger(count) && count > 0 && Number.isSafeInteger(first) &&
  first >= 0 && first + count <= 2 ** 32, 'Invalid seed range');
const policies = ['score', 'survival', 'chain'];
const policy = process.env.POLICY || 'all';
assert(policy === 'all' || policies.includes(policy), 'Unknown policy');

// Keep the score and survival baselines. Chain seeks a forced finish and
// prioritizes school/duet activations to start a four-turn relay window.
function pick(s, route) {
  if (route !== 'chain') return select(s, route === 'survival');
  const move = choose(G, s, undefined, true, (p, v) => {
    if (!p.points) return v;
    const arm = (s.relays || 0) < 2 && !s.relayLeft && (p.schoolHit || p.duets.length);
    return v + (arm ? 1e12 : 0);
  });
  return {s, move};
}

function draft(s, route) {
  if (route === 'chain' && Schools.can(s, 'wood')) return G.upgrade(s, 'school', 'wood');
  return upgrade(s, route === 'survival');
}

// Inspect only the visible hand at the start of each decision. Remove the
// multiset of carried specials to avoid counting saved pieces more than once.
// Survival may fuse two normals and immediately spend the crafted lock. In
// that case all previously visible specials carry over, and the crafted lock
// itself is never counted as an incoming draw.
function play(seed, route, version, windows) {
  let state = G.adventure(seed, 'plain', version);
  assert.equal(state.rulesVersion, version);
  const opening = new Set();
  let kept = [], gap = 0, plain = 0, longestGap = 0, longestPlain = 0, fresh = 0;
  while (!state.over) {
    assert(state.turn < 300, 'Unfinished run ' + [seed, route, version]);
    const hand = state.bag.slice(0, 3);
    const specials = hand.filter(t => t !== 'normal');
    if (state.turn < 10) for (const t of specials) opening.add(t);
    const incoming = specials.slice();
    for (const t of kept) {
      const i = incoming.indexOf(t);
      if (i >= 0) incoming.splice(i, 1);
    }
    const full = hand.length === 3;
    const threePlain = full && !specials.length;
    fresh += incoming.length;
    gap = incoming.length ? 0 : gap + 1;
    plain = threePlain ? plain + 1 : 0;
    longestGap = Math.max(longestGap, gap);
    longestPlain = Math.max(longestPlain, plain);
    const start = 10 * Math.floor(state.turn / 10) + 1;
    const w = windows[start] ??= {games:0, turns:0, full:0, visible:0, any:0,
      fresh:0, triple:0, plain:0, dry10:0};
    if (state.turn + 1 === start) w.games++;
    w.turns++;
    w.full += Number(full);
    w.visible += specials.length;
    w.any += Number(specials.length > 0);
    w.fresh += incoming.length;
    w.triple += Number(specials.length === 3);
    w.plain += Number(threePlain);
    w.dry10 += Number(gap >= 10);

    const {s, move} = pick(state, route);
    if (s !== state) {
      assert.equal(move.slot, 0);
      assert.equal(s.bag[0], 'lock');
      kept = specials;
    } else {
      kept = hand.filter((t, i) => i !== move.slot && t !== 'normal');
    }
    const {state:next} = G.play(s, move.i, move.slot);
    assert.equal(next.score - s.score, move.points, 'Preview mismatch, seed ' + seed);
    assert.equal(next.turn, state.turn + 1);
    state = next.reward ? draft(next, route) : next;
    assert(state && !state.reward, 'Unresolved reward, seed ' + seed);
  }
  return {score:state.score, turns:state.turn, clears:state.clears, peak:state.peak,
    streak:state.bestStreak, relays:state.relays || 0, fresh, longestGap, longestPlain,
    seenAll:['gold','lock','anchor'].every(t => opening.has(t))};
}

const round = n => +n.toFixed(2);
const pct = (n, d) => d ? round(100 * n / d) : null;
function report(rows) {
  const mean = k => round(rows.reduce((sum, r) => sum + r[k], 0) / rows.length);
  const rate = fn => pct(rows.filter(fn).length, rows.length);
  function quantile(k, q) {
    const values = rows.map(r => r[k]).sort((a,b) => a - b);
    const i = q * (values.length - 1), a = values[Math.floor(i)];
    return round(a + (values[Math.ceil(i)] - a) * (i % 1));
  }
  return {score:mean('score'), score50:quantile('score', .5), peak:mean('peak'),
    turns:mean('turns'), clears:mean('clears'), endlessPct:rate(r => r.clears >= 21),
    streak:mean('streak'), relayPct:rate(r => r.relays > 0), twoRelaysPct:rate(r => r.relays === 2),
    allBy10Pct:rate(r => r.seenAll), fresh:mean('fresh'), gap50:quantile('longestGap', .5), gap90:quantile('longestGap', .9),
    gap10Pct:rate(r => r.longestGap >= 10), plain5Pct:rate(r => r.longestPlain >= 5)};
}

const outcomes = {}, hands = {};
for (const route of policy === 'all' ? policies : [policy]) {
  for (const version of [24, 25]) {
    const windows = {}, name = route + '/v' + version;
    const rows = Array.from({length:count}, (_, i) => play(first + i, route, version, windows));
    outcomes[name] = report(rows);
    for (const [start, w] of Object.entries(windows)) {
      hands[name + '/' + start + '-' + (+start + 9)] = {
        games:w.games, turns:w.turns, full:w.full, visible:round(w.visible / w.turns),
        anyPct:pct(w.any, w.turns), freshPer10:round(10 * w.fresh / w.turns),
        triplePct:pct(w.triple, w.full), plainPct:pct(w.plain, w.full), dry10Pct:pct(w.dry10, w.turns),
      };
    }
  }
}
if (process.env.JSON === '1') {
  console.log(JSON.stringify({first, count, outcomes, hands}));
} else {
  console.log('Plain seeds ' + first + '..' + (first + count - 1) + '. Outcomes are per-game means,' +
    ' 50/90 are percentiles. Gap = longest run without a new special, including the tail.' +
    ' AllBy10 = gold, lock and anchor all seen by turn ten.' +
    ' Plain5 = at least five consecutive full normal hands. Streak = best streak.');
  console.table(outcomes);
  console.log('Games reaching each window. Visible = mean specials per turn, any = at least one.' +
    ' Fresh includes the opening hand. Triple/Plain use full hands only.' +
    ' Dry10 = turns at least ten hands into a gap. All Pct fields are percentages.');
  console.table(hands);
}
