// node scripts/festival.cjs [six-day rotations, default 60]
// Pair each date with the same plain seed under both existing black policies.
// No server or local game data is accessed.
'use strict';
const assert=require('node:assert/strict');
const G=require('../engine.js');
const F=require('../festival.js');
const {select,upgrade}=require('./adventure.cjs');
const cycles=Number(process.argv[2]??60);
assert(Number.isSafeInteger(cycles) && cycles>0);
const results=[];
function play(initial,survival) {
  let s=initial;
  while(!s.over) {
    assert(s.turn<300,'Unfinished '+initial.seed);
    const {s:before,move}=select(s,survival);
    const next=G.play(before,move.i,move.slot).state;
    assert.equal(next.score-before.score,move.points);
    s=next.reward?upgrade(next,survival):next;
    assert(s && !s.reward,'Unresolved upgrade '+initial.seed);
  }
  return {turn:s.turn,score:s.score,clears:s.clears,dry:s.dry};
}
for(let day=0;day<6*cycles;day++) {
  const date=new Date(Date.parse('2026-12-19')+86400000*day).toISOString().slice(0,10);
  const base=G.adventure(Number(date.replaceAll('-','')));
  const special=F.open(base,date);
  for(const survival of [false,true]) results.push({id:F.rule(date).id,survival,
    plain:play(base,survival),festival:play(special,survival)});
}
function summary(rows) {
  const avg=(a,key)=>Number((a.reduce((sum,row)=>sum+row[key],0)/a.length).toFixed(2));
  const percentile=(a,key,q)=>a.map(r=>r[key]).sort((x,y)=>x-y)[Math.ceil(a.length*q)-1];
  const pair=fn=>['plain','festival'].map(kind=>fn(rows.map(r=>r[kind]))).join(' → ');
  return {dates:rows.length/2,scoreMean:pair(a=>avg(a,'score')),scoreP50:pair(a=>percentile(a,'score',.5)),
    turnsMean:pair(a=>avg(a,'turn')),turnsP90:pair(a=>percentile(a,'turn',.9)),
    turnsMax:pair(a=>percentile(a,'turn',1)),clearsMean:pair(a=>avg(a,'clears')),
    finalDryP90:pair(a=>percentile(a,'dry',.9)),zero:pair(a=>a.filter(r=>!r.score).length)};
}
console.log('Plain → daily. '+results.length*2+' games including both policies.');
console.table({...Object.fromEntries([...new Set(results.map(row=>row.id))].map(id=>
  [id,summary(results.filter(row=>row.id===id))])),overall:summary(results)});
