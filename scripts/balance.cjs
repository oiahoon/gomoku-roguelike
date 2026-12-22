'use strict';
// node scripts/balance.cjs [number of seeds] [path to a trusted baseline engine]
// Set FUSE=gold to add a separate row with opportunistic gold fusion.
// Set PREFER_SKILL=all (or a skill ID) for additional biased runs.
// LEVELS=1 compares three white policies. TACTICAL=1 adds a second black policy.
// Use the same greedy policy on both versions. This is a pacing check, not a model of human play.
const { resolve } = require('node:path');
const assert = require('node:assert/strict');
const current = require('../engine.js');
const count = Number(process.argv[2] ?? 500);

// Sum every still-open five-point window passing through each legal move.
// Longer, unblocked lines matter most. Intersections and open ends break ties.
function potential(s, plan) {
  const scores = new Int32Array(s.board.length);
  const weights = [1, 7, 38, 240, 2400];
  for (const [dx, dy] of [[1,0],[0,1],[1,1],[1,-1]]) {
    const step = dx + dy * s.w;
    windows: for (let i = 0; i < scores.length; i++) {
      const endY = Math.floor(i / s.w) + 4 * dy;
      if (i % s.w + 4 * dx >= s.w || endY < 0 || endY >= s.h) continue;
      let black = 0, a, b;
      for (let k = 0, j = i; k < 5; k++, j += step) {
        if (s.board[j] === 'white' || (!s.board[j] && s.bans[j] === 'black')) continue windows;
        if (s.board[j]) black++;
        else { a = b; b = j; }
      }
      if (black === 5) continue;
      // With three stones, playing either hole creates a four aimed at the
      // other. Overlapping windows with the same finish are not a fork.
      if (plan && black === 3) {
        (plan[a] ??= new Set()).add(b);
        (plan[b] ??= new Set()).add(a);
      }
      for (let k = 0; k < 5; k++) scores[i + k * step] += weights[black];
    }
  }
  return scores;
}

function choose(G, s, only, tactical = false, evaluate) {
  const plan = tactical ? [] : null;
  const scores = potential(s, plan);
  if (plan && s.lineRun?.some(run => run.closed)) {
    // Even a point white cannot reach may no longer finish a single line.
    const trial = {...s, board:s.board.slice()};
    plan.forEach((ends,i) => {
      trial.board[i] = 'normal';
      for (const j of ends) if (!G.legal(trial,j)) ends.delete(j);
      trial.board[i] = null;
    });
  }
  const hand = s.bag.slice(0, only ? 1 : 3);
  if (only) assert.equal(hand[0], only, 'Expected crafted piece in slot one');
  const slots = [...new Set(hand)].map(type => hand.indexOf(type));
  let best, value = -Infinity;
  for (let i = 0; i < scores.length; i++) {
    if (!G.legal(s, i)) continue;
    for (const slot of slots) {
      const p = G.preview(s, i, slot);
      const piece = p.type === 'gold' ? -1 : p.type === 'anchor' ? 2 : p.type === 'lock' && p.length >= 2 ? 1 : 0;
      // Prefer the highest payout; save gold when there's another equally good move.
      let v = p.points * 1e6 + scores[i] * 10 + (p.stops ? 40 : 0) + piece;
      let forced = false;
      if (plan && !p.points && s.bag.length > 1) {
        // A surviving lock interrupts the forecast. Occupying the forecast
        // with another piece instead frees white to block a scoring gap.
        if (plan[i]) {
          forced = plan[i].size > 1;
          for (const gap of plan[i]) {
            const adjacent = Math.abs(i % s.w - gap % s.w) + Math.abs(Math.floor(i / s.w) - Math.floor(gap / s.w)) === 1;
            if (!G.legal(s, gap, 'white') || (s.threat !== null && !p.diverts && gap !== s.threat) ||
                (p.type === 'lock' && adjacent)) forced = true;
          }
        }
        if (forced) v += 1e6;
        if (p.stops) v += 5000;
        // Save locks and protected holes for finishing, unless needed now.
        if (p.type === 'lock') v -= 12;
        if (!G.legal(s, i, 'white')) v -= 150;
      }
      if (evaluate) v = evaluate(p, v);
      if (v > value) { value = v; best = {i, slot, points:p.points, forced}; }
    }
  }
  assert(best, 'Live position has no legal move');
  return best;
}

const supply = s => s.bag.length + s.board.filter(t => t && t !== 'white').length;

function run(G, seed, {prefer, fuseGold, level, tactical}) {
  let s = G.create(seed, level);
  let activations = 0, combo = 0, preferredHits = 0;
  let firstClear = null, whiteClears = 0;
  let budget = supply(s);
  while (!s.over) {
    // 24 initial + 4 extra stones, with at most 60% returned on removal.
    assert(s.turn < 70, 'Run exceeded safety limit, seed ' + seed);
    let best = choose(G, s, undefined, tactical);
    if (tactical && !best.points && !best.forced && s.bag.length > 2 && !s.bag.slice(0, 3).includes('lock')) {
      const fused = G.fuse(s, 'lock');
      if (fused) {
        // Only evaluate the crafted piece, never the next draw.
        const candidate = choose(G, fused, 'lock', true);
        if (candidate.forced) {
          s = fused;
          best = candidate;
          budget--;
        }
      }
    }
    if (fuseGold && best.points > 0 && !s.bag.slice(0, 3).includes('gold')) {
      const fused = G.fuse(s, 'gold');
      if (fused) {
        const candidate = choose(G, fused, 'gold');
        if (candidate.points > best.points) {
          s = fused;
          best = candidate;
          budget--; // Two ordinary stones become one gold before the actual move.
        }
      }
    }
    const {i, slot, points} = best;
    const {state, black, white} = G.play(s, i, slot);
    if (best.forced) {
      assert(state.board.some((_, j) => G.preview(state, j)?.points > 0), 'No promised finish, seed ' + seed);
    }
    if (black.lines.length) firstClear ??= state.turn;
    if (white?.lines.length) whiteClears++;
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
    score:s.score, moves:s.turn, clears:s.clears, stuck:s.over === 'stuck', firstClear, whiteClears,
    skills:learned.length, fusions:s.fusions ?? 0, activations, combo, preferredHits, picked:learned.includes(prefer),
  };
}

function simulate(G, options = {}) {
  return Array.from({length:count}, (_, i) => run(G, i + 1, options));
}

function summarize(runs, prefer) {
  const median = key => {
    const a = runs.map(r => r[key]).filter(n => n !== null).sort((a,b) => a-b);
    return a.length ? (a[Math.floor((a.length-1)/2)] + a[Math.floor(a.length/2)]) / 2 : '—';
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
    medianFirst:median('firstClear'), zero:pct(r => r.score === 0), meanWhite:avg('whiteClears'),
    maxMoves:max('moves'), meanClears:avg('clears'), meanFusions:avg('fusions'), stuck:pct(r => r.stuck),
    skill1:pct(r => r.skills >= 1), skill2:pct(r => r.skills >= 2), skill3:pct(r => r.skills >= 3),
    meanActivations:avg('activations'), multiEffect:pct(r => r.combo >= 2), maxEffects:max('combo'),
  };
}

module.exports = {choose};

if (require.main === module) {
  assert(Number.isSafeInteger(count) && count > 0, 'Expected a positive integer seed count');
  const results = {};
  if (process.argv[3]) results.baseline = summarize(simulate(require(resolve(process.argv[3]))));
  const levels = process.env.LEVELS === '1' ? ['casual', 'standard', 'expert'] : [undefined];
  let control;
  for (const level of levels) {
    const key = level ?? 'current';
    const greedy = simulate(current, {level});
    if (!level || level === 'standard') control = greedy;
    results[key] = summarize(greedy);
    if (process.env.TACTICAL === '1') results[key + '+tactics'] = summarize(simulate(current, {level, tactical:true}));
  }
  if (process.env.FUSE) {
    assert.equal(process.env.FUSE, 'gold', 'Unknown FUSE strategy');
    const variant = simulate(current, {fuseGold:true});
    results.fuseGold = summarize(variant);
    const paired = { higher: 0, same: 0, lower: 0 };
    variant.forEach((r, i) => {
      const diff = r.score - control[i].score;
      paired[diff > 0 ? 'higher' : diff < 0 ? 'lower' : 'same']++;
    });
    console.log('Final scores by seed, fuseGold vs default:', paired);
  }
  const prefer = process.env.PREFER_SKILL;
  const skills = current.skills;
  if (prefer) {
    assert(prefer === 'all' || skills.includes(prefer), 'Unknown PREFER_SKILL');
    for (const id of prefer === 'all' ? skills : [prefer]) results[id] = summarize(simulate(current, {prefer:id}), id);
  }
  console.log('Seeds 1..' + count + '. Skill columns show runs reaching at least N choices. Multi-effect = 2+ activations in one move.');
  console.log('First offered skill unless preferred. Upgrade gold first. medianFirst excludes runs with no black clears. meanWhite counts white scoring turns per run.');
  if (process.env.TACTICAL === '1') console.log('+tactics looks for forks, protected finishes and forecast blocks. It crafts locks only for a forced finish.');
  if (prefer) console.log('PREFER_SKILL rows show outcomes across all seeds. Trigger rates and counts use only runs that picked the skill.');
  console.table(results);
}
