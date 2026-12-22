'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');
const Replay = require('./replay.js');
const {choose} = require('./scripts/balance.cjs');
const sample = {seed:24, starter:'plain', moves:'1f1i202l0u096u000306090f0i0l0o0r0u101316191c1l1o1r'};
const token = n => n.toString(36).padStart(2,'0');
const copy = s => JSON.parse(JSON.stringify(s));

function finish(seed, starter, kind, direction, craft, skillIndex) {
  const states = [G.adventure(seed,starter)];
  while (!states.at(-1).over) {
    let s = states.at(-1);
    if (craft && !s.fusions) {
      const fused = G.fuse(s,craft);
      if (fused) { s = fused; states.push(s); }
    }
    const {i,slot} = choose(G,s);
    const move = G.play(s,i,slot);
    let next = move.state;
    if (move.black.points) next.receipt = {i,turn:next.turn,w:s.w};
    else delete next.receipt;
    if (next.reward) {
      const skill = G.offers(next)[skillIndex];
      const target = kind === 'edge' ? direction : next.board.indexOf('normal');
      next = next.clears===21 ? G.upgrade(next,'keep') :
        G.upgrade(next,skill ?? kind,target) ?? G.upgrade(next,'gold') ?? G.upgrade(next,'edge','S');
    }
    states.push(next);
    assert.ok(states.length <= Replay.maxActions+1);
  }
  return copy(states);
}

test('a 24-turn v26 replay stays local and uses its original opponent', () => {
  const s = Replay.verify({...sample, rulesVersion:26, peak:9999, clears:100, stage:9, score:200},26);
  assert.deepEqual([s.score,s.peak,s.turn,s.clears,s.level,s.over],[200,200,24,1,'casual','empty']);
  assert.equal(s.aiVersion,3);
  assert.throws(() => Replay.verify({...sample,score:9999},26),/Score mismatch/);
  for (const rulesVersion of [24,25,26,27,28]) assert.throws(() => Replay.verify({...sample,rulesVersion}),/Incompatible rules/);
});

test('current rules derive the opponent on the server and reject mixed-policy local checkpoints', () => {
  const states=finish(24,'plain','edge','W',null,0);
  const end=states.at(-1), moves=Replay.encode(states);
  const entry={...sample,rulesVersion:G.rulesVersion,moves,score:end.score,aiVersion:3,level:'casual'};
  const actual=Replay.verify(entry);
  assert.equal(actual.aiVersion,4);
  assert.equal(actual.score,end.score);
  assert.deepEqual(actual.board,end.board);
  assert.throws(()=>Replay.verify({...entry,score:end.score+1}),/Score mismatch/);
  states[1].aiVersion=3;
  assert.throws(()=>Replay.encode(states),/Incompatible history/);
});

test('editing a saved run cannot lengthen or reset the ordinary hand count',()=>{
  const opening=G.adventure(1), active=G.play(opening,25).state;
  const states=[opening,active,G.fuse(active,'gold')];
  const moves=Replay.encode(states);
  assert.equal(active.ordinaryHands,1);
  assert.equal(states.at(-1).ordinaryHands,0);
  active.ordinaryHands++;
  assert.throws(()=>Replay.encode(states),/Incompatible history/);
  delete active.ordinaryHands;
  assert.throws(()=>Replay.encode(states),/Incompatible history/);
  active.ordinaryHands=1;
  delete states.at(-1).ordinaryHands;
  assert.equal(Replay.encode(states),moves);
});

test('replay rejects malformed openings, oversized payloads, illegal inputs, and unfinished games', () => {
  const states=finish(sample.seed,sample.starter,'edge','W',null,0);
  const complete=Replay.encode(states);
  const reward=complete.match(/../g).findIndex(t=>Replay.isReward(parseInt(t,36)))*2;
  assert(reward>0);
  assert.equal(Replay.verify({...sample,moves:complete}).score,states.at(-1).score);
  for (const seed of [null,-1,1.5,2**32,'24',NaN,Infinity]) {
    assert.throws(() => Replay.verify({...sample,moves:complete,seed}),/Invalid opening/);
  }
  for (const starter of [null,'normal','constructor','__proto__',[],{}]) {
    assert.throws(() => Replay.verify({...sample,moves:complete,starter}),/Invalid opening/);
  }
  for (const moves of [null, {}, [], true, 123, '', '00'.repeat(Replay.maxActions+1), '0', '0\n',
    complete.slice(2), complete.slice(0,-2), complete + '00', 'zz', '00'.repeat(4),
    complete.toUpperCase(), complete.slice(0,reward) + complete.slice(reward+2),
    token(3*22), token(246), token(249), token(250), token(255)]) {
    assert.throws(() => Replay.verify({...sample,moves}),String(moves).slice(0,30));
  }
  assert.throws(() => Replay.verify(null));
});

test('a finished game with zero points is not eligible for a ranking', () => {
  let s = G.adventure(0);
  let moves = '';
  while (!s.over) {
    const i = s.board.findIndex((_,j) => G.preview(s,j)?.points === 0);
    s = G.play(s,i).state;
    moves += token(i*3);
  }
  assert.equal(s.score,0);
  assert.throws(() => Replay.verify({seed:0,starter:'plain',moves}),/scoring/);
});

test('history roundtrips with fusions, manual and automatic expansions, temporary stones and skill choices', () => {
  const types = new Set(), directions = new Set(), choices = new Set(), upgrades = new Set();
  let automatic = false;
  for (let n=0; n<16; n++) {
    const states = finish(n, ['plain','anchor','gold','lock'][n%4],
      n<8 ? 'edge' : n<12 ? 'temp' : 'gold', 'NESW'[n%4], ['temp','gold','lock'][n%3], n%3);
    const saved = copy(states);
    const end = states.at(-1);
    const moves = Replay.encode(states);
    assert.ok(/^[0-9a-z]+$/.test(moves));
    const actual = Replay.verify({seed:end.seed,starter:end.starter,moves,score:end.score});
    const {receipt, ...expected} = end;
    assert.deepEqual(actual,expected);
    assert.deepEqual(saved,states);
    if (end.stage>=2) automatic = true;
    for (const pair of moves.match(/../g)) {
      const act = parseInt(pair,36);
      if (act >= 243 && act <= 245) types.add(act);
      if (act >= 246 && act <= 248) choices.add(act);
      if (act >= 250 && act <= 253) directions.add(act);
    }
    end.upgrades.forEach(u => upgrades.add(u));
  }
  assert.ok(automatic);
  assert.equal(types.size,3);
  assert.equal(directions.size,4);
  assert.equal(choices.size,3);
  assert.deepEqual([...upgrades].sort(),['edge','gold','temp']);
});

test('undo, JSON restore and missing optional metadata leave the surviving branch replayable', () => {
  const states = finish(24,'plain','edge','W',null,0);
  const end = states.at(-1);
  const moves = Replay.encode(states);
  for (const s of states) { delete s.receipt; delete s.streak; delete s.bestStreak; }
  states.pop();
  assert.throws(() => Replay.verify({...sample,moves:Replay.encode(states)}));
  states.push(end);
  assert.equal(Replay.encode(states),moves);
  states[2].score += 20;
  assert.throws(() => Replay.encode(states));
  assert.throws(() => Replay.encode([G.create(2),G.demo()]));
});
