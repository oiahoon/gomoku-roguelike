// Optional rewards. The reward draw is keyed by seed and clear count, never
// by the live PRNG. A player who declines them keeps the original move stream.
const Paths = (() => {
  'use strict';
  const labels=Object.freeze({inscribe:Object.freeze(['点睛','化龙']),
    risk:Object.freeze(['逐日','寻宝','飞渡']),legend:Object.freeze(['叠金','纵横','归潮'])});
  const risks=Object.freeze([
    {id:'sun',name:'逐日',goal:'用翻倍棋或借位连五',value:330},
    {id:'find',name:'寻宝',goal:'连五穿过金脉、泉眼或异象印记',value:400},
    {id:'fly',name:'飞渡',goal:'斜向连五，或连五触及边线',value:260}
  ].map(Object.freeze));
  const legends=Object.freeze([
    {id:'gold',name:'叠金',description:'连五中的每颗翻倍棋额外 +180 分，每手最多算 3 颗。'},
    {id:'axis',name:'纵横',description:'连五后 6 手内，下一次连五出现新方向，额外 +210 分。'},
    {id:'ebb',name:'归潮',description:'落子前余子不超过 8 颗，连五 +120 分。剩 3 颗以内改为 +240 分。'}
  ].map(Object.freeze));
  const enabled=s=>s.adventure && s.rulesVersion>=23 && (!s.demo || s.drill==='harmony') && !s.intro;
  const ready=s=>enabled(s) && !s.demo && s.reward && !s.over;
  // The fourth pick moves one clear earlier without rerolling any offers.
  const drawNumber=s=>s.adventure && s.rulesVersion>=26 && !s.demo && !s.intro && s.clears===7 ? 8 : s.clears;
  function draw(s,salt) {
    let n=(s.seed ^ Math.imul(drawNumber(s),0x9e3779b9) ^ salt)>>>0;
    n=Math.imul(n^(n>>>16),0x7feb352d);
    n=Math.imul(n^(n>>>15),0x846ca68b);
    return (n^(n>>>16))>>>0;
  }
  function can(s,kind,i) {
    if(!ready(s) || !Number.isInteger(i) || i<0 || i>=s.board.length) return false;
    if(kind==='inscribe') return s.clears===2 && !s.path?.mark && !!s.board[i] && s.board[i]!=='white';
    return s.clears===4 && !s.path?.site && (kind==='mine'||kind==='well') &&
      !s.board[i] && !s.terrain[i] && !s.bans[i] && !s.omen?.marks.includes(i) && i!==s.threat;
  }
  function risk(s) {
    return ready(s) && s.clears===3 && !s.path?.risk && s.bag.length>1 && s.bag.includes('normal')
      ? risks[draw(s,0x473f298d)%risks.length] : null;
  }
  function legend(s) {
    return ready(s) && [5,s.rulesVersion>=26?7:8,12].includes(s.clears) && !s.path?.legend && draw(s,0xc58b286a)%100<18
      ? legends[draw(s,0xa1079a31)%legends.length] : null;
  }
  function upgrade(s,kind,target) {
    const path={...s.path,last:{kind,target:target??null,turn:s.turn}};
    const next={...s,reward:false,path};
    if(kind==='legend') {
      const offer=legend(s);
      if(!offer || target!==undefined) return null;
      path.legend={id:offer.id,hits:0};
    } else if(kind==='risk') {
      // The caller validates the skill. Hold a normal stone in escrow.
      const offer=risk(s);
      if(!offer) return null;
      next.skills=s.skills.concat(target);
      path.risk={id:offer.id,status:'active',left:6};
      const j=s.bag.lastIndexOf('normal');
      next.bag=s.bag.slice();
      const spirit=typeof Spirit !== 'undefined' ? Spirit : require('./spirit.js');
      spirit.tax(next,j);
      next.bag.splice(j,1);
    } else {
      if(!can(s,kind,target)) return null;
      next.upgrades=s.upgrades.concat(kind);
      if(kind==='inscribe') path.mark={i:target,level:0};
      else {
        path.site={i:target,kind,spent:false};
        next.terrain=s.terrain.slice();
        next.terrain[target]=kind==='mine'?'gold':'spring';
      }
    }
    return next;
  }
  const touches=(b,i)=>b.lines.some(line=>line.includes(i));
  const axis=line=>Math.abs(line[0]-line[1]);
  const crosses=(s,b)=>b.lines.some(line=>Math.abs(axis(line)-s.w)===1 ||
    line.some(i=>i<s.w || i>=s.w*(s.h-1) || i%s.w===0 || i%s.w===s.w-1));
  function keeps(s,i) {
    return enabled(s) && s.path?.mark?.level===0 && s.path.mark.i===i;
  }
  function preview(s,b) {
    const out=[];
    if(!enabled(s) || !s.path || !b.points) return out;
    const {mark,risk:r,legend:l}=s.path;
    if(mark && mark.level<2 && touches(b,mark.i))
      out.push({id:'inscribe',label:labels.inscribe[mark.level],value:mark.level?180:60,i:mark.i});
    if(r?.status==='active') {
      const win=r.id==='sun' ? b.gold || b.borrow : r.id==='find' ?
        b.tiles.gold || b.tiles.spring || s.omen?.marks.some(i=>touches(b,i)) : crosses(s,b);
      const offer=risks.find(t=>t.id===r.id);
      if(win && offer) out.push({id:'risk',label:offer.name,value:offer.value,i:b.i});
    }
    if(l && l.hits<3) {
      const power=legends.find(t=>t.id===l.id);
      let value=0;
      if(l.id==='gold') {
        const gold=[...new Set(b.lines.flat())].filter(j=>(j===b.i?b.type:s.board[j])==='gold');
        value=Math.min(3,gold.length)*180;
      } else if(l.id==='axis' && l.axes && s.turn+1-l.at<=6 && b.lines.some(line=>!l.axes.includes(axis(line)))) value=210;
      else if(l.id==='ebb' && s.bag.length<=8) value=s.bag.length<=3?240:120;
      if(power && value) out.push({id:'legend',label:power.name,value,i:b.i});
    }
    return out;
  }
  // Called after stage rewards and before revival and the white response.
  function advance(s,b) {
    if(!s.path || !enabled(s)) return;
    const path=s.path={...s.path}, {risk:r,mark,legend:l,site}=path;
    const has=id=>b.boons?.some(e=>e.id===id);
    if(has('inscribe')) path.mark={...mark,level:mark.level+1};
    if(site && !site.spent && touches(b,site.i)) path.site={...site,spent:true};
    if(r?.status==='active') {
      const win=has('risk'), left=r.left-1;
      path.risk={...r,left:win?0:left,status:win?'won':left?'active':'lost'};
      if(win) {
        s.bag.push('normal');
        s.event.reclaimed=1;
      } else if(!left) s.event.expired=true;
    }
    if(l && b.points) path.legend={...l,hits:l.hits+Number(!!has('legend')),
      ...(l.id==='axis'?{axes:b.lines.map(axis),at:s.turn}:{})};
    for(const e of b.boons||[]) {
      path.bonus=(path.bonus||0)+e.value;
      path.hits=(path.hits||0)+1;
    }
  }
  function remap(s,map,oldWidth) {
    if(!s.path) return;
    const p=s.path={...s.path};
    for(const k of ['mark','site']) if(p[k]) p[k]={...p[k],i:map(p[k].i)};
    // Axis is represented by a stride. Translate it if the width grew.
    if(p.legend?.axes) p.legend={...p.legend,axes:p.legend.axes.map(n=>n===1?1:n+s.w-oldWidth)};
  }
  function valid(s) {
    if(!s.path) return true;
    const {risk:r,mark,legend:l,site,bonus=0,hits=0}=s.path;
    const index=i=>Number.isInteger(i) && i>=0 && i<s.board.length;
    return enabled(s) && (!mark || (index(mark.i) && [0,1,2].includes(mark.level))) &&
      (!site || (index(site.i) && ['mine','well'].includes(site.kind))) &&
      (!r || risks.some(t=>t.id===r.id) && ['active','won','lost'].includes(r.status) && Number.isInteger(r.left) && r.left>=0 && r.left<=6) &&
      (!l || legends.some(t=>t.id===l.id) && [0,1,2,3].includes(l.hits) &&
        (!l.axes || Array.isArray(l.axes) && l.axes.every(Number.isInteger) && Number.isSafeInteger(l.at))) &&
      Number.isSafeInteger(bonus) && Number.isSafeInteger(hits);
  }
  return Object.freeze({labels,risks,legends,can,risk,legend,upgrade,keeps,preview,advance,remap,valid,drawNumber});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Paths;
