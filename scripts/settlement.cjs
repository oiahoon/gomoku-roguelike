'use strict';
// node scripts/settlement.cjs [seeds per starter and policy]
const assert = require('node:assert/strict');
const G = require('../engine.js'), Payout = require('../payout.js');
const Moments = require('../moments.js'), Bloom = require('../bloom.js');
const {select,upgrade} = require('./adventure.cjs');
const seeds = Number(process.argv[2] ?? 125);
const Pageant = require('../pageant.js');
const grades=[0,0,0,0], leads={}, frequency={};
let shortestFull=null;
const times = [];
let turns=0, runs=0;

function run(seed,starter,survival) {
  let state=G.adventure(seed,starter);
  while(!state.over) {
    assert(state.turn<300);
    const {s:before,move}=select(state,survival);
    const {state:next,black:b}=G.play(before,move.i,move.slot);
    const plan=Payout.plan(b,before);
    if(!b.points) assert.equal(plan,null);
    else {
      assert.equal(plan.steps.at(-1).total,next.score-before.score);
      assert.equal(plan.total,b.points);
      const award=Moments.explain(b,before,next);
      const clock=Bloom.timeline(plan,award,{peak:before.peak});
      const show=Pageant.select(plan,award,before,b);
      grades[show.grade-1]++;
      if(show.grade===4){
        leads[show.id]=(leads[show.id]||0)+1;
        const {lead,tail,release}=Pageant.timing(show.id,clock);
        assert(lead<=clock.climax && release<tail);
        shortestFull=Math.min(shortestFull??tail,tail);
      }
      const band=before.clears<5?'early':before.clears<21?'middle':'endless';
      (frequency[band]??=[0,0,0,0])[show.grade-1]++;
      assert.equal(clock.best,before.peak>0 && b.points>before.peak);
      assert.equal(clock.cues.filter(c=>c.ignite).length,Number(clock.best));
      if(clock.best) assert.equal(clock.ignite,clock.items.find(e=>e.total>before.peak).at);
      const rescue=clock.route==='rescue';
      if(rescue) {
        assert.equal(before.bag.length,1);
        assert(b.returned>0 && !next.over);
        assert.equal(clock.items.at(-1).at,clock.climax);
        assert.equal(clock.items.at(-1).kind,'land');
        assert(Math.abs(clock.duration-clock.climax-1020)<=1);
      }
      if(plan.skills.length>=2) {
        assert(clock.duration<=(rescue?4900:b.points>=10000?4350:3950));
        const chain=clock.cues.filter(c=>c.chain!=null);
        assert(chain.length && chain.at(-1).at<clock.gather && clock.gather<clock.final);
        assert((chain[1]?.at??clock.gather)-chain[0].at>=350);
      } else assert(clock.duration<(rescue?3950:b.points>=10000?2900:1900));
      assert.equal(clock.items.filter(x=>x.kind==='land').length,b.returned);
      assert.equal(clock.items.filter(x=>x.kind==='stone').length,b.lines.flat().length);
      times.push(clock.duration);
    }
    turns++;
    state=next.reward?upgrade(next,survival):next;
  }
  runs++;
}

for(const starter of ['plain','gold','lock','anchor']) {
  for(const survival of [false,true]) {
    for(let seed=1;seed<=seeds;seed++) run(seed,starter,survival);
  }
}
times.sort((a,b)=>a-b);
console.log({runs,turns,clears:times.length,p50ms:times[Math.floor(times.length*.5)],
  p95ms:times[Math.floor(times.length*.95)],maxMs:times.at(-1)});

console.log({grades,leads,frequency,shortestFull});
