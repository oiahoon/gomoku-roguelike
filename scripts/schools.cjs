'use strict';
// node scripts/schools.cjs [seeds per bag=50] [first seed=101]
// Reproduce the v1.27 study-only baseline. Use simplify.cjs to compare
// v1.28 natural formation with the same opening and ordinary drafts.
// Same openings, board upgrade policy and move heuristics across all routes.
// No risk or legendary picks. Only the skill priority changes. Scores include
// the effects of different skills on later moves, not just the school bonus.
const assert=require('node:assert/strict');
const engine=require('../engine.js');
const G={...engine,upgrade:(s,kind,target)=>engine.upgrade(s,kind,target,false)};
const Schools=require('../schools.js');
const {select,upgrade}=require('./adventure.cjs');
const count=Number(process.argv[2]??50), first=Number(process.argv[3]??101);
assert(Number.isSafeInteger(count) && count>0 && Number.isSafeInteger(first) && first>=0 && first+count<=2**32);
const bags=['plain','gold','lock','anchor'];
const routes=['control',...Schools.list.map(d=>d.id)];

function pick(s,survival,id) {
  if(id!=='control') {
    if(Schools.can(s,id)) return G.upgrade(s,'school',id);
    const missing=Schools.info(s,id).next;
    if(missing && G.offers(s).includes(missing)) return G.upgrade(s,missing);
  }
  return upgrade(s,survival,G);
}

function play(seed,bag,survival,id) {
  let s=G.adventure(seed,bag,24);
  let formed=0,mastered=0,firstHit=0,bonus=0,hits=0;
  let x0=0,y0=0,previous=null,streak=0,points=0,most=0,linePoints=0;
  while(!s.over) {
    assert(s.turn<300,'Unfinished run '+[seed,bag,survival,id]);
    const {s:before,move}=select(s,survival);
    const {state:next,black}=G.play(before,move.i,move.slot);
    assert.equal(next.turn,before.turn+1);
    assert.equal(next.score-before.score,move.points);
    assert.equal(black.points,move.points);
    if(black.schoolHit) {
      assert.equal(black.schoolHit.id,id);
      assert(formed && formed<next.turn);
      firstHit ||= next.turn;
      bonus+=black.schoolHit.value;
      hits++;
    }
    if(black.points) {
      // Consecutive clears, ignoring quiet turns. Multi-line moves break
      // the streak. Compare coordinates before any board expansions.
      const key=black.lines.length===1 ? black.lines[0].map(i=>
        [i%before.w-x0,Math.floor(i/before.w)-y0].join(',')).join('|') : null;
      if(!key || key!==previous) {streak=0;points=0}
      previous=key;
      if(key) {
        streak++;
        points+=black.points;
        if(streak>most) {most=streak;linePoints=points}
      }
    }
    s=next.reward?pick(next,survival,id):next;
    assert(s && !s.reward,'Unresolved reward '+[seed,bag,survival,id]);
    if(s.w>before.w && s.event.edge==='W') x0++;
    if(s.h>before.h && s.event.edge==='N') y0++;
    if(s.school && next.reward) {
      assert(Schools.valid(s));
      const {level}=Schools.info(s);
      if(level>=2) formed ||= s.turn;
      if(level===3) mastered ||= s.turn;
    }
  }
  assert(hits<=3 && bonus<=s.score);
  assert.equal(hits,s.school?.hits??0);
  assert.equal(bonus,s.school?.bonus??0);
  return {seed,bag,survival,score:s.score,turn:s.turn,formed,mastered,
    firstHit,hits,bonus,most,linePoints};
}

const runs=Object.fromEntries(routes.map(id=>[id,[]]));
for(const bag of bags) for(let seed=first;seed<first+count;seed++) {
  for(const survival of [false,true]) for(const id of routes) {
    const r=play(seed,bag,survival,id);
    runs[id].push(r);
    r.delta=r.score-runs.control.at(-1).score;
  }
}

const sum=(arr,k)=>arr.reduce((v,r)=>v+r[k],0);
const mean=(arr,k)=>+(sum(arr,k)/arr.length).toFixed(1);
function median(arr,k) {
  const a=arr.map(r=>r[k]).sort((a,b)=>a-b);
  return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null;
}
const max=(arr,k)=>arr.reduce((a,b)=>a[k]>=b[k]?a:b);
const report={},examples={},split={};
for(const id of routes) {
  const rows=runs[id];
  const n=fn=>rows.filter(fn).length;
  const top=max(rows,'score'), repeat=max(rows,'most');
  const tag=r=>[r.seed,r.bag,r.survival?'survival':'score'].join('/');
  const p90=rows.map(r=>r.score).sort((a,b)=>a-b)[Math.ceil(rows.length*.9)-1];
  report[id]={median:median(rows,'score'),mean:mean(rows,'score'),p90,max:top.score,
    turns:mean(rows,'turn'),maxTurns:max(rows,'turn').turn,medianDelta:median(rows,'delta'),
    higher:n(r=>r.delta>0),lower:n(r=>r.delta<0),formed:n(r=>r.formed),mastered:n(r=>r.mastered),
    activated:n(r=>r.hits),three:n(r=>r.hits===3),meanBonus:mean(rows,'bonus'),
    same3:n(r=>r.most>=3),same5:n(r=>r.most>=5)};
  examples[id]={high:tag(top),score:top.score,bonus:top.bonus,repeat:tag(repeat),
    streak:repeat.most,linePoints:repeat.linePoints,total:repeat.score,
    formedAt:median(rows.filter(r=>r.formed),'formed'),hitAt:median(rows.filter(r=>r.hits),'firstHit')};
  for(const survival of [false,true]) {
    const subset=rows.filter(r=>r.survival===survival);
    const values={};
    for(const bag of bags) {
      const group=subset.filter(r=>r.bag===bag);
      values[bag]=median(group,'score');
    }
    split[id+(survival?'/survival':'/score')]={...values,overall:median(subset,'score'),
      formed:subset.filter(r=>r.formed).length,activated:subset.filter(r=>r.hits).length};
  }
}
console.log('Seeds '+first+'..'+(first+count-1)+', '+runs.control.length+' runs per route, '+
  routes.length*runs.control.length+' total. Higher/lower are paired with control. Formation, hits and streaks count runs.');
console.table(report);
console.log('Score medians by policy and starter. Formation and activation counts per policy.');
console.table(split);
console.log('Highest score, longest single-line streak, median formation and first hit turns among runs reaching each.');
console.table(examples);
