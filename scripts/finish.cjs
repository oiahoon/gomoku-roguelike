// node scripts/finish.cjs [seed count] [first seed]
// Paired late-game measurements on the same plain openings. "manual" strips
// only moves that the optional shortcut would actually resolve. The clock,
// leaderboard and ordinary dry streak always count the entire run.
'use strict';
const assert=require('node:assert/strict');
const G=require('../engine.js'), I=require('../insight.js'), E=require('../endgame.js');
const {select,upgrade}=require('./adventure.cjs');
const n=Number(process.argv[2]||500), start=Number(process.argv[3]||1);
assert(Number.isSafeInteger(n) && n>0 && Number.isSafeInteger(start) && start>=0);
const results={};
function run(seed,survival,version,tips,quick) {
  let s={...G.adventure(seed),rulesVersion:version}, shortcut=0, hints=0;
  while(!s.over) {
    assert(s.turn<300);
    const skip=quick && E.plan(s);
    if(skip) {
      assert(skip.at(-1).state.over && skip.at(-1).state.score===s.score);
      shortcut=skip.length;
      s=skip.at(-1).state;
      break;
    }
    const hint=tips && I.escape(s);
    const {s:before,move}=hint ? {s:hint.fuse?G.fuse(s,'lock'):s,move:hint} : select(s,survival);
    const result=G.play(before,move.i,move.slot);
    if(hint) {
      hints++;
      assert(hint.ends.some(i=>G.preview(result.state,i)?.points));
    }
    s=result.state.reward?upgrade(result.state,survival):result.state;
  }
  return {turn:s.turn,score:s.score,peak:s.peak,dry:s.dry,manual:s.dry-shortcut,shortcut,hints,clears:s.clears};
}
for (const survival of [false,true]) {
  for(const [version,tips,quick] of [[18,false,false],[19,false,false],[19,false,true],[19,true,true]]) {
    const runs=Array.from({length:n},(_,i)=>run(start+i,survival,version,tips,quick));
    const med=k=>{
      const vals=runs.map(x=>x[k]).sort((a,b)=>a-b);
      return (vals[Math.floor((n-1)/2)]+vals[Math.floor(n/2)])/2;
    };
    const pct=(k,v)=>+(100*runs.filter(x=>x[k]>=v).length/n).toFixed(2);
    const sum=k=>runs.reduce((a,r)=>a+r[k],0);
    results[(survival?'survival':'score')+'/'+version+(quick?'/quick':'')+(tips?'/hints':'')]={
      turns:med('turn'),score:med('score'),peak1k:pct('peak',1000),reach21:pct('clears',21),
      dry8:pct('dry',8),dry12:pct('dry',12),meanDry:+(sum('dry')/n).toFixed(2),
      manual8:pct('manual',8),meanManual:+(sum('manual')/n).toFixed(2),
      shortcuts:pct('shortcut',1),skipped:sum('shortcut'),hints:sum('hints')};
  }
}
console.log('Seeds '+start+'..'+(start+n-1)+'. First two columns are medians, skipped and hints are totals. Both shortcut and hint use are optional.');
console.table(results);
