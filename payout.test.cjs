'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js'), P = require('./payout.js'), M = require('./moments.js');
const {select,upgrade} = require('./scripts/adventure.cjs');

function position() {
  const s = G.adventure(101);
  s.bans.fill(null);
  s.terrain.fill(null);
  s.bag.fill('normal');
  s.board.fill('normal',0,4);
  return s;
}

function check(before,{black:b,state:after}) {
  const plan = P.plan(b,before,after);
  if (!b.points) return assert.equal(plan,null);
  assert(plan);
  assert.equal(plan.total,after.score-before.score);
  assert.equal(plan.base,100*b.lines.length+b.flat);
  assert.equal(plan.bonus,b.streakBonus);
  assert.equal(plan.total,plan.base*plan.multiplier+plan.bonus);
  let amount = 0;
  for (const s of plan.steps) {
    assert(s.label && Number.isInteger(s.value) && s.value>0);
    if (s.i!=null) assert(b.lines.some(line=>line.includes(s.i)));
    amount = s.kind==='multiply' ? amount*s.value : amount+s.value;
    assert.equal(s.total,amount);
    assert.equal(s.total,s.base*s.multiplier+(s.kind==='bonus'?plan.bonus:0));
  }
  assert.equal(amount,b.points);
  assert.equal(plan.returned,b.returned);
  assert.equal(plan.returns.reduce((n,g)=>n+g.count,0),b.returned);
  assert(plan.returns.every(g=>g.label && Number.isInteger(g.count) && g.count>0));
  return plan;
}

test('ordinary five pays five twenties, with three returns and no presentation on a miss',()=>{
  const s = position();
  check(s,G.play(s,30));
  const p = check(s,G.play(s,4));
  assert.deepEqual(p.steps.map(e=>e.total),[20,40,60,80,100]);
  assert.deepEqual(p.steps.map(e=>e.i),[0,1,2,3,4]);
  assert.deepEqual(p.returns,[{label:'基础回收',count:3}]);
});

test('resonance visits the crossing twice and credits each skill only once',()=>{
  const s = G.play(M.trial('skills'),17).state;
  const m = G.play(s,24);
  const frozen = structuredClone([s,m]);
  const p = check(s,m);
  assert.deepEqual(p.steps.filter(e=>e.kind==='stone').map(e=>e.i),m.black.lines.flat());
  assert.deepEqual(p.steps.filter(e=>e.lineEnd || e.kind!=='stone').map(e=>e.total),[100,200,300,600,1800]);
  assert.deepEqual(p.steps.slice(-3).map(e=>[e.skill,e.i]),[['echo',24],[undefined,17],['moon',24]]);
  assert.deepEqual(p.returns.map(g=>[g.skill,g.count]),[[undefined,4],['cross',3]]);
  assert.deepEqual([s,m],frozen);
});

test('seven in a row still pays 100, then a single link, borrow and seven returned pieces',()=>{
  const s = G.play(M.trial('last'),48).state;
  const p = check(s,G.play(s,50));
  assert.equal(p.steps.filter(e=>e.kind==='stone').length,7);
  assert.deepEqual(p.steps.slice(-3).map(e=>e.total),[100,250,500]);
  assert.equal(p.steps.at(-2).skill,'patience');
  assert.deepEqual(p.returns.map(g=>[g.skill,g.count]),[[undefined,4],['heal',1],['patience',2]]);
});

test('fixed additions use pre-expansion coordinates and a streak follows all four multipliers',()=>{
  const s = position();
  Object.assign(s,{bag:['gold','normal'],skills:['moon','storm','greed','edgewise','seal','root'],
    stage:1,clears:5,streak:2,upgrades:['gold','temp'],borrow:[4],lastBlack:3});
  s.terrain[0]=s.terrain[1]='gold';
  s.board[0]='temp';
  s.board[2]='lock';
  s.board[3]='gold';
  const move = G.play(s,4);
  assert(move.beforeExpand);
  const p = check(s,move);
  assert.deepEqual(p.steps.filter(e=>e.kind==='add').map(e=>[e.i,e.value]),
    [[0,100],[1,100],[0,90],[0,80],[2,140],[0,100]]);
  assert.deepEqual(p.steps.slice(-5).map(e=>e.value),[2,3,2,2,50]);
  assert.equal(p.base,710);
  assert.equal(p.multiplier,24);
  assert.equal(p.total,17090);
  assert.equal(p.greed,1);
  assert.equal(p.returned,1);
});

test('recovery respects old heal, forge conversion, first heal, terrain, decay and the endless cap',()=>{
  const s = position();
  s.skills=['heal','forge','greed','spring'];
  s.clears=2;
  s.terrain[0]='spring';
  delete s.rulesVersion;
  const legacy = check(s,G.play(s,4));
  assert.equal(legacy.forge,true);
  assert.deepEqual(legacy.returns.map(g=>[g.label,g.count]),[['基础回收',2],['泉眼',1],['春回',1]]);
  s.rulesVersion=G.rulesVersion;
  const first = check(s,G.play(s,4));
  assert.equal(first.returned,legacy.returned+1);
  assert(first.returns.some(g=>g.skill==='heal' && g.count===1));
  Object.assign(s,{stage:6,clears:29,dry:7});
  s.skills.push('patience');
  s.terrain[1]='spring';
  const limited = check(s,G.play(s,4));
  assert.equal(limited.returned,4);
  assert.equal(limited.decay,4);
  assert.equal(limited.greed,1);
  s.board.fill('anchor',0,4);
  s.bag=['anchor'];
  const zero = check(s,G.play(s,4));
  assert.deepEqual(zero.returns,[]);
  assert.equal(zero.forge,false);
});

test('receipt mismatches fall back instead of showing unearned points or stones',()=>{
  const s = position(), b = G.preview(s,4);
  assert.equal(P.plan({...b,points:b.points+1},s),null);
  assert.equal(P.plan({...b,returned:b.returned+1},s),null);
});

test('real openings, upgrades, fusions and terminal boards all match the engine',()=>{
  let clears=0;
  for (let seed=1;seed<=8;seed++) {
    const survival = seed>4;
    let s = G.adventure(seed,['plain','lock','anchor','gold'][seed%4]);
    while (!s.over) {
      assert(s.turn<300);
      const {s:before,move} = select(s,survival);
      const m = G.play(before,move.i,move.slot);
      if (check(before,m)) clears++;
      s = m.state.reward ? upgrade(m.state,survival) : m.state;
    }
  }
  assert(clears>40);
});
