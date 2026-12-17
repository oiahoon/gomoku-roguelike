'use strict';
// node scripts/metrics.cjs [number of seeds] [optional path to a trusted baseline engine]
// STARTER=plain|gold|anchor|lock. These are simulated policies, not player telemetry.
// COACH=1 adds an exhaustive preview policy on the current engine.
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {choose} = require('./balance.cjs');
const count = Number(process.argv[2] ?? 500);
const starter = process.env.STARTER || 'plain';
assert(Number.isSafeInteger(count) && count > 0, 'Expected a positive seed count');
assert(['plain', 'gold', 'lock', 'anchor'].includes(starter), 'Unknown starter');

// Match the score and survival policies in adventure.cjs across both engines.
function move(G, s, survival, coach) {
  const evaluate = (p, value) => {
    if (p.points) return 1e9 + p.returned * 1e6 + p.points;
    if (s.terrain[p.i] === 'spring') value += 130;
    if (s.terrain[p.i] === 'gold') value += 40;
    if (p.stops && s.skills.includes('wind')) value -= 5000;
    return value;
  };
  let m = choose(G, s, undefined, survival, survival ? evaluate : undefined);
  if (survival && !m.points && !m.forced && s.bag.length > 2 && !s.bag.slice(0,3).includes('lock')) {
    const crafted = G.fuse(s, 'lock');
    if (crafted) {
      const candidate = choose(G, crafted, 'lock', true, evaluate);
      if (candidate.forced) { s = crafted; m = candidate; }
    }
  }
  // This upper-effort player checks every visible preview when there's no
  // immediate score. The next draw is hidden. Only the displayed bonus and
  // projected score guide the choice, never the actual result of a rollout.
  let best = null;
  if (coach && !m.points && s.threat !== null && s.bag.length > 1) {
    const hand = s.bag.slice(0, 3);
    for (const [slot, piece] of hand.entries()) {
      if (hand.indexOf(piece) !== slot) continue;
      for (let i = 0; i < s.board.length; i++) {
        if (!G.legal(s, i)) continue;
        const hint = coach.setup(s, i, slot);
        if (!hint || (best && hint.points <= best.points)) continue;
        best = hint;
        m = {i, slot};
      }
    }
  }
  const result = G.play(s, m.i, m.slot);
  if (best) assert(coach.borrow(result.state).some(h =>
    h.i === best.i && h.factor >= best.factor && h.points >= best.points),
    'Borrow preview overpromised on seed ' + s.seed + ', turn ' + (s.turn + 1));
  return result;
}

function reward(G, s, survival) {
  const options = G.offers(s);
  if (options.length) {
    const priority = ['wind', 'spring', 'heal', 'revive', 'land', 'patience', 'cross', 'echo', 'forge'];
    const skill = survival && priority.find(id => options.includes(id));
    return G.upgrade(s, skill || options[0]);
  }
  if (survival && s.skills.includes('land')) {
    const expanded = G.upgrade(s, 'edge', s.w <= s.h ? 'E' : 'S');
    if (expanded) return expanded;
  }
  return G.upgrade(s, 'gold') ?? G.upgrade(s, 'edge', 'E') ?? G.upgrade(s, 'edge', 'S');
}

// Fork only the first reward. Run the same policy until the third clear,
// before the next skill is selected. Track early exits separately.
function inspectOffers(G, first, survival, stats, coach) {
  let triggered = false;
  const options = G.offers(first);
  assert.equal(options.length, 3);
  for (const id of options) {
    let s = G.upgrade(first, id);
    while (!s.over && s.clears < 3 && s.turn < 300) {
      s = move(G, s, survival, coach).state;
      if (s.reward && s.clears < 3) s = reward(G, s, survival);
    }
    if (s.clears < 3) { stats.earlyExit++; continue; }
    stats.branches++;
    if (s.triggers[id]) triggered = true;
    else stats.idle++;
  }
  if (!triggered) stats.noHit++;
  stats.offers++;
}

function simulate(G, seed, survival, stats, coach) {
  let s = G.adventure(seed, starter);
  let first = null, last = 0, borrowed = false, multi = false, triple = false;
  while (!s.over) {
    assert(s.turn < 300, 'Run exceeded simulation limit, seed ' + seed);
    // Count actual three-stone hands before any optional fusion.
    if (s.stage >= 2 && s.bag.length >= 3) {
      stats.hands++;
      if (s.bag.slice(0, 3).every(t => t === 'normal')) stats.plain++;
    }
    const {state, black} = move(G, s, survival, coach);
    s = state;
    if (black.points) {
      first ??= s.turn;
      last = s.turn;
      borrowed ||= black.borrow;
      multi ||= black.lines.length >= 2;
      triple ||= black.effects.length >= 3;
      if (s.reward && s.clears === 1) inspectOffers(G, s, survival, stats, coach);
    }
    if (s.reward) s = reward(G, s, survival);
  }
  return {score:s.score, first, turns:s.turn, clears:s.clears, dry:s.turn-last,
    peak:s.peak, borrowed, multi, triple};
}

const pct = (n, d) => d ? +(100*n/d).toFixed(2) : null;
function summarize(G, survival, coach) {
  const a = {hands:0, plain:0, offers:0, noHit:0, branches:0, idle:0, earlyExit:0};
  const runs = Array.from({length:count}, (_, i) => simulate(G, i+1, survival, a, coach));
  const rate = fn => pct(runs.filter(fn).length, runs.length);
  const median = key => {
    const xs = runs.map(r => r[key]).filter(Number.isFinite).sort((a,b) => a-b);
    return xs.length ? (xs[Math.floor(xs.length/2)] + xs[Math.floor((xs.length-1)/2)]) / 2 : null;
  };
  return {
    outcomes:{score:median('score'), first:median('first'), turns:median('turns'), clears:median('clears'),
      reach10:rate(r => r.clears >= 10), reach21:rate(r => r.clears >= 21),
      peak1k:rate(r => r.peak >= 1000), multi:rate(r => r.multi), borrowed:rate(r => r.borrowed),
      threeSkills:rate(r => r.triple), dry8:rate(r => r.dry >= 8)},
    choices:{...a, idlePct:pct(a.idle, a.branches), plainPct:pct(a.plain, a.hands)},
  };
}

const engines = {};
if (process.argv[3]) engines.baseline = require(resolve(process.argv[3]));
engines.current = require('../engine.js');
const outcomes = {}, choices = {};
for (const [version, G] of Object.entries(engines)) {
  for (const survival of [false, true]) {
    const key = version + '/' + (survival ? 'survival' : 'score');
    const result = summarize(G, survival);
    outcomes[key] = result.outcomes;
    choices[key] = result.choices;
  }
}
if (process.env.COACH === '1') {
  const result = summarize(engines.current, false, require('../insight.js'));
  outcomes['current/coach'] = result.outcomes;
  choices['current/coach'] = result.choices;
}
console.log('Seeds 1..' + count + ', starter ' + starter + '. Medians through clears. Remaining columns are % of runs.');
console.table(outcomes);
console.log('Hands from clear 6 onward before fusion. Each initial skill offer branches three ways.');
console.log('noHit counts offers with no branch activated by clear 3. idlePct excludes branches ending before clear 3.');
console.table(choices);
