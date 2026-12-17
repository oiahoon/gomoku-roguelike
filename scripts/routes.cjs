'use strict';
// Compare the three board choices from the SAME fourth-clear state.
// STARTER=plain|gold|anchor|lock|all POLICY=score|survival|all
// node scripts/routes.cjs [seed count] [optional path to a trusted engine]
const assert = require('node:assert/strict');
const {resolve} = require('node:path');
const {select,upgrade} = require('./adventure.cjs');
const G = process.argv[3] ? require(resolve(process.argv[3])) : require('../engine.js');
const count = Number(process.argv[2] || 500);
assert(Number.isSafeInteger(count) && count > 0);
const starters = ['plain','gold','lock','anchor'];
const policies = ['score','survival'];
const branches = ['gold','temp','edge'];
const starter = process.env.STARTER || 'plain', policy = process.env.POLICY || 'all';
assert(starter === 'all' || starters.includes(starter));
assert(policy === 'all' || policies.includes(policy));

function move(state, survival) {
  const {s, move:m} = select(state,survival,G);
  const result = G.play(s, m.i, m.slot);
  assert.equal(result.state.score, s.score + m.points, 'Preview mismatch on seed ' + s.seed);
  return result;
}

function fork(seed, bag, survival) {
  let s = G.adventure(seed,bag);
  while (!s.over && s.clears < 4) {
    assert(s.turn < 300,'Run exceeded alarm on seed '+s.seed);
    s = move(s,survival).state;
    if (s.reward && s.clears < 4) s = upgrade(s,survival,G);
  }
  return s.reward ? s : null;
}

// Prioritize a pivot on the most open lines, weighted by existing support.
function pivot(s) {
  const value = new Uint16Array(s.board.length);
  for (const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]) {
    const step = dx + dy * s.w;
    windows: for (let i = 0; i < value.length; i++) {
      const endY = Math.floor(i / s.w) + 4 * dy;
      if (i % s.w + 4 * dx >= s.w || endY < 0 || endY >= s.h) continue;
      let stones = 0;
      for (let j = i, n = 0; n < 5; j += step, n++) {
        if (s.board[j] === 'white' || (!s.board[j] && s.bans[j] === 'black')) continue windows;
        if (s.board[j]) stones++;
      }
      for (let j = i, n = 0; n < 5; j += step, n++) value[j] += 2 ** stones;
    }
  }
  let best;
  for (const [i,t] of s.board.entries()) {
    if (t === 'normal' && (best === undefined || value[i] > value[best])) best = i;
  }
  return best;
}

function run(before, kind, survival) {
  const target = kind === 'edge' ? (before.w <= before.h ? 'E' : 'S') :
    kind === 'temp' ? pivot(before) : undefined;
  let s = G.upgrade(before,kind,target);
  if (!s) return null;
  let held=0, stops=0, multi=0, locks=0, last=s.turn;
  while (!s.over) {
    assert(s.turn < 300,'Run exceeded alarm on seed '+s.seed);
    const {state,black} = move(s,survival);
    if (black.points) last=state.turn;
    if (black.stops) stops++;
    if (black.type === 'lock') locks++;
    if (black.lines.length > 1) multi++;
    if (black.lines.flat().some(j => (j === black.i ? black.type : s.board[j]) === 'temp')) held++;
    s = state.reward ? upgrade(state,survival,G) : state;
  }
  return {score:s.score, turns:s.turn, clears:s.clears, dry8:+(s.turn-last>=8), held, locks, stops, multi};
}

function summarize(bag, survival, table) {
  const positions = Array.from({length:count}, (_,i)=>fork(i+1,bag,survival)).filter(Boolean);
  const runs = positions.map(s => Object.fromEntries(branches.map(k=>[k,run(s,k,survival)])));
  const paired = runs.filter(r=>branches.every(k=>r[k]));
  const complete = paired.length;
  for (const key of branches) {
    const xs = paired.map(r=>r[key]);
    const median = k => {
      const values = xs.map(r=>r[k]).sort((a,b)=>a-b);
      return complete ? (values[Math.floor((complete-1)/2)] + values[Math.floor(complete/2)])/2 : null;
    };
    const avg = k => complete ? +(xs.reduce((a,r)=>a+r[k],0)/complete).toFixed(3) : null;
    const best = r => branches.every(k=>k===key || r[key].score>r[k].score);
    table[bag+'/'+(survival?'survival':'score')+'/'+key] = {
      reached:runs.length, available:runs.filter(r=>r[key]).length, paired:complete,
      score:median('score'), mean:avg('score'), turns:median('turns'), clears:median('clears'),
      held:avg('held'), locks:avg('locks'), stops:avg('stops'), multi:avg('multi'), dry8:avg('dry8'),
      wins:paired.filter(best).length, maxTurns:complete ? Math.max(...xs.map(r=>r.turns)) : null,
    };
  }
}

const table = {};
for (const bag of starter === 'all' ? starters : [starter]) {
  for (const p of policy === 'all' ? policies : [policy]) summarize(bag,p==='survival',table);
}
console.log('Seeds 1..'+count+'. Outcomes only on common seeds. Score, turns and clears are medians. '+
  'Held (temp used), locks placed, stops, multi-line turns and dry8 rates are post-upgrade means. Wins = strictly highest score.');
console.table(table);
