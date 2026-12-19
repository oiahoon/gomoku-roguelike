'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('./engine.js'), M=require('./moments.js'), P=require('./payout.js');
const B=require('./bloom.js'), Link=require('./highlight-link.js');
const Showcase=require('./showcase.js'), Turns=require('./turns.js');

function record(s,i,slot) {
  const move=G.play(s,i,slot);
  const {black:b,state:t}=move;
  t.action=Turns.record(move,s.w);
  t.receipt={turn:t.turn,i,slot,w:s.w,count:b.lines.length,points:b.points,flat:b.flat,
    returned:b.returned,gold:b.gold,borrowFactor:b.borrowFactor};
  return t;
}

test('trace drill spends the last opportunity at B3 and can be undone to try G3',()=>{
  const start=M.trial('trace'), t=record(start,19,1);
  assert.deepEqual([start.turn,start.trace.left,t.trace.left],[10,2,1]);
  const good=record(t,15,0), alt=record(t,20,0);
  const [m]=M.list([start,t,good]);
  assert.equal(good.score,600);
  assert.equal(alt.score,200);
  assert.equal(m.before,t);
  assert.equal(m.after,good);
  assert.equal(m.black.traceBonus,200);
  assert.equal(m.score.multiplier,4);
  assert.equal(good.trace.points,400);
  assert.equal(Link.encode([start,t,good],good.turn),null);
  assert.deepEqual(M.trial('trace'),start);
});

test('same-looking slots with equal total preserve the original awakening in personal replays',()=>{
  const start=M.trial('spirit');
  for(const slot of [0,1]) {
    const t=record(start,4,slot), u=record(t,18,0);
    const [second,first]=M.list([start,t,u]);
    assert.equal(first.points,300);
    assert.equal(first.black.spiritHit?.awake,slot?undefined:true);
    assert.equal(second.black.spiritBonus,slot?0:240);
    assert.equal(second.score.multiplier,2);
    assert.equal(second.score.bonus,slot?25:265);
    assert.equal(u.score,slot?525:765);
    assert.equal(u.spirit.spent,!slot);
  }
});

test('composed two-move epic is playable, the wrong stone costs half the multiplied part',()=>{
  const start=M.trial('epic'), t=record(start,37,0);
  const u=record(t,19,0), alt=record(t,19,1);
  assert.deepEqual([u.score,alt.score],[12300,6300]);
  const [m]=M.list([start,t,u]);
  assert.equal(m.title,'万象归一');
  assert.deepEqual([m.score.base,m.score.multiplier,m.score.bonus],[500,24,300]);
  assert.deepEqual(P.plan(m.black,t).steps.slice(-2).map(e=>[e.label,e.total]),[['星落天涯',12120],['孤注一掷',12300]]);
  assert.equal(Link.encode([start,t,u],u.turn),null);
});

test('gallery effects pay after multiplication and respect motion and duration limits',()=>{
  for(const {id} of Showcase.special) {
    const {before,move:{black:b,state}}=Showcase.scene(id);
    const plan=P.plan(b,before), award=M.explain(b,before,state);
    const t=B.timeline(plan,award);
    assert.equal(plan.total,b.points);
    assert.equal(plan.steps.at(-1).total,b.points);
    assert.equal(t.items.filter(e=>e.kind==='land').length,b.returned);
    assert.deepEqual(t.items.filter(e=>e.tag).map(e=>e.tag),id==='epic'?['duet','duet']:[id]);
    assert(t.duration<=({epic:4350,duet:2600,spirit:3000}[id]??1900));
    assert(B.timeline(plan,award,{quick:true}).duration<t.duration);
    const reduced=B.timeline(plan,award,{reduce:true,slow:true});
    assert(reduced.still && reduced.duration<=600 && !reduced.items.length);
  }
});

test('shared seed 24 stacks the new effects on its sixteenth placement without multiplying them',()=>{
  const {before,move}=Link.decode('n.0.o.1f1i202l0u096u0u0626101l3c2r6x2u0x26');
  const b=move.black, p=P.plan(b,before);
  assert.deepEqual([before.turn,b.i,b.points,b.traceBonus,b.spiritBonus],[15,26,1335,500,210]);
  assert.deepEqual(p.steps.filter(e=>e.kind==='bonus').map(e=>e.total),[625,835,1335]);
});
