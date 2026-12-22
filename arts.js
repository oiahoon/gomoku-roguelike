// Pure additions to a black clear, shared by previews, playback and ranking.
// The caller maintains trace and echoes on the pre-placement grid, including
// remapping their indices after expansion. Neither reward grants extra stones.
const Arts = (() => {
  'use strict';
  const pairs = Object.freeze([
    {id:'evergreen', name:'生生不灭', skills:['echo','root'], bonus:120,
      description:'留影留下的棋子再次参与连五。'},
    {id:'starfall', name:'星落天涯', skills:['slant','edgewise'], bonus:120,
      description:'一条斜向连五触及棋盘边缘。'},
    {id:'wager', name:'孤注一掷', skills:['storm','greed'], bonus:180,
      description:'落子前余子不超过 3 颗时连五。'},
    {id:'reversal', name:'斗转星移', skills:['seal','cross'], bonus:140,
      description:'封锁棋参与连击或一手多线。'}
  ].map(pair => Object.freeze({...pair,skills:Object.freeze(pair.skills)})));

  // Different axes must share an actual intersection. A geometric crossing
  // halfway between grid points does not count. Prefer a precise finish.
  const stride = line => Math.abs(line[1]-line[0]);
  function crossing(trace,b) {
    if (!trace || !(trace.left>0 && trace.left<=4 && trace.points>0)) return null;
    let hit = null;
    for (const line of trace.lines) for (const path of b.lines) {
      if (stride(line)===stride(path)) continue;
      const i = line.find(j=>path.includes(j));
      if (i===undefined) continue;
      if (i===b.i) return {i,precise:true,line:line.slice()};
      if (!hit) hit={i,precise:false,line:line.slice()};
    }
    return hit;
  }

  function redeem(trace,b,key,enhanced,out,s) {
    const hit=crossing(trace,b);
    if(!hit) return;
    if (key==='traceHit' && s.rulesVersion>=30 && s.clears>=10 && s.board[hit.i]==='anchor') {
      hit.precise=true;
      hit.anchor=true;
    }
    out[key]=hit;
    const value=hit.precise ? Math.min(500,trace.points) :
      Math.min(300,Math.floor(trace.points/2));
    if(enhanced && trace.empowered) {
      out.starfall=true;
      out.traceBonus+=2*value;
    } else out.traceBonus+=value;
  }

  const matches = {
    evergreen:(s,b) => s.echoes?.some(i=>i!==b.i && b.lines.some(line=>line.includes(i))),
    starfall:(s,b) => b.lines.some(line=>Math.abs(stride(line)-s.w)===1 &&
      line.some(i=>i<s.w || i>=s.w*(s.h-1) || i%s.w===0 || i%s.w===s.w-1)),
    wager:s => s.bag.length<=3,
    reversal:(s,b) => (b.lines.length>=2 || b.streakBonus>0) &&
      b.lines.some(line=>line.some(i=>(i===b.i ? b.type : s.board[i])==='lock'))
  };

  function preview(s,b) {
    const out = {traceBonus:0,traceHit:null,duetBonus:0,duets:[]};
    if (!s.adventure || !(s.rulesVersion>=20) || s.intro || !b.lines.length ||
        (s.demo && !['trace','duet','epic','harmony'].includes(s.drill))) return out;
    // trace.points excludes the last trace bonus, avoiding recursive carry.
    const growth=s.rulesVersion>=26 && !s.demo;
    redeem(s.trace,b,'traceHit',growth,out,s);
    if(growth && s.secondTrace) {
      // Schools is loaded after Arts in the standalone browser bundle.
      const schools=typeof Schools !== 'undefined' ? Schools : require('./schools.js');
      if(schools.master(s)==='star') redeem(s.secondTrace,b,'secondHit',true,out);
    }
    if (s.rulesVersion>=21) for (const pair of pairs) {
      if (!pair.skills.every(id=>s.skills.includes(id)) || !matches[pair.id](s,b)) continue;
      out.duets.push(pair.id);
      out.duetBonus += pair.bonus;
    }
    return out;
  }
  return Object.freeze({preview,pairs});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Arts;
