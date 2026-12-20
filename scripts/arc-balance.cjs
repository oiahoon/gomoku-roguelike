// node scripts/arc-balance.cjs [seeds per bag and strategy, default 125] [first seed]
// Each worker plays a complete version against the same openings. The two
// policies are the established immediate-score and survival baselines. Neither
// seeks out specific combinations or uses the optional endgame shortcut.
// A separate v23 sample changes only the scoring policy's skill draft.
'use strict';
const assert=require('node:assert/strict');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const G=require('../engine.js');
const {pairs}=require('../arts.js');
const {select,upgrade}=require('./adventure.cjs');
// v1.11–1.16 predate automatic schools, including the original v23
// economy. Use the same ordinary-pick branch as those recorded replays.
const legacy = {...G, upgrade:(s,kind,target) => G.upgrade(s,kind,target,false)};
const bags=['plain','gold','lock','anchor'];
const versions=[19,20,21,22,23];
const count=Number(process.argv[2]??125),first=Number(process.argv[3]??1);
assert(Number.isSafeInteger(count) && count>0 && Number.isSafeInteger(first) && first>=0 && first+count<=2**32);
const layers=['trace','duet','spirit','omen'];
const counters=['trace','precise','duet','evergreen','starfall','wager','reversal','awake',
  'moon','flame','thunder','spirit','enhanced','omen','meteor','threeStars','twins','tide'];

// A completed pair is worth more than picking its first half. Keep the
// existing draft order as tie breaker and leave board upgrades unchanged.
function seekPair(s) {
  const options=G.offers(s);
  const possible=pairs.filter(pair=>!pair.skills.every(id=>s.skills.includes(id)));
  const completes=options.find(id=>possible.some(pair=>pair.skills.includes(id) &&
    pair.skills.every(other=>id===other || s.skills.includes(other))));
  const pick=completes || options.find(id=>possible.some(pair=>pair.skills.includes(id)));
  return pick ? legacy.upgrade(s,pick) : upgrade(s,false,legacy);
}

function play(seed,starter,survival,version,pursuit=false) {
  let s=G.adventure(seed,starter,version);
  const hits={},bonus={trace:0,duet:0,spirit:0,omen:0},learned={};
  let firstHit=0, firstBonus=0;
  function hit(id) { hits[id]=(hits[id]||0)+1; }
  while(!s.over) {
    assert(s.turn<300,'Unfinished run '+[version,starter,seed,survival]);
    const {s:before,move}=select(s,survival);
    const {state:next,black:b}=G.play(before,move.i,move.slot);
    assert.equal(next.score-before.score,move.points);
    let sum=0;
    for (const [index,id] of layers.entries()) {
      const value=b[id+'Bonus']||0;
      if (value) {
        assert(version>=20+index && Number.isSafeInteger(value) && value>0);
        hit(id);
        bonus[id]+=value;
        sum+=value;
      }
    }
    assert.equal(sum,b.extra??0);
    if (sum && !firstBonus) firstBonus=next.turn;
    if ((sum || b.spiritHit?.awake) && !firstHit) firstHit=next.turn;
    if (b.traceHit?.precise) hit('precise');
    for (const id of b.duets||[]) hit(id);
    if (b.spiritHit?.awake) {
      hit('awake');
      hit(b.spiritHit.form);
    }
    if (b.spiritBonus>120) hit('enhanced');
    if (b.omenBonus) {
      hit(b.omenHit.kind);
      if (b.omenHit.kind==='meteor' && b.omenHit.count===3) hit('threeStars');
    }
    s=!next.reward ? next : pursuit ? seekPair(next) : upgrade(next,survival,legacy);
    assert(s && !s.reward);
    if (next.reward && version>=21) for (const pair of pairs) {
      if (pair.skills.every(id=>s.skills.includes(id))) learned[pair.id]??=s.clears;
    }
  }
  assert((hits.awake||0)<=1 && (hits.spirit||0)<=(hits.awake||0));
  return {seed,starter,hits,bonus,learned,firstHit,firstBonus,score:s.score,turns:s.turn,
    clears:s.clears,peak:s.peak,dry:s.dry,stuck:s.over==='stuck'};
}

const rounded=x=>Number(x.toFixed(2));
function stats(list) {
  const n=list.length;
  if (!n) return null;
  list.sort((a,b)=>a-b);
  const sum=list.reduce((a,b)=>a+b,0);
  return {sum,mean:rounded(sum/n),median:(list[(n-1)>>1]+list[n>>1])/2,
    p95:list[Math.ceil(.95*n)-1],max:list.at(-1)};
}
function report(runs,details=true) {
  const n=runs.length,pct=fn=>rounded(100*runs.filter(fn).length/n);
  const result={games:n};
  for (const key of ['score','turns','clears','peak','dry']) result[key]=stats(runs.map(r=>r[key]));
  result.ratesPct={tail8:pct(r=>r.dry>=8),tail12:pct(r=>r.dry>=12),
    stuck:pct(r=>r.stuck),endless:pct(r=>r.clears>=21),peak1k:pct(r=>r.peak>=1000),
    peak2k:pct(r=>r.peak>=2000),peak10k:pct(r=>r.peak>=10000),
    firstBy15:pct(r=>r.firstHit>0 && r.firstHit<=15),
    firstBonusBy15:pct(r=>r.firstBonus>0 && r.firstBonus<=15)};
  if (!details) return result;
  result.firstHit=stats(runs.map(r=>r.firstHit).filter(Boolean));
  result.firstBonus=stats(runs.map(r=>r.firstBonus).filter(Boolean));
  result.effects={};
  for (const id of counters) {
    const times=runs.map(r=>r.hits[id]||0);
    const effect={...stats(times),games:times.filter(Boolean).length,reachPct:pct(r=>r.hits[id])};
    if (layers.includes(id)) {
      effect.points=runs.reduce((a,r)=>a+r.bonus[id],0);
      effect.scoreSharePct=rounded(100*effect.points/result.score.sum);
    }
    result.effects[id]=effect;
  }
  result.pairs={};
  for (const {id} of pairs) {
    const acquired=runs.filter(r=>r.learned[id]);
    const remaining=acquired.map(r=>r.clears-r.learned[id]);
    const won=acquired.filter(r=>r.hits[id]),example=won[0];
    assert.equal(won.length,result.effects[id].games);
    result.pairs[id]={learned:acquired.length,learnedPct:rounded(100*acquired.length/n),
      zeroClearsLeft:remaining.filter(n=>!n).length,clearsLeft:stats(remaining),
      hitPctWhenLearned:acquired.length ? rounded(100*won.length/acquired.length) : null,
      example:example ? {seed:example.seed,starter:example.starter} : null};
  }
  result.anyPairPct=pct(r=>Object.keys(r.learned).length);
  return result;
}

if (!isMainThread) {
  const all=[],version=workerData.version;
  const result={};
  for (const survival of [false,true]) {
    const runs=[];
    for (const bag of bags) for (let i=0;i<workerData.count;i++)
      runs.push(play(workerData.first+i,bag,survival,version));
    result[survival?'survival':'score']=report(runs);
    all.push(...runs);
  }
  result.all=report(all);
  result.bags=Object.fromEntries(bags.map(bag=>[bag,report(all.filter(r=>r.starter===bag),false)]));
  if (version===23) {
    const pursuit=[];
    for (const bag of bags) for (let i=0;i<workerData.count;i++)
      pursuit.push(play(workerData.first+i,bag,false,version,true));
    result.pursuit=report(pursuit);
    const delta=metric=>rounded(100*(result.pursuit[metric].sum/result.score[metric].sum-1));
    result.pursuit.changePct={scoreVsScorePolicy:delta('score'),turnsVsScorePolicy:delta('turns')};
  }
  parentPort.postMessage(result);
} else {
  const series=versions.map(version=>new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:{version,first,count}});
    worker.on('message',resolve);
    worker.on('error',reject);
    worker.on('exit',code=>{if(code) reject(Error('Worker exited '+code))});
  }));
  Promise.all(series).then(rows=>{
    for (const [i,row] of rows.entries()) for (const key of ['score','survival','all']) {
      const delta=(metric,baseline)=>rounded(100*(row[key][metric].sum/rows[baseline][key][metric].sum-1));
      row[key].changePct={scoreVsPrev:delta('score',Math.max(0,i-1)),turnsVsPrev:delta('turns',Math.max(0,i-1)),
        scoreVsBase:delta('score',0),turnsVsBase:delta('turns',0)};
    }
    console.log(JSON.stringify({first,count,bags,versions:Object.fromEntries(versions.map((v,i)=>[v,rows[i]]))},null,2));
  });
}
