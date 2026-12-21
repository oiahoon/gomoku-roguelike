'use strict';
// node scripts/simplify.cjs [seed count=100] [first seed=101]
// Follow the same two policies as adventure.cjs, with ordinary skill picks
// only. Each run sees its own score previews, so later placements may diverge.
const assert=require('node:assert/strict');
const Game=require('../engine.js'), Schools=require('../schools.js');
const {select,upgrade}=require('./adventure.cjs');
const count=Number(process.argv[2]??100), first=Number(process.argv[3]??101);
assert(Number.isSafeInteger(count) && count>0 && Number.isSafeInteger(first) && first>=0 && first+count<=2**32);
const old={...Game,upgrade:(s,kind,target)=>Game.upgrade(s,kind,target,false)};

function play(seed,bag,survival,g) {
  // Both historical policies use the v1.28 deal, before mandatory formation.
  let state=g.adventure(seed,bag,24), formed=0, mastered=0, prompts=0, early=0, spent=0, picks=0;
  const at=[];
  while(!state.over) {
    assert(state.turn<300,'Unfinished '+[seed,bag,survival]);
    const {s,move}=select(state,survival,g);
    const {state:after}=g.play(s,move.i,move.slot);
    assert.equal(after.score-s.score,move.points);
    state=after;
    if(!after.reward) continue;
    if(after.clears<=5) at[after.clears]=after.turn;
    state=upgrade(after,survival,g);
    assert(state && !state.reward && Schools.valid(state));
    if(g===old) assert(!state.school);
    if(after.skills.length===state.skills.length) continue;
    picks++;
    if(g===old) continue;
    const options=Schools.choices(after,state.skills.at(-1));
    if(options.length>1) {
      prompts++;
      if(after.clears<=5) early++;
      if(after.school?.hits===3) spent++;
    }
    if(options.length) assert.equal(state.school.id,options[0]);
    if(state.school) {
      assert.equal(state.school.uses,0);
      formed ||= state.turn;
      if(Schools.info(state).level===3) mastered ||= state.turn;
    }
  }
  return {score:state.score,turn:state.turn,at,formed,mastered,picks,prompts,early,spent,
    hits:state.school?.hits||0,bonus:state.school?.bonus||0};
}

const paired=[];
for(let seed=first;seed<first+count;seed++) for(const bag of ['plain','gold','lock','anchor']) {
  for(const survival of [false,true]) {
    const before=play(seed,bag,survival,old), after=play(seed,bag,survival,Game);
    paired.push({...after,survival,oldScore:before.score,oldTurn:before.turn,delta:after.score-before.score});
  }
}
function median(data) {
  const a=data.filter(Number.isFinite).sort((x,y)=>x-y);
  return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2:null;
}
const groups={score:paired.filter(r=>!r.survival),survival:paired.filter(r=>r.survival),all:paired};
const compare={},choices={},timing={};
for(const [name,rows] of Object.entries(groups)) {
  const n=f=>rows.filter(f).length;
  const sum=k=>rows.reduce((a,r)=>a+r[k],0);
  const med=k=>median(rows.map(r=>r[k]));
  compare[name]={runs:rows.length,oldMedian:med('oldScore'),newMedian:med('score'),medianDelta:med('delta'),
    higher:n(r=>r.delta>0),same:n(r=>!r.delta),lower:n(r=>r.delta<0),oldTurns:med('oldTurn'),newTurns:med('turn')};
  choices[name]={formed:n(r=>r.formed),mastered:n(r=>r.mastered),activated:n(r=>r.hits),
    meanBonus:+(sum('bonus')/rows.length).toFixed(1),promptedRuns:n(r=>r.prompts),multiple:n(r=>r.prompts>1),
    picks:sum('picks'),prompts:sum('prompts'),firstFive:sum('early'),afterCap:sum('spent')};
  timing[name]=Object.fromEntries([1,2,3,4,5].map(k=>['clear'+k,median(rows.map(r=>r.at[k]))]));
  timing[name].formed=median(rows.map(r=>r.formed||undefined));
}
console.log('Seeds '+first+'..'+(first+count-1)+', ordinary picks, '+2*paired.length+' runs including control.');
console.table(compare);
console.log('Runs with a school or multiple prompts, total skill picks and major-choice prompts. First five counts prompts through clear 5.');
console.table(choices);
console.log('Median reward and formation turns among runs reaching each.');
console.table(timing);
