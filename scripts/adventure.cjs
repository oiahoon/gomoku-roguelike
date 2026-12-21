'use strict';
// node scripts/adventure.cjs [number of seeds]
// STARTER=plain|gold|anchor|lock|all selects opening bags.
// The cap is a simulation alarm, never a gameplay rule.
const assert = require('node:assert/strict');
const current = require('../engine.js');
const {choose} = require('./balance.cjs');
const count = Number(process.argv[2] ?? 500);
assert(Number.isSafeInteger(count) && count > 0, 'Expected a positive seed count');
const starters = ['plain', 'gold', 'lock', 'anchor'];
const starter = process.env.STARTER || 'plain';
assert(starter === 'all' || starters.includes(starter), 'Unknown starter');
const cap = 300;

// Score takes the highest immediate payout, the first skill and gold upgrades.
// Survival spends a lock to force a finish, prioritizes resource skills, and
// prefers an extra refund to extra points. Neither examines the hidden bag.
function select(s, survival, G = current) {
  if (!survival) return {s, move:choose(G, s)};
  const evaluate = (p, v) => {
    if (p.points) return 1e9 + p.returned * 1e6 + p.points;
    if (s.terrain[p.i] === 'spring') v += 130;
    if (s.terrain[p.i] === 'gold') v += 40;
    if (p.stops && s.skills.includes('wind')) v -= 5000;
    return v;
  };
  const move = choose(G, s, undefined, true, evaluate);
  if (!move.points && !move.forced && s.bag.length > 2 && !s.bag.slice(0, 3).includes('lock')) {
    const crafted = G.fuse(s, 'lock');
    if (crafted) {
      const candidate = choose(G, crafted, 'lock', true, evaluate);
      if (candidate.forced) return {s:crafted, move:candidate};
    }
  }
  return {s, move};
}

function upgrade(s, survival, G = current) {
  // Keep both baseline policies on their existing build in endless mode.
  if (s.rulesVersion>=26 && s.clears===21) return G.upgrade(s,'keep');
  const options = G.offers(s);
  if (options.length) {
    const priority = ['wind', 'spring', 'heal', 'revive', 'land', 'patience', 'cross', 'echo', 'forge'];
    const skill = survival && priority.find(id => options.includes(id));
    return G.upgrade(s, skill || options[0]);
  }
  if (survival && s.skills.includes('land')) {
    const side = s.w <= s.h ? 'E' : 'S';
    const expanded = G.upgrade(s, 'edge', side);
    if (expanded) return expanded;
  }
  return G.upgrade(s, 'gold') ?? G.upgrade(s, 'edge', 'E') ?? G.upgrade(s, 'edge', 'S');
}

function simulate(seed, starter, survival) {
  const G = current;
  let state = G.adventure(seed, starter);
  assert.equal(state.bag.length, 24);
  const at = [];
  let tiles = 0, stageSupply = 0, whiteClears = 0;
  while (!state.over && state.turn < cap) {
    const {s, move} = select(state, survival);
    const {state:next, black, white} = G.play(s, move.i, move.slot);
    assert.equal(next.turn, s.turn + 1);
    assert.equal(next.score, s.score + move.points, 'Score preview mismatch, seed ' + seed);
    assert.equal(next.clears, s.clears + Number(black.lines.length > 0));
    if (black.lines.length) at[next.clears] = next.turn;
    if (white?.lines.length) whiteClears++;
    tiles += black.tiles.gold + black.tiles.spring;
    const {stage, land, revive} = next.event;
    assert.equal(stage, next.clears === G.target(s) ? G.supply(s) : 0, 'Stage grant, seed ' + seed);
    assert.equal(next.stage, s.stage + Number(stage > 0));
    const net = black.net + stage + land + revive + (white?.bonus ?? 0) - (white?.cost ?? 0);
    assert.equal(next.bag.length, s.bag.length + net, 'Inventory mismatch, seed ' + seed);
    stageSupply += stage;
    state = next.reward ? upgrade(next, survival) : next;
    assert(state && !state.reward, 'Unresolved upgrade, seed ' + seed);
    const expanded = state.w !== next.w || state.h !== next.h;
    const gift = state.goldGift && !next.goldGift ? 4 : 0;
    assert.equal(state.bag.length, next.bag.length + (expanded ? state.event.land : 0) + gift,
      'Incorrect upgrade supply, seed ' + seed);
  }
  return {
    at, seed, moves:state.turn, score:state.score, clears:state.clears,
    fusions:state.fusions, stuck:state.over === 'stuck', capped:!state.over,
    tiles, stageSupply, whiteClears,
  };
}

function summarize(runs) {
  const avg = key => +(runs.reduce((sum, r) => sum + r[key], 0) / count).toFixed(2);
  const pct = fn => (100 * runs.filter(fn).length / count).toFixed(1) + '%';
  function quantile(fn, q = 0.5) {
    const a = runs.map(fn).filter(Number.isFinite).sort((a, b) => a - b);
    if (!a.length) return '—';
    const index = (a.length - 1) * q;
    const left = Math.floor(index);
    return +(a[left] + (a[Math.ceil(index)] - a[left]) * (index - left)).toFixed(1);
  }
  const turns = r => r.moves;
  const longest = runs.reduce((a,b) => a.moves >= b.moves ? a : b);
  const capped = runs.filter(r => r.capped);
  if (capped.length) {
    console.error('Reached ' + cap + ' moves. Inspect seeds:', capped.slice(0, 10).map(r => r.seed));
    process.exitCode = 1;
  }
  return {
    pacing: {
      scoreP50:quantile(r => r.score), meanScore:avg('score'), meanClears:avg('clears'),
      movesP10:quantile(turns,.1), movesP50:quantile(turns), movesP90:quantile(turns,.9),
      maxMoves:longest.moves, longestSeed:longest.seed, capped:capped.length, stuck:pct(r => r.stuck),
      meanTiles:avg('tiles'), meanStageSupply:avg('stageSupply'), meanWhite:avg('whiteClears'),
      meanFusions:avg('fusions'),
    },
    progress: {
      firstAt:quantile(r => r.at[1]), thirdAt:quantile(r => r.at[3]), fifthAt:quantile(r => r.at[5]),
      seventhAt:quantile(r => r.at[7]),
      ...Object.fromEntries([1,3,5,6,7,8,10,12,15,18,21,28].map(n => ['clear'+n, pct(r => r.clears >= n)])),
    },
  };
}

module.exports = {select,upgrade};
if (require.main === module) {
  const pacing = {}, progress = {};
  for (const bag of starter === 'all' ? starters : [starter]) {
    for (const survival of [false,true]) {
      const name = bag + '/' + (survival ? 'survival' : 'score');
      const runs = Array.from({length:count}, (_, i) => simulate(i+1, bag, survival));
      const summary = summarize(runs);
      pacing[name] = summary.pacing;
      progress[name] = summary.progress;
    }
  }
  console.log('Seeds 1..' + count + '. Capped = still playing after ' + cap + ' moves.');
  console.table(pacing);
  console.log('Median turn among runs reaching that clear. Percentages use all seeds.');
  console.table(progress);
}
