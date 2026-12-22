// One-shot accents, drawn in board coordinates before stones disappear.
// Settlement owns the clock. Repainting the board or tray can cancel any cue.
const SkillFX = (() => {
  'use strict';
  const G = typeof Game !== 'undefined' ? Game : require('./engine.js');
  const known = new Set([...G.skills,...G.resources]);
  const stones = {gold:'#ffda73',lock:'#69f7d6',anchor:'#e1c1ff',temp:'#e9dfff'};
  const star = 'M0 -7Q.7 -.7 6 0 1 .4 0 7-.7 1-6 0-.8-.8 0-7Z';
  const ring = '<circle r="4.45"/>';
  const spark = '<path class="brush-fill" d="'+star+'"/>';
  // Each symbol lives just outside a stone (radius 4 in the local frame).
  const brush = {
    echo: ring+'<circle r="5.4" stroke-dasharray="1.2 1"/>',
    moon: '<path class="brush-fill" d="M3 -5A5.8 5.8 0 1 0 5 3A5.1 5.1 0 0 1 3 -5"/>',
    storm: '<path class="brush-fill" d="M3 -8 -4 1H0L-3 8 5 -2H1Z"/>',
    greed: '<path d="M-4 2-6 -5-2 -3M4 2 6 -5 2 -3M-4 3 0 6 4 3"/>',
    root: '<path d="M0 4V7M-5 4Q0 3 5 4M-5 2Q-4 4-2 6M5 2Q4 4 2 6"/>'+ring,
    seal: '<path d="M-5 2-2 -4 1 2 3 -2 6 4H-6Z"/>',
    edgewise: '<path d="M-5 -2V-5H-2M2 -5H5V-2M5 2V5H2M-2 5H-5V2"/>',
    forge: '<path class="brush-fill" d="M0 -7Q1 -5-2 -1L-4 -3C-8 7 7 8 4 -3L2 -1Q3 -5 0 -7M0 0 2 2 0 4-2 2Z" fill-rule="evenodd"/>',
    heal: '<path class="brush-fill" d="M0 -4Q7 -4 0 4-7-4 0-4M-.3 3 0-1 .3 3Z"/>',
    spring: '<path d="M-3 0H3M0 -3V3"/><circle r="4.5" stroke-dasharray="9 5"/>',
    patience: '<path d="M-3 -4H3Q3 -2 0 0 3 2 3 4H-3Q-3 2 0 0-3 -2-3 -4Z"/>',
    cross: '<path d="M-6 0H6M0 -6V6M-4 -4 4 4M-4 4 4 -4"/>'+ring,
    wind: '<path d="M-7 -1H1A1.7 1.7 0 1 0-.7 -3M-5 .5H6Q8 .5 7 -1M-6 2H1A1.5 1.5 0 1 1-.5 4"/>',
    revive: '<path d="M-6 0H-2L-1 -4 1 4 2 0H6"/>'+ring,
    anchor: '<path d="M0 -4.5C-10 -4.5-5 7 1 4.5M0 4.5C10 4.5 5 -7-1 -4.5"/>'+ring,
    temp: '<circle r="5" stroke-dasharray=".35 1.2"/>',
    gold: ring+'<g transform="translate(3 -3) scale(.56)">'+spark+'</g>',
    lock: '<path d="M-5 0 0 -5 5 0 0 5Z"/>'
  };

  function value(id,b,e={}) {
    if (G.bonuses[id]) return '+'+G.bonuses[id];
    if (id==='heal' && b.healGain!=null) return b.healGain===1 ? '+1颗' : '未多收';
    // Decay can consume some or all of a return bonus. In that case just
    // show the activation, and let the main total report actual recovery.
    if (id==='spring' && b.recovered) return '多收1颗';
    const addition={spring:1,patience:2,cross:b.crossBonus ?? 3,heal:b.healBonus}[id];
    if (addition) return b.decay || b.returned<addition ? '回收' : '+'+addition+'颗';
    return {moon:'×'+Number(b.borrowFactor),storm:'×2',greed:'×'+(b.greedFactor||2),wind:'免扣',
      forge:'转金',heal:'75%',land:'+'+Number(e.land)+'颗',revive:'+'+Number(e.revive)+'颗'}[id];
  }

  // Anchor each cue to a real contributing point, even on a non-square
  // board. The last placement is not yet present on the input board.
  function strokes({state:s,xy,result:b,piece,event:e},ids,marks) {
    const {w,h}=s;
    const at=i=>xy(i,s);
    const step=at(1)[0]-at(0)[0];
    const dot=(i,id,delay=0,shape=brush[id])=>{
      const [x,y]=at(i);
      return `<g transform="translate(${x} ${y}) scale(${step/10})">
        <g class="brush-mark brush-${id}" style="color:${marks[id]||stones[id]||'#ffe8a0'};--lag:${delay}">${shape}</g></g>`;
    };
    const line=(i,j,id)=>{
      const [x,y]=at(i),[u,v]=at(j);
      return `<path class="brush-line" d="M${x} ${y} L${u} ${v}" pathLength="1" stroke="${marks[id]||stones[id]||'#ffe8a0'}"/>`;
    };
    if (piece) {
      const {i,type}=piece;
      let ink=dot(i,type);
      if(type==='lock') {
        for(const j of [i-1,i+1,i-w,i+w]) {
          if(Math.abs(j%w-i%w)>1 || !G.legal(s,j,'white')) continue;
          ink+=line(i,j,type)+dot(j,type,.15,'<path class="brush-fill" d="M0 -2 2 0 0 2-2 0Z"/>');
        }
      }
      return ink;
    }
    if(e) {
      let ink='';
      if(ids.includes('revive')) ink+=dot(s.lastBlack??Math.floor(w*h/2),'revive');
      if(ids.includes('land')) {
        const [a,z]={N:[0,w-1],S:[w*(h-1),w*h-1],W:[0,w*(h-1)],E:[w-1,w*h-1]}[e.edge];
        ink+=line(a,z,'land')+dot(a,'land',0,spark)+dot(z,'land',.28,spark);
      }
      return ink;
    }
    const cells=[...new Set(b.lines.flat())], type=i=>i===b.i?b.type:s.board[i];
    const edges=cells.filter(i=>i<w || i>=w*(h-1) || i%w===0 || i%w===w-1);
    const diagonals=b.lines.filter(path=>Math.abs(Math.abs(path[1]-path[0])-w)===1);
    let pivotCount=0;
    return ids.map(id=>{
      switch(id) {
        case 'slant': return diagonals.map(path=>line(path[0],path.at(-1),id)+
          dot(path.at(-1),id,.24,spark)).join('');
        case 'wind': return b.lines.map(path=>line(path[0],path.at(-1),id)+dot(path[0],id)).join('');
        case 'root': return cells.filter(i=>['anchor','temp'].includes(type(i))).slice(0,4).map(i=>dot(i,id)).join('');
        case 'seal': return cells.filter(i=>type(i)==='lock').map(i=>dot(i,id)).join('');
        case 'edgewise': return [...new Set([edges[0],edges.at(-1)])].filter(Number.isInteger).map(i=>dot(i,id)).join('');
        case 'forge': return dot(b.removed[0]??b.i,id,.16);
        case 'heal': return b.removed.slice(0,4).map((i,n)=>dot(i,id,n*.08)).join('');
        case 'spring': case 'patience': return dot(b.removed.at(-1)??b.i,id,.2);
        default: return dot(b.i,id,.12*pivotCount++);
      }
    }).join('');
  }

  function show({host,state,xy,marks={},sigil,skillName,piece,result,event,learned,boardOnly=false,quick=false,reduce=false}) {
    if (!host || !state) return 0;
    const b=result||{},e=event||{};
    let ids=[];
    if (piece) {
      if (reduce || !Object.hasOwn(stones,piece.type) || piece.stops || piece.lines?.length) return 0;
    } else {
      const triggers = learned ? [learned] : event ?
        [e.revive && 'revive',e.land && ['W','E','S','N'].includes(e.edge) && 'land'] :
        b.lines?.length ? (b.wind ? ['wind'] : b.effects||[]) : [];
      ids=[...new Set(triggers.filter(id=>known.has(id)))];
      if (!ids.length) return 0;
    }
    const ms=piece ? quick?180:350 : reduce?420 : quick?440:880;
    if (!reduce && !learned) {
      const layer=document.createElement('div');
      layer.className='brush-layer';
      layer.setAttribute('aria-hidden','true');
      layer.style.setProperty('--cue',ms+'ms');
      const ink=strokes({state,xy,result,piece,event},ids,marks);
      layer.innerHTML=`<svg viewBox="0 0 100 100">${ink}</svg>`;
      host.append(layer);
      setTimeout(()=>layer.remove(),ms);
    }
    // Replace only the visible content of the skill strip. No popups compete
    // with the score banner, and the original button stays usable.
    if(boardOnly) return ms;
    const tray=document.getElementById('inscriptions');
    if(ids.length && tray) {
      tray.querySelector('.skill-tally')?.remove();
      const tally=document.createElement('span');
      tally.className='skill-tally'+(ids.length>=4?' dense':'')+(reduce?' still':'');
      tally.setAttribute('aria-hidden','true');
      tally.style.setProperty('--cue',ms+'ms');
      tally.innerHTML=ids.map((id,n)=>{
        const label=learned ? '习得'+skillName(id) : ids.length<3 ? skillName(id) : '';
        const score=learned ? '' : value(id,b,e);
        return `<span style="--lag:${n*.038};color:${marks[id]||'#ffe8a0'}">
          ${sigil(id)}${label}<strong>${score}</strong></span>`;
      }).join('');
      tray.append(tally);
      setTimeout(()=>tally.remove(),ms);
    }
    return ms;
  }
  return Object.freeze({show,value});
})();
if(typeof module!=='undefined' && module.exports) module.exports=SkillFX;
