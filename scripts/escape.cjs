'use strict';
// Same instant-score policy and reward order as metrics.cjs. On the paired
// run, take an offered two-move route. Never peek at the next draw.
const G=require('../engine.js');
const I=require('../insight.js');
const {choose}=require('./balance.cjs');
const assert=require('node:assert/strict');
const count=Number(process.argv[2]||500);
function run(seed,assist) {
  let s=G.adventure(seed), last=0, hints=0, fusions=0;
  while(!s.over) {
    assert(s.turn<300);
    let plan=assist && I.escape(s);
    if(plan) {
      hints++;
      if(plan.fuse) { s=G.fuse(s,'lock'); fusions++; }
    }
    const {i,slot}=plan || choose(G,s);
    s=G.play(s,i,slot).state;
    if(plan) assert(plan.ends.some(j=>G.preview(s,j)?.points),'Missed promise at '+seed+' / '+s.turn);
    if(!s.dry) last=s.turn;
    if(s.reward) s=G.upgrade(s,G.offers(s)[0]||'gold') || G.upgrade(s,'edge','E') || G.upgrade(s,'edge','S');
  }
  return {turn:s.turn,score:s.score,dry:s.turn-last,hints,fusions};
}
const median=(runs,key)=> {
  const a=runs.map(s=>s[key]).sort((a,b)=>a-b);
  return (a[Math.floor(count/2)]+a[Math.floor((count-1)/2)])/2;
};
for(const assist of [false,true]) {
  const runs=Array.from({length:count},(_,i)=>run(i+1,assist));
  console.log({assist,count,score:median(runs,'score'),turn:median(runs,'turn'),
    hints:runs.reduce((n,s)=>n+s.hints,0),crafts:runs.reduce((n,s)=>n+s.fusions,0),
    dry8:runs.filter(r=>r.dry>=8).length/count});
}
