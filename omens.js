// Temporary board events. Names and legal marks are shared by the client
// and the replay verifier; none of these effects changes inventory or AI.
const Omens = (() => {
  'use strict';
  const names = Object.freeze({meteor:'流星雨',twins:'双生',tide:'潮汐'});
  const enabled = s => s.adventure && s.rulesVersion>=23 && !s.intro &&
    (!s.demo || s.drill==='omen' || s.drill==='harmony');
  const endless = s => !!enabled(s) && !s.demo && s.rulesVersion>=32 &&
    s.stage>=5 && s.stage<=7;
  function describe(o) {
    if (o?.kind==='meteor') return '同一条线连到 1、2、3 颗星，分别加 100、300、800 分。';
    if (o?.kind==='twins') return o.charged ? '连五经过亮起的另一点，额外加 300 分。' :
      '连五经过首印加 75 分，再次连五经过另一印加 300 分。';
    if (o?.kind==='tide') return '白棋清线后两手内，落在潮汐点连五，额外加 100 分。';
    return '';
  }

  // Windows contain no white stones and every gap accepts a black stone.
  // Prefer windows that already have black support; the opponent may still
  // interfere. The marks themselves stay on the grid when occupied.
  function windows(s) {
    const result=[];
    for (const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]) {
      const step=dx+dy*s.w;
      for (let y=0;y<s.h;y++) for (let x=0;x<s.w;x++) {
        if (x+dx*4>=s.w || y+dy*4<0 || y+dy*4>=s.h) continue;
        const line=Array.from({length:5},(_,n)=>y*s.w+x+n*step);
        if (line.some(i=>s.board[i]==='white' || s.bans[i]==='black')) continue;
        const gaps=line.filter(i=>s.board[i]===null);
        if (gaps.length) result.push({line,gaps});
      }
    }
    return result;
  }

  function start(s) {
    const late=endless(s);
    if (!enabled(s) || s.over || !(late || [1,2,3].includes(s.stage))) return;
    // Shuffle a private stream so changing a mark never draws a stone, rerolls
    // an upgrade or advances the white player's tie breaker.
    let seed=(s.seed ^ 0xb5297a4d)>>>0;
    function roll(size) {
      // Finalize the counter, keeping consecutive daily seeds independent.
      let x=seed=(seed+0x9e3779b9)>>>0;
      x=Math.imul(x ^ (x>>>16),0x85ebca6b);
      x=Math.imul(x ^ (x>>>13),0xc2b2ae35);
      return Math.floor(((x ^ (x>>>16))>>>0)/4294967296*size);
    }
    function pick(a) {
      return a[roll(a.length)];
    }
    const order=['meteor','twins','tide'];
    for (let i=2;i>0;i--) {
      const j=roll(i+1);
      [order[i],order[j]]=[order[j],order[i]];
    }
    // Reuse the seeded order and alternate through endless. An unfinished
    // objective is never replaced at 31. Dense boards still fall back to Tide.
    const next=late && s.stage===7 && s.clears>=31;
    let kind=late ? order.filter(k=>k!=='tide')[(s.stage-5+Number(next))%2] : order[s.stage-1];
    let marks=[];
    if (kind!=='tide') {
      const paths=windows(s);
      // Avoid covering terrain and the announced white move where possible.
      const weight=i=>Number(!!s.terrain?.[i])+Number(i===s.threat)*2;
      const best=(items,cost)=>{
        if (!items.length) return;
        const scores=items.map(cost);
        const low=Math.min(...scores);
        return pick(items.filter((_,i)=>scores[i]===low));
      };
      if (kind==='meteor') {
        const options=paths.filter(p=>p.gaps.length>=3);
        if (options.length) {
          const sky=best(options,p=>p.gaps.length*2+p.gaps.reduce((n,i)=>n+weight(i),0));
          while (marks.length<3) marks.push(best(sky.gaps.filter(i=>!marks.includes(i)),weight));
        }
      } else {
        // Prefer two short routes. A shared anchor supports both, while
        // stones cleared from the first line would need replacing.
        const first=best(paths,p=>p.gaps.length);
        if (first) {
          const a=best(first.gaps,weight);
          const options=paths.filter(p=>!p.line.includes(a) && p.gaps.some(i=>!first.line.includes(i)));
          if (options.length) {
            const second=best(options,p=>p.gaps.length+p.line.filter(i=>
              first.line.includes(i) && s.board[i] && !['anchor','temp'].includes(s.board[i])).length);
            marks=[a,best(second.gaps.filter(i=>!first.line.includes(i)),weight)];
          }
        }
      }
      // Never offer impossible targets on a crowded board.
      if (!marks.length) kind='tide';
    }
    // The endless objective lasts until the next stage. Keep its numeric
    // timer beyond the move budget to preserve the existing save shape.
    const o={kind,marks,left:late?999:6,charged:false};
    if (kind==='tide') o.marks=o.fresh=(s.borrow||[]).filter(i=>s.bans[i]!=='black');
    s.omen=o;
  }

  function preview(s,b) {
    const miss={omenBonus:0,omenHit:null};
    const o=s.omen;
    if (!enabled(s) || !o?.left || !b.lines.length) return miss;
    const {kind,marks}=o;
    const hit=(i,amount,label=names[kind],count=1)=>({
      omenBonus:amount,omenHit:{kind,i,count,label}
    });
    if (kind==='meteor') {
      let most=[];
      for (const path of b.lines) {
        const stars=marks.filter(i=>path.includes(i));
        if (stars.length>most.length) most=stars;
      }
      if (most.length) return hit(most[0],[0,100,300,800][most.length],
        most.length===3 ? '三星连珠' : names.meteor,most.length);
    }
    if (kind==='twins') {
      const mark=marks.find(i=>b.lines.some(line=>line.includes(i)));
      if (mark!=null) return o.charged ? hit(mark,300) : hit(mark,75,'双生蓄力');
    }
    if (kind==='tide' && marks.includes(b.i)) return hit(b.i,100);
    return miss;
  }

  // Run on the new state, after white responds and before any coordinates
  // change. Keep the previous snapshots intact for undo and replay.
  function advance(s,b,white) {
    const o=s.omen;
    if (!enabled(s) || !o) return;
    if (o.left<=1) { s.omen=null;return; }
    const next={...o,left:o.left-1};
    if (o.kind==='tide') {
      next.fresh=(white?.removed||[]).filter(i=>s.bans[i]!=='black');
      next.marks=[...new Set([...next.fresh,...(o.fresh||[]).filter(i=>i!==b.i && !s.board[i])])];
    } else if (o.kind==='twins') {
      const {omenHit}=preview(s,b);
      if (omenHit) {
        next.marks=o.marks.filter(i=>i!==omenHit.i);
        next.charged=true;
      }
    } else {
      next.marks=o.marks.filter(i=>!b.lines.some(line=>line.includes(i)));
    }
    s.omen=next.marks.length || o.kind==='tide' ? next : null;
  }

  function remap(omen,map) {
    if (!omen) return omen;
    const next={...omen,marks:omen.marks.map(map)};
    if (omen.fresh) next.fresh=omen.fresh.map(map);
    return next;
  }
  return Object.freeze({start,preview,advance,remap,names,describe,endless});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Omens;
