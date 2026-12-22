'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js'), P = require('./payout.js'), M = require('./moments.js');
const C = require('./schools.js');
const {select,upgrade} = require('./scripts/adventure.cjs');

function position() {
  const s = G.adventure(101);
  s.bans.fill(null);
  s.terrain.fill(null);
  s.bag.fill('normal');
  s.board.fill('normal',0,4);
  return s;
}

function master(id) {
  const s=position();
  s.skills=C.list.find(d=>d.id===id).skills.slice();
  s.school={id,hits:0,uses:0,bonus:0,at:0,risk:false,mode:'auto'};
  return s;
}

function check(before,{black:b,state:after}) {
  const plan = P.plan(b,before,after);
  if (!b.points) return assert.equal(plan,null);
  assert(plan);
  assert.equal(plan.total,after.score-before.score);
  assert.equal(plan.base,100*b.lines.length+b.flat);
  assert.equal(plan.bonus,b.streakBonus+(b.extra||0));
  assert.equal(plan.total,plan.base*plan.multiplier+plan.bonus);
  let amount = 0;
  for (const s of plan.steps) {
    assert(s.label && Number.isInteger(s.value) && s.value>0);
    if (s.i!=null) assert(b.lines.some(line=>line.includes(s.i)));
    amount = s.kind==='multiply' ? amount*s.value : amount+s.value;
    assert.equal(s.total,amount);
    assert.equal(s.total,s.base*s.multiplier+s.bonus);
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
  s.rulesVersion=25;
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
  assert.deepEqual(p.steps.slice(-6).map(e=>e.value),[2,3,2,3,50,180]);
  assert.equal(p.base,710);
  assert.equal(p.multiplier,36);
  assert.equal(p.total,25790);
  assert.equal(p.greed,1);
  assert.equal(p.returned,1);
});

test('a golden pair and a final wager multiply once each, before the two flat rewards',()=>{
  const s=master('gold');
  s.board[2]='gold';
  s.bag=['gold','normal'];
  s.terrain[1]='gold';
  const p=check(s,G.play(s,4));
  assert.deepEqual(p.steps.filter(e=>e.kind==='multiply').map(e=>[e.label,e.value,e.i]),
    [['金乌双金',3,2],['破釜',2,4],['贪狼',4,4]]);
  assert.deepEqual(p.steps.find(e=>e.goldCells).goldCells,[2,4]);
  assert.deepEqual([p.base,p.multiplier,p.bonus,p.total],[200,24,380,5180]);
  assert.deepEqual([p.returned,p.forge,p.greed],[2,true,1]);
  s.holdGreed=true;
  const held=check(s,G.play(s,4));
  assert.equal(held.multiplier,6);
  assert(!held.steps.some(e=>e.skill==='greed'));
});

test('guard and tide show the reason for a bonus without creating a second multiplier',()=>{
  const guard=master('guard');
  guard.board[1]='lock';
  guard.pendingLock=true;
  const block=G.play(guard,4);
  assert.equal(block.black.refundType,'lock');
  assert(check(guard,block).steps.some(e=>e.label==='镇岳二连' && e.value===25));
  const tide=master('tide');
  tide.wave=true;
  tide.windCount=1;
  const p=check(tide,G.play(tide,4));
  assert.equal(p.multiplier,1);
  assert.deepEqual(p.steps.slice(5).map(e=>[e.label,e.value]),[['逐浪回春',150],['逐浪大成',360]]);
});

test('the second line can pay alone or with the first, with just one combined trace beat',()=>{
  const s=master('star');
  s.secondTrace={left:4,points:600,empowered:true,lines:[[4,11,18,25,32]]};
  for(const [line,label,amount,i] of [
    [[7,8,9,10,11],'星落回锋',1000,4],
    [[1,8,15,22,29],'星落双回锋',1060,1]
  ]) {
    s.trace={left:4,points:120,lines:[line]};
    const p=check(s,G.play(s,4));
    assert.deepEqual(p.steps.filter(e=>e.tag==='trace').map(e=>[e.label,e.value,e.i]),[[label,amount,i]]);
  }
});

test('wood highlights the extended pivot and a boosted spring only counts spendable returns',()=>{
  const s=master('wood');
  s.board[0]='temp';
  s.echoes=[1];
  const move=G.play(s,4);
  assert.equal(move.black.refundType,'temp');
  assert.equal(check(s,move).steps.find(e=>e.skill==='root').i,0);
  const spring=Object.assign(position(),{skills:['heal','spring'],stage:5,clears:17});
  const p=check(spring,G.play(spring,4));
  assert.deepEqual(p.returns.map(g=>[g.label,g.count]),[['基础回收',2],['生生不息',1],['春回',2]]);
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
  assert.equal(limited.decay,6);
  assert.equal(limited.returns.find(g=>g.skill==='spring').count,1);
  const old={...s,rulesVersion:25};
  const prior=check(old,G.play(old,4));
  assert.equal(prior.decay,5);
  assert.deepEqual(prior.returns.map(g=>[g.label,g.count]),[['生生不息',1],['春回',1],['厚积薄发',2]]);
  assert.deepEqual(limited.returns.map(g=>[g.label,g.count]),[['泉眼',1],['春回',1],['厚积薄发',2]]);
  assert.equal(limited.greed,0);
  s.board.fill('anchor',0,4);
  s.bag=['anchor'];
  const zero = check(s,G.play(s,4));
  assert.deepEqual(zero.returns,[]);
  assert.equal(zero.forge,false);
});

test('low-stock recovery highlights only the credited stone even with decay and a late spring',()=>{
  const s=Object.assign(position(),{skills:['heal'],stage:4,clears:15,triggers:{heal:1}});
  s.bag.length=9;
  assert.deepEqual(check(s,G.play(s,4)).returns,[{label:'基础回收',count:2}]);
  s.bag.length=8;
  assert.deepEqual(check(s,G.play(s,4)).returns.map(g=>[g.label,g.count]),[['基础回收',2],['生生不息',1]]);
  Object.assign(s,{stage:7,clears:29,skills:['heal','spring']});
  s.board.fill('anchor',0,3);
  assert.deepEqual(check(s,G.play(s,4)).returns,[{label:'春回',skill:'spring',count:1}]);
  s.skills.push('cross');
  s.streak=1;
  assert.deepEqual(check(s,G.play(s,4)).returns,[{label:'生生不息',skill:'heal',count:1}]);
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
