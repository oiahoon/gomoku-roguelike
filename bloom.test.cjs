'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js'), M = require('./moments.js');
const Payout = require('./payout.js'), Bloom = require('./bloom.js');
const Showcase = require('./showcase.js');

function inspect({before,move:{black:b,state}},options) {
  const plan = Payout.plan(b,before);
  const award = M.explain(b,before,state);
  const snapshot = structuredClone({plan,award});
  const clock = Bloom.timeline(plan,award,options);
  assert.deepEqual({plan,award},snapshot);
  const {items,cues,final,flight,duration} = clock;
  assert.equal(items[0].at,0);
  assert(items.every((e,i)=>e.at<duration && (!i || e.at>=items[i-1].at)));
  assert.deepEqual(items.slice(0,plan.steps.length).map(({at,...step})=>step),plan.steps);
  const support=b.effects.filter(id=>!plan.steps.some(e=>e.skill===id || e.skills?.includes(id)));
  const end=plan.steps.length+support.length;
  assert.deepEqual(items.slice(plan.steps.length,end).map(({at,...e})=>e),
    support.map(skill=>({kind:'skill',skill})));
  assert.deepEqual(items[end],{kind:'final',at:final});
  assert(items[end-1].at<final);
  assert.deepEqual(cues.map(c=>[c.kind,c.at,c.value]),
    items.filter(e=>e.kind!=='launch').map(e=>[e.kind==='land'?'return':e.kind,e.at,e.value]));
  const launches = items.filter(e=>e.kind==='launch'), lands = items.filter(e=>e.kind==='land');
  assert.equal(launches.length,b.returned);
  assert.equal(lands.length,b.returned);
  assert.deepEqual(launches.filter(e=>e.first).map(e=>e.group),plan.returns);
  for (const [i,e] of launches.entries()) {
    assert(e.at>final);
    assert.equal(e.index,i);
    assert.deepEqual(lands[i],{kind:'land',index:i,at:e.at+flight});
  }
  return clock;
}

test('a replay highlights the largest score jump, preferring a named combo in a tie',()=>{
  for(const [id,label] of [['plain',null],['duet','星落天涯'],['skills','揽月借位'],['epic','贪狼']]) {
    const {move:{black},before}=Showcase.scene(id);
    const plan=Payout.plan(black,before), snapshot=structuredClone(plan);
    assert.equal(Bloom.focusStep(plan),plan.steps.find(e=>e.label===label) ?? null);
    assert.deepEqual(plan,snapshot);
  }
  for(const [tag,label,value] of [['trace','星落回锋',1000],['relay','强化传势',400]]) {
    const steps=[{kind:'stone',total:100},{kind:'bonus',tag,label,value,total:100+value},
      {kind:'bonus',tag:'school',label:'星罗大成',value:240,total:340+value}];
    assert.equal(Bloom.focusStep({steps}),steps[1]);
  }
});

test('familiar chains shorten only the skill pauses and keep the full finale',()=>{
  const scene=Showcase.scene('skills');
  const first=inspect(scene), repeat=inspect(scene,{repeat:true});
  assert(repeat.duration<first.duration);
  assert.equal(repeat.duration-repeat.gather,first.duration-first.gather);
  assert.deepEqual(repeat.cues.map(({at,gather,...cue})=>cue),first.cues.map(({at,gather,...cue})=>cue));
  const skills=repeat.cues.filter(c=>c.chain!=null);
  assert(skills[1].at-skills[0].at>=350);
  for(const options of [{quick:true},{slow:true},{record:true},{peak:1}])
    assert.deepEqual(inspect(scene,{...options,repeat:true}),inspect(scene,options));
  for(const id of ['rescue','epic'])
    assert.deepEqual(inspect(Showcase.scene(id),{repeat:true}),inspect(Showcase.scene(id)));
});

test('all five scenes sync sound, score and actual returns at each playback speed',()=>{
  const tiers = {plain:1,cross:3,skills:4,peak:4,rescue:3};
  for (const {id} of Showcase.list) {
    const scene = Showcase.scene(id);
    const normal = inspect(scene), quick = inspect(scene,{quick:true}), slow = inspect(scene,{slow:true});
    assert.equal(normal.tier,tiers[id]);
    assert(normal.duration<=({plain:900,skills:3200,rescue:4300}[id]??1900));
    assert(quick.duration<normal.duration && normal.duration<slow.duration);
    assert(quick.final<normal.final && normal.final<slow.final);
  }
});

test('stones, skills and recoveries each accelerate without changing their order or amount',()=>{
  for(const options of [{},{slow:true},{quick:true}]) {
    for(const id of ['epic','skills','rescue','duet']) {
      const {items,final,cues,gather,speed}=inspect(Showcase.scene(id),options);
      const chain=cues.filter(c=>c.chain!=null);
      assert(chain.length>=2 && chain.every((c,i)=>c.chain===i));
      assert.equal(gather,cues.find(c=>c.kind==='final').gather);
      assert(Math.abs(final-gather-165*speed)<=1);
      const phrases=[items.filter(e=>e.kind==='stone'),[...chain,{at:gather}],
        items.filter(e=>e.kind==='land')];
      for(const phrase of phrases) {
        const gaps=phrase.slice(1).map((e,i)=>e.at-phrase[i].at);
        assert(gaps.every((gap,i)=>gap>0 && (!i || gap<gaps[i-1])),id+' '+gaps);
      }
      assert.deepEqual(cues.filter(c=>c.kind==='return').map(c=>c.index),phrases[2].map(e=>e.index));
      if(id==='epic') {
        assert.deepEqual(cues.filter(c=>c.rank).map(c=>c.rank),[1,2,3,4]);
        assert.deepEqual(cues.filter(c=>c.pair).map(c=>c.pair),[1,2]);
      }
    }
  }
});

test('the first two skills keep their reading time across preceding terrain and intervening pieces',()=>{
  for(const options of [{},{slow:true},{quick:true}]) {
    const {items,gather,speed}=inspect(Showcase.scene('epic'),options);
    const skills=items.filter(e=>e.skill || e.tag==='duet');
    assert.deepEqual(skills.map(e=>e.label),['临渊','飞星','揽月借位','破釜','贪狼','星落天涯','孤注一掷']);
    const holds=skills.map(e=>Math.min(gather,items[items.indexOf(e)+1].at)-e.at);
    for(const [i,ms] of [500,400,295,210,155,120,100].entries()) {
      assert(Math.abs(holds[i]-ms*speed)<=1);
    }
    const three=inspect(Showcase.scene('skills'),options);
    const chain=three.cues.filter(c=>c.chain!=null);
    assert.deepEqual(chain.map(c=>c.kind),['add','multiply','multiply','skill']);
    for(const [i,ms] of [500,450,400,295].entries()) {
      assert(Math.abs((chain[i+1]?.at??three.gather)-chain[i].at-ms*speed)<=1);
    }
  }
});

test('a crowded chain preserves its opening beat without delaying the finale',()=>{
  // Seed 114, lock opening, turn 47. Five payoffs separate echo from forge.
  const plan=Payout.plan({
    i:36,lines:[[0,9,18,27,36]],removed:[0,9,18],returned:2,points:827,
    tiles:{gold:0,spring:0},effects:['echo','forge','heal'],gold:true,decay:0,healBonus:1,
    streak:3,streakBonus:50,omenHit:{kind:'twins',i:36},omenBonus:75,
    traceHit:{i:18},traceBonus:212,schoolHit:{id:'wood',level:2,value:90}
  });
  for (const [options,gather,final,duration] of [
    [{},2625,2790,3950],[{slow:true},5906,6278,8888],[{quick:true},1672,1760,2094]
  ]) {
    const clock=Bloom.timeline(plan,{tone:'streak'},options);
    const chain=clock.cues.filter(c=>c.chain!=null);
    const gaps=chain.map((cue,i)=>(chain[i+1]?.at??clock.gather)-cue.at);
    assert.equal(chain.length,8);
    assert(gaps[0]>=Math.floor(350*clock.speed));
    assert(gaps.every((gap,i)=>gap>0 && (!i || gap<gaps[i-1])));
    assert.deepEqual([clock.gather,clock.final,clock.duration],[gather,final,duration]);
  }
});

test('ordinary clears and single-skill effects keep their speed and skip the wind-up',()=>{
  for(const [id,duration] of [['plain',894],['cross',1307],['omen',1627],['peak',1895]]) {
    const clock=inspect(Showcase.scene(id));
    assert.equal(clock.duration,duration);
    assert.equal(clock.gather,undefined);
    assert(clock.cues.every(c=>c.chain==null));
  }
});

test('heat tracks only points already shown and survives support skills at every speed',()=>{
  for(const options of [{},{quick:true},{slow:true}]) {
    const {items,cues}=inspect(Showcase.scene('epic'),options);
    const heatAt=total=>cues[items.findIndex(e=>e.total===total)].heat;
    const heat=[200,500,1000,3000,6000,12000,12120,12300].map(heatAt);
    assert.equal(heat[0],0);
    assert(heat.every((h,i)=>h<=1 && (!i || h>heat[i-1])));
    assert.equal(cues.find(c=>c.kind==='final').heat,heat.at(-1));
    const three=inspect(Showcase.scene('skills'),options);
    const tail=three.cues.slice(three.cues.findIndex(c=>c.kind==='skill')-1);
    assert.deepEqual(tail.slice(0,3).map(c=>c.kind),['multiply','skill','final']);
    assert(tail[0].heat>0 && tail.slice(1,3).every(c=>c.heat===tail[0].heat));
    assert(tail.slice(3).every(c=>c.kind==='return' && !c.heat));
  }
  assert(inspect(Showcase.scene('plain')).cues.every(c=>!c.heat));
});

test('the record boost starts above a tie, without changing the score, tempo or recovery',()=>{
  const scene=Showcase.scene('epic');
  const normal=inspect(scene);
  for(const peak of [0,500,1000,12000,12120,12300,12301]) {
    const clock=inspect(scene,{peak});
    assert.deepEqual(clock.items,normal.items);
    assert.equal(clock.duration,normal.duration);
    const crossing=peak && clock.items.find(e=>e.total>peak);
    for(const [i,c] of clock.cues.entries()) {
      assert.equal(c.heat,normal.cues[i].heat);
      assert.equal(!!c.best,!!crossing && c.at>=crossing.at && c.at<=clock.final);
    }
  }
});

test('a run record ignites once on crossing the prior peak, independent of career best',()=>{
  const scene=Showcase.scene('skills');
  for(const peak of [0,100,299,600,1799,1800,2000]) {
    const clock=inspect(scene,{peak});
    const best=peak>0 && peak<1800;
    assert.equal(clock.best,best);
    const at=best?clock.items.find(e=>e.total>peak).at:undefined;
    assert.equal(clock.ignite,at);
    assert.deepEqual(clock.cues.filter(c=>c.ignite).map(c=>c.at),best?[at]:[]);
    assert.equal(clock.cues.find(c=>c.kind==='final').best,best);
  }
  const {before,move}=scene;
  const still=Bloom.timeline(Payout.plan(move.black,before),M.explain(move.black,before,move.state),
    {peak:240,reduce:true});
  assert(still.best && !still.items.length && still.cues.length===1 && still.ignite==null);
});

test('reduced motion supersedes speed settings and only plays a single closing chord',()=>{
  for (const {id} of Showcase.list) {
    const {before,move:{black:b,state}} = Showcase.scene(id);
    const plan = Payout.plan(b,before), award = M.explain(b,before,state);
    for (const speed of [{quick:true},{slow:true},{}]) {
      const clock = Bloom.timeline(plan,award,{...speed,reduce:true});
      assert(clock.still && clock.duration>0 && clock.duration<=600);
      assert.equal(clock.final,0);
      assert.deepEqual(clock.items,[]);
      assert.deepEqual(clock.cues,[{kind:'final',at:0,tone:award.tone||'clear'}]);
    }
  }
});

test('a personal best preserves the original moment and upgrades its closing chord',()=>{
  const scene = Showcase.scene('rescue');
  const record = inspect(scene,{record:true});
  assert.equal(record.tier,5);
  assert.equal(record.title,inspect(scene).title);
  assert.equal(record.cues.find(c=>c.kind==='final').tone,'peak');
});

test('a four-way clear fits the playback cap even with many returns or no removals',()=>{
  const before = G.adventure(42);
  before.bans.fill(null);
  before.terrain.fill(null);
  before.skills = ['cross','heal','moon','greed','storm'];
  before.borrow = [24];
  before.bag = ['gold','normal'];
  for (const delta of [1,6,7,8]) {
    for (const offset of [-3,-2,-1,1,2,3]) before.board[24+delta*offset] = 'normal';
  }
  const move = G.play(before,24);
  assert.equal(move.black.lines.length,4);
  assert(move.black.returned>10 && move.black.points>=2000);
  const clock = inspect({before,move});
  assert.equal(clock.tier,5);
  assert.match(clock.title,/万象归一/);
  assert(clock.stacked && clock.duration<=4350);
  assert.equal(clock.items.filter(e=>e.i===24 && e.kind==='stone').length,4);

  before.skills = [];
  before.bag[0] = 'anchor';
  before.board = before.board.map(p=>p && 'anchor');
  const anchored = G.play(before,24);
  assert.equal(anchored.black.returned,0);
  assert.equal(inspect({before,move:anchored}).items.at(-1).kind,'final');
});

test('the score ribbon avoids a winning row and gives priority to the pivot on a vertical line',()=>{
  const xy = i=>[i%7*13+11,Math.floor(i/7)*13+11];
  for (const [i,expected] of [[0,84],[42,16]]) {
    const lines = [[0,1,2,3,4].map(dx=>i+dx)];
    assert.equal(Bloom.side({i,lines},xy),expected);
    assert.equal(Bloom.side({i,lines:[[0,7,14,21,28,35,42]]},xy),expected);
  }
});

test('illustrated finales and their chords follow the receipt, even under another title',()=>{
  for(const id of ['epic','duet','rescue','peak','plain','cross']) {
    const {before,move}=Showcase.scene(id);
    const plan=Payout.plan(move.black,before);
    const award={...M.explain(move.black,before,move.state),title:'金乌破阵'};
    for(const slow of [true,false]){
      const clock=Bloom.timeline(plan,award,{slow});
      const route=({duet:'duet',rescue:'rescue',epic:'epic',peak:'epic'})[id];
      assert.equal(Bloom.finale(plan,award),route);
      assert.equal(clock.route,route);
      assert.equal(clock.cues.find(c=>c.kind==='final').route,route);
      const hit=id==='rescue'?clock.items.filter(e=>e.kind==='land').at(-1).at:clock.final;
      assert.equal(clock.climax,hit);
      if(['duet','epic','rescue'].includes(id)) assert(clock.duration-hit>=clock.speed*1000);
    }
    for(const opts of [{quick:true},{reduce:true}]) {
      const short=Bloom.timeline(plan,award,opts);
      assert.equal(short.route,undefined);
      assert(!short.cues.some(c=>c.route));
    }
  }
});

test('a recovered last stone can supersede a thousand points, never a ten-thousand point clear',()=>{
  const {before,move}=Showcase.scene('rescue');
  const plan=Payout.plan(move.black,before);
  const award={rescued:true,tone:'peak',title:'一手千钧'};
  const route=overrides=>Bloom.timeline({...plan,...overrides},award).route;
  assert.equal(route({total:1350}),'rescue');
  assert.equal(route({total:12300}),'epic');
  assert.equal(route({returned:0,returns:[],reclaimed:1}),undefined);
  for(const n of [1,3,7,11]) {
    const clock=Bloom.timeline({...plan,returned:n,returns:[{label:'基础回收',count:n}]},award);
    const notes=clock.cues.filter(c=>c.kind==='return');
    assert.equal(notes.length,n);
    assert.equal(clock.climax,notes.at(-1).at);
    assert(Math.abs(clock.duration-clock.climax-1020)<=1);
  }
});

test('three triggered skills can light the constellation without inventing a pair reward',()=>{
  const {before,move}=Showcase.scene('skills');
  const plan=Payout.plan(move.black,before);
  const clock=Bloom.timeline({...plan,total:900},{title:'连五'});
  assert.equal(clock.route,'duet');
  assert(!clock.items.some(e=>e.tag==='duet'));
  assert.deepEqual(clock.items.filter(e=>e.total).map(e=>e.total),plan.steps.map(e=>e.total));
});
