'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js'), R = require('./replay.js'), Link = require('./highlight-link.js');
const {choose} = require('./scripts/balance.cjs');

// Keep the marked stone until G4. The three apparent normals there have
// two canonical actions, with different awakening results but equal scores.
function first(slot=0,version=26) {
  const history=[G.adventure(1,'plain',version)];
  const gold=version>=25?0:1;
  for (const [i,k] of [[25,gold],[18,1],[24,1],[23,1],[26,2],[27,slot]])
    history.push(G.play(history.at(-1),i,k).state);
  return history;
}
test('saved v23–26 links select the original deal and opponent before the first stone',()=>{
  for(const [version,prefix] of [[23,'n'],[24,'o'],[25,'p'],[26,'q']]) {
    const history=first(0,version);
    const token=Link.encode(history,6);
    assert.equal(token,prefix+'.0.1.'+(version>=25?'231j211y2829':'241j211y2829'));
    const scene=Link.decode(token);
    assert.equal(scene.before.aiVersion,3);
    assert.deepEqual(scene.before,history.at(-2));
    assert.deepEqual(scene.move.state,history.at(-1));
    history[3].rulesVersion=version===25?24:25;
    assert.equal(Link.encode(history,6),null);
  }
});
test('v27 restores its own opening replies and cannot reinterpret the old scoring line',()=>{
  const history=[G.adventure(1,'plain',27)];
  for(const [i,k] of [[25,0],[32,1],[31,1],[19,1],[33,2],[17,1],[30,1]]) {
    history.push(G.play(history.at(-1),i,k).state);
  }
  assert.notEqual(history[1].replyAt,first()[1].replyAt);
  assert.equal(Link.decode('r.0.1.231j211y2829'),null);
  const before=history.at(-1);
  const links=[0,1,2].map(slot=>{
    const move=G.play(before,34,slot);
    const shared=Link.encode([...history,move.state],move.state.turn);
    assert.match(shared,/^r\.0\.1\./);
    const replay=Link.decode(shared);
    assert.deepEqual(replay.before,before);
    assert.equal(!!replay.move.black.spiritHit,slot===0);
    assert.deepEqual(replay.move.state,move.state);
    return shared;
  });
  assert.notEqual(links[0],links[1]);
  assert.equal(links[1],links[2]);
});
test('the same gold line keeps its saved v31 score and only v32 grants the twelfth-clear refill',()=>{
  const moves='301i3a24342z1m04072p0x6v0d0a00701r3c2c37396v33312h1w0o196z3n2x2c2b4z44hn3p312e1o103c393633hn44473e5u2n5l5q5e4qro2drf2o3f4y3a1m3d3h35s73d4749tc';
  for(const [version,marker,total,stock,refill] of [[31,'v',6610,9,undefined],[32,'w',7260,12,3]]) {
    const link=marker+'.0.ih99.'+moves;
    const {before,move}=Link.decode(link);
    assert.equal(before.rulesVersion,version);
    assert.equal(move.state.clears,12);
    assert.equal(move.state.score,total);
    assert.equal(move.state.bag.length,stock);
    assert.equal(move.state.event.reserve,refill);
    const states=[G.adventure(862173,'plain',version)];
    for(const t of moves.match(/../g)) {
      const code=parseInt(t,36), next=R.step(states.at(-1),code);
      if(R.isReward(code)) states.pop();
      states.push(next);
    }
    assert.equal(Link.encode(JSON.parse(JSON.stringify(states)),65),link);
  }
});
test('share preserves the played spirit slot, including its unmarked alternative',()=>{
  const marked=first(), plain=first(1);
  assert.equal(marked.at(-1).score,plain.at(-1).score);
  const a=Link.encode(marked,6), b=Link.encode(plain,6);
  assert(a && b && a!==b);
  for(const [token,slot] of [[a,0],[b,1]]) {
    const scene=Link.decode(token);
    assert.deepEqual(scene.before,marked.at(-2));
    assert.deepEqual(scene.move,G.play(scene.before,27,slot));
    assert.equal(!!scene.move.black.spiritHit,slot===0);
  }
  assert.equal(Link.encode(first(2),6),b);
  assert.equal(Link.decode(b.slice(0,-2)+(27*3+2).toString(36)),null);
});

test('only the prefix through the scoring placement is shared, without future actions, scores or identity',()=>{
  const history=first(), s=history.at(-1), original=Link.encode(history,6);
  assert(s.reward);
  history[6]=G.upgrade(s,G.offers(s)[0]);
  history.push(G.fuse(history.at(-1),'lock'));
  assert(history.at(-1));
  Object.assign(history[0],{name:'private-player',token:'private-token',goal:87543210});
  const copy=structuredClone(history);
  assert.equal(Link.encode(history,6),original);
  assert.deepEqual(history,copy);
  assert.equal(original.split('.').at(-1),R.encode(first(),26));
  const scene=Link.decode(original);
  assert.deepEqual(scene.move.state,s);
  assert.doesNotMatch(JSON.stringify(scene),/private-player|private-token|87543210/);
  scene.move.state.board.fill('white');
  assert.deepEqual(Link.decode(original).move.state,s);
});

test('partial replay accepts daily and seeded adventures, prior choices, crafting and expansion',()=>{
  for (const [seed,starter] of [[20261218,'plain'],[0xffffffff,'lock'],[123,'gold'],[0,'anchor']]) {
    let s=G.adventure(seed,starter);
    if (seed===20261218) s.daily='2026-12-18';
    const history=[s];
    while (s.clears<3 && !s.over) {
      if (!s.fusions) {
        const fused=G.fuse(s,'gold');
        if (fused) { s=fused; history.push(s); }
      }
      const {i,slot}=choose(G,s);
      const {state,black}=G.play(s,i,slot);
      if (black.points) state.receipt={i};
      s=state.reward ? G.upgrade(state,G.offers(state)[0]||'edge','W') : state;
      history.push(s);
    }
    assert.equal(s.clears,3);
    const token=Link.encode(history,s.turn);
    assert.match(token,/^w\./);
    const {before,move}=Link.decode(token);
    assert.equal(before.rulesVersion,32);
    assert.equal(before.aiVersion,4);
    assert.equal(before.starter,starter);
    assert.equal(before.seed,seed);
    assert.equal(before.score,history.at(-2).score);
    assert.equal(before.fusions,1);
    assert.equal(before.w,8);
    assert.equal(before.skills.length,1);
    assert.equal(move.state.score,s.score);
    assert.equal(move.black.i,s.receipt.i);
    assert(move.state.reward);
    assert.equal(before.demo,false);
  }
});

test('malformed, illegal, version-mismatched and non-scoring links fail closed',()=>{
  const history=first(), token=Link.encode(history,6);
  const [v,bag,seed,moves]=token.split('.');
  for(const t of [null,false,{},[],1,'',token+'.',token+'\n',token+'6u',token+'zz',
    token.toUpperCase(),token.slice(0,-2),token.slice(0,-1),'x'+token,
    ...['0','zz','00'.repeat(401),'6u','0000',moves.slice(0,4)+'!a'+moves.slice(6)].map(x=>[v,bag,seed,x].join('.')),
    ...['-1','01',' ',(2**32).toString(36),'constructor'].map(x=>[v,bag,x,moves].join('.')),
    ...['4','01','-1','__proto__'].map(x=>[v,x,seed,moves].join('.'))]) assert.equal(Link.decode(t),null);
  for (const turn of [0,null,'6',1,5,5.4,7,321]) assert.equal(Link.encode(history,turn),null);
  for (const data of [null,{},[],[null],history.slice(1),history.map(s=>({...s,demo:true})),
    history.map(s=>({...s,rulesVersion:19})),history.map(s=>({...s,adventure:false}))])
    assert.equal(Link.encode(data,6),null);
  history[3].score++;
  assert.equal(Link.encode(history,6),null);
});
