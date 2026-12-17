'use strict';
// node scripts/balance.cjs [number of seeds] [path to a trusted baseline engine]
// Set FUSE=gold to add a separate v0.2 row with opportunistic gold fusion.
// Set PREFER_SKILL=all (or a skill ID) for additional biased runs.
// Use the same greedy policy on both versions. This is a pacing check, not a model of human play.
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const current = require('../engine.js');
const count = Number(process.argv[2] ?? 500);
assert(Number.isSafeInteger(count) && count > 0, 'Expected a positive integer seed count');

// Sum every still-open five-point window passing through each legal move.
// Longer, unblocked lines matter most. Intersections and open ends break ties.
function potential(s) {
  const scores = new Int32Array(s.board.length);
  const weights = [1, 7, 38, 240, 2400];
  for (const [dx, dy] of [[1,0],[0,1],[1,1],[1,-1]]) {
    const step = dx + dy * s.w;
    windows: for (let i = 0; i < scores.length; i++) {
      const endY = Math.floor(i / s.w) + 4 * dy;
      if (i % s.w + 4 * dx >= s.w || endY < 0 || endY >= s.h) continue;
      let black = 0;
      for (let k = 0, j = i; k < 5; k++, j += step) {
        if (s.board[j] === 'white' || (!s.board[j] && s.bans[j] === 'black')) continue windows;
        if (s.board[j]) black++;
      }
      if (black === 5) continue;
      for (let k = 0; k < 5; k++) scores[i + k * step] += weights[black];
    }
  }
  return scores;
}

function choose(G, s, goldOnly = false) {
  const scores = potential(s);
  const hand = s.bag.slice(0, 3);
  const slots = goldOnly ? [hand.indexOf('gold')] : [...new Set(hand)].map(type => hand.indexOf(type));
  let best, value = -Infinity;
  for (let i = 0; i < scores.length; i++) {
    if (!G.legal(s, i)) continue;
    for (const slot of slots) {
      const p = G.preview(s, i, slot);
      const piece = p.type === 'gold' ? -1 : p.type === 'anchor' ? 2 : p.type === 'lock' && p.length >= 2 ? 1 : 0;
      // Prefer the highest payout; save gold when there's another equally good move.
      const v = p.points * 1e6 + scores[i] * 10 + (p.stops ? 40 : 0) + piece;
      if (v > value) { value = v; best = {i, slot, points:p.points}; }
    }
  }
  assert(best, 'Live position has no legal move');
  return best;
}

const supply = s => s.bag.length + s.board.filter(t => t && t !== 'white').length;

function run(G, seed, prefer, fuseGold) {
  let s = G.create(seed);
  let activations = 0, combo = 0, preferredHits = 0;
  let budget = supply(s);
  while (!s.over) {
    // 24 initial + 4 extra stones, with at most 60% returned on removal.
    assert(s.turn < 70, 'Run exceeded safety limit, seed ' + seed);
    let best = choose(G, s);
    if (fuseGold && best.points > 0 && !s.bag.slice(0, 3).includes('gold')) {
      const fused = G.fuse(s, 'gold');
      if (fused) {
        const candidate = choose(G, fused, true);
        if (candidate.points > best.points) {
          s = fused;
          best = candidate;
          budget--; // Two ordinary stones become one gold before the actual move.
        }
      }
    }
    const {i, slot, points} = best;
    const {state, black, white} = G.play(s, i, slot);
    assert.equal(state.turn, s.turn + 1);
    assert.equal(black.returned, Math.floor(black.removed.length * 3 / 5), 'Incorrect refund, seed ' + seed);
    assert.equal(state.score, s.score + points, 'Score preview mismatch, seed ' + seed);
    const spent = black.removed.length - black.returned + (white?.cost ?? 0);
    budget -= spent;
    const hits = black.effects?.length ?? 0;
    if (prefer && black.effects?.includes(prefer)) preferredHits++;
    activations += hits;
    combo = Math.max(combo, hits);
    s = state;
    if (s.reward) {
      const options = G.offers?.(s) ?? [];
      if (options.length) {
        s = G.upgrade(s, options.includes(prefer) ? prefer : options[0]);
        if (state.clears === 5) budget += 4;
      } else s = G.upgrade(s, 'gold') ?? G.upgrade(s, 'edge', 'E');
      assert(s && !s.reward, 'Unresolved choice, seed ' + seed);
    }
    assert.equal(supply(s), budget, 'Incorrect inventory or fifth-clear grant, seed ' + seed);
  }
  const learned = s.skills ?? [];
  return {
    score:s.score, moves:s.turn, clears:s.clears, stuck:s.over === 'stuck',
    skills:learned.length, fusions:s.fusions ?? 0, activations, combo, preferredHits, picked:learned.includes(prefer),
  };
}

function simulate(G, prefer, fuseGold = false) {
  return Array.from({length:count}, (_, i) => run(G, i + 1, prefer, fuseGold));
}

function summarize(runs, prefer) {
  const median = key => {
    const a = runs.map(r => r[key]).sort((a,b) => a-b);
    return (a[Math.floor((count-1)/2)] + a[Math.floor(count/2)]) / 2;
  };
  const avg = key => +(runs.reduce((n, r) => n + r[key], 0) / count).toFixed(2);
  const pct = predicate => (100 * runs.filter(predicate).length / count).toFixed(1) + '%';
  const max = key => runs.reduce((m, r) => Math.max(m, r[key]), 0);
  const picked = runs.filter(r => r.picked);
  const detail = prefer ? {
    picked:pct(r => r.picked),
    activatedIfPicked:picked.length ? (100 * picked.filter(r => r.preferredHits > 0).length / picked.length).toFixed(1)+'%' : '—',
    hitsIfPicked:picked.length ? +(picked.reduce((n,r) => n + r.preferredHits,0) / picked.length).toFixed(2) : 0,
  } : {};
  return {
    ...detail, medianScore:median('score'), meanScore:avg('score'), medianMoves:median('moves'),
    maxMoves:max('moves'), meanClears:avg('clears'), meanFusions:avg('fusions'), stuck:pct(r => r.stuck),
    skill1:pct(r => r.skills >= 1), skill2:pct(r => r.skills >= 2), skill3:pct(r => r.skills >= 3),
    meanActivations:avg('activations'), multiEffect:pct(r => r.combo >= 2), maxEffects:max('combo'),
  };
}

const results = {};
if (process.argv[3]) results.baseline = summarize(simulate(require(resolve(process.argv[3]))));
const control = simulate(current);
results.current = summarize(control);
if (process.env.FUSE) {
  assert.equal(process.env.FUSE, 'gold', 'Unknown FUSE strategy');
  const variant = simulate(current, undefined, true);
  results.fuseGold = summarize(variant);
  const paired = { higher: 0, same: 0, lower: 0 };
  variant.forEach((r, i) => {
    const diff = r.score - control[i].score;
    paired[diff > 0 ? 'higher' : diff < 0 ? 'lower' : 'same']++;
  });
  console.log('Final scores by seed, fuseGold vs current:', paired);
}
const prefer = process.env.PREFER_SKILL;
const skills = current.skills;
if (prefer) {
  assert(prefer === 'all' || skills.includes(prefer), 'Unknown PREFER_SKILL');
  for (const id of prefer === 'all' ? skills : [prefer]) results[id] = summarize(simulate(current, id), id);
}
console.log('Seeds 1..' + count + '. Skill columns show runs reaching at least N choices. Multi-effect = 2+ activations in one move.');
console.log('First offered skill unless preferred; upgrade gold first. No automatic fusion except in the optional fuseGold row.');
if (prefer) console.log('PREFER_SKILL rows show outcomes across all seeds. Trigger rates and counts use only runs that picked the skill.');
console.table(results);
