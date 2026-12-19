'use strict';
// node scripts/paths.cjs [seed count per bag, default 50] [first seed]
// Same seed, starting bag and move policy across all six routes. Only choices
// at reward prompts differ. This estimates pacing under two fixed policies.
const assert=require('node:assert/strict');
const G=require('../engine.js');
const Paths=require('../paths.js');
const Payout=require('../payout.js');
const {select,upgrade}=require('./adventure.cjs');
const count=Number(process.argv[2]??50), first=Number(process.argv[3]??1);
assert(Number.isSafeInteger(first) && first>=0 && first+count<=2**32);
const bags=['plain','gold','lock','anchor'];
const routes=['control','risk','inscribe','terrain','legend','combined'];

// Prefer intersections shared by the most promising open five-stone lines.
// No search over hidden draws, white replies or alternative random outcomes.
function targets(s) {
  const weight=[1,7,38,240,2400], scores=s.board.map(()=>0);
  for(const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]) {
    for(let i=0;i<s.board.length;i++) {
      const endY=Math.floor(i/s.w)+4*dy;
      if(i%s.w+4*dx>=s.w || endY<0 || endY>=s.h) continue;
      const path=Array.from({length:5},(_,k)=>i+k*(dx+dy*s.w));
      if(path.some(j=>s.board[j]==='white' || s.bans[j]==='black')) continue;
      const black=path.filter(j=>s.board[j]).length;
      if(black<5) for(const j of path) scores[j]+=weight[black];
    }
  }
  return s.board.map((_,i)=>i).sort((a,b)=>scores[b]-scores[a]);
}

function pick(s,survival,route) {
  const seek=id=>route===id || route==='combined';
  if((s.clears===2 && seek('inscribe')) || (s.clears===4 && seek('terrain'))) {
    const kind=s.clears===2?'inscribe':survival?'well':'mine';
    const i=targets(s).find(index=>Paths.can(s,kind,index));
    if(i!==undefined) return G.upgrade(s,kind,i);
  }
  if(seek('legend') && Paths.legend(s)) return G.upgrade(s,'legend');
  const normal=upgrade(s,survival);
  if(seek('risk') && Paths.risk(s)) return G.upgrade(s,normal.skills.at(-1),'risk');
  return normal;
}

function play(seed,bag,survival,route) {
  let s=G.adventure(seed,bag);
  const hits={inscribe:0,risk:0,legend:0};
  let bonus=0,harmony=false;
  let x0=0,y0=0,previous=null,streak=0,points=0,most=0,linePoints=0;
  while(!s.over) {
    assert(s.turn<300,'Unfinished run '+[seed,bag,survival,route]);
    const {s:before,move}=select(s,survival);
    const {state:next,black}=G.play(before,move.i,move.slot);
    assert.equal(next.turn,before.turn+1);
    assert.equal(next.score-before.score,move.points);
    assert.equal(black.points,move.points);
    if(black.points) {
      assert.equal(Payout.plan(black,before)?.total,black.points);
      // Compare consecutive scoring moves in the opening coordinate system.
      // A multi-line clear breaks the chain. Non-scoring turns do not.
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
    if(black.boons?.length>1) harmony=true;
    for(const {id,value} of black.boons||[]) {
      assert(Object.hasOwn(hits,id) && Number.isSafeInteger(value) && value>0);
      hits[id]++;
      bonus+=value;
    }
    s=next.reward?pick(next,survival,route):next;
    assert(s && !s.reward,'Unresolved reward '+[seed,bag,survival,route]);
    if(s.w>before.w && s.event.edge==='W') x0++;
    if(s.h>before.h && s.event.edge==='N') y0++;
  }
  const {mark,risk,site,legend}=s.path||{};
  assert(hits.inscribe<=2 && hits.risk<=1 && hits.legend<=3 && bonus<=s.score);
  assert.equal(hits.risk,Number(risk?.status==='won'));
  assert.equal(hits.inscribe,mark?.level??0);
  assert.equal(hits.legend,legend?.hits??0);
  assert.equal(bonus,s.path?.bonus??0);
  return {seed,bag,survival,most,linePoints,score:s.score,turn:s.turn,dry:s.dry,clears:s.clears,
    hits,bonus,harmony,inscribed:!!mark,risk:risk?.id,legend:legend?.id,terrain:site?.kind,used:site?.spent};
}

const runs=Object.fromEntries(routes.map(key=>[key,[]]));
for(const bag of bags) for(let seed=first;seed<first+count;seed++) {
  for(const survival of [false,true]) for(const route of routes)
    runs[route].push(play(seed,bag,survival,route));
}
const round=n=>Number(n.toFixed(2));
const report={};
for(const route of routes) {
  const rows=runs[route];
  const mean=k=>round(rows.reduce((sum,r)=>sum+r[k],0)/rows.length);
  const p90=k=>rows.map(r=>r[k]).sort((a,b)=>a-b)[Math.ceil(rows.length*.9)-1];
  const n=fn=>rows.filter(fn).length;
  report[route]={score:mean('score'),score90:p90('score'),turns:mean('turn'),turn90:p90('turn'),
    longest:Math.max(...rows.map(r=>r.turn)),dry90:p90('dry'),clears:mean('clears'),bonus:mean('bonus'),
    higher:n((r,i)=>r.score>runs.control[i].score),lower:n((r,i)=>r.score<runs.control[i].score)};
}
console.log('Seeds '+first+'..'+(first+count-1)+', '+runs.control.length+' runs per route, '+
  routes.length*runs.control.length+' total. Control uses the original upgrade choices.');
console.table(report);
for(const survival of [false,true]) {
  const rows=runs.combined.filter(r=>r.survival===survival);
  const base=runs.control.filter(r=>r.survival===survival);
  const pair=k=>[base,rows].map(arr=>round(arr.reduce((sum,r)=>sum+r[k],0)/arr.length)).join(' -> ');
  const n=fn=>rows.filter(fn).length;
  console.log(survival?'Survival, combined':'Score, combined',{score:pair('score'),turns:pair('turn'),
    inscribed:n(r=>r.inscribed),firstHit:n(r=>r.hits.inscribe>=1),secondHit:n(r=>r.hits.inscribe===2),
    terrain:n(r=>r.terrain),used:n(r=>r.used),risk:n(r=>r.risk),won:n(r=>r.hits.risk),
    legend:n(r=>r.legend),activated:n(r=>r.hits.legend),harmony:n(r=>r.harmony)});
}
// Compare only matched openings where the route was actually available.
const effects={};
const sites=[{id:'mine',name:'金脉'},{id:'well',name:'泉眼'}];
for(const [route,choices] of [['risk',Paths.risks],['legend',Paths.legends],['terrain',sites]]) {
  const pairs=runs[route].map((r,i)=>({...r,diff:r.score-runs.control[i].score,
    extraTurns:r.turn-runs.control[i].turn}));
  for(const {id,name} of choices) {
    const rows=pairs.filter(r=>r[route]===id);
    if(!rows.length) continue;
    const mean=fn=>round(rows.reduce((sum,r)=>sum+fn(r),0)/rows.length);
    const hits=r=>route==='terrain'?Number(r.used):r.hits[route];
    effects[name]={picked:rows.length,activated:rows.filter(hits).length,
      meanHits:mean(hits),pathBonus:mean(r=>r.bonus),
      scoreDelta:mean(r=>r.diff),turnDelta:mean(r=>r.extraTurns)};
  }
}
console.log('Single choices by offer. Deltas include changes in later decisions and game length.');
console.table(effects);

const repeats={};
for(const route of routes) {
  const rows=runs[route];
  const best=rows.reduce((a,b)=>a.most>=b.most?a:b);
  repeats[route]={atLeast3:rows.filter(r=>r.most>=3).length,atLeast5:rows.filter(r=>r.most>=5).length,
    longest:best.most,seed:best.seed,bag:best.bag,policy:best.survival?'survival':'score',
    linePoints:best.linePoints,score:best.score};
}
console.log('Same single line on consecutive clears. Counts are runs. Example is the first longest streak.');
console.table(repeats);
