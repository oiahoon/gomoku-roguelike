// Read-only coaching. Keep all scoring, refunds and opponent moves in Game.
const Insight = (() => {
  'use strict';
  const G = typeof Game !== 'undefined' ? Game : require('./engine.js');
  const O = typeof Omens !== 'undefined' ? Omens : require('./omens.js');
  const axes = [[1,0],[0,1],[1,1],[1,-1]];
  const byBonus = (a,b) => b.factor - a.factor || b.points - a.points;
  const winsRisk = p => p?.boons?.some(b=>b.id==='risk');

  function publicBag(s) {
    const bag=s.bag.slice(0,3);
    bag.length=s.bag.length;
    return bag.fill(null,3);
  }

  // Include playable holes even when a five is impossible. A five in a new
  // hole does not necessarily qualify for a bonus. Never inspect the draw.
  function borrow(s,riskOnly=false) {
    if (!s.borrow.length || s.reward || s.over) return [];
    const hand = s.bag.slice(0,3);
    const choices = [];
    for (const i of s.borrow) {
      let best = null;
      for (let slot=0; slot<hand.length; slot++) {
        if (!hand[slot] || hand.slice(0,slot).some((_,i)=>G.same(s,i,slot))) continue;
        const p = G.preview(s,i,slot);
        if (!p || (riskOnly && !winsRisk(p))) continue;
        const choice = {i,slot,points:p.points,factor:p.borrowFactor};
        if (!best || byBonus(choice,best)<0) best = choice;
      }
      if (best) choices.push(best);
    }
    return choices.sort(byBonus);
  }

  // If white must follow its forecast, preview a reply using only stones
  // already visible to the player. A hidden tail might contain no ordinary
  // stones, in which case white can take the last ordinary in the hand.
  // Null placeholders let Game resolve that worst case, keep the correct
  // count for low-stock powers and never suggest a newly drawn stone.
  function setup(s,i,slot=0,riskOnly=false) {
    if (s.threat == null || s.bag.length<2) return null;
    const p = G.preview(s,i,slot);
    if (!p || p.points || p.stops || p.diverts) return null;
    const bag = publicBag(s);
    const visible = bag.slice(0,3).map((_,k)=>k).filter(k=>k!==slot);
    const {state:next} = G.play({...s,bag},i,slot);
    // Tax takes the last ordinary (otherwise the last stone), so matching
    // left to right keeps the original slots even for duplicate stones.
    const kept = [];
    for (const k of visible) if (next.bag[kept.length]===bag[k]) kept.push(k);
    // An unseen ordinary could pay the tax instead. Count a spirit in hand
    // only when the same visible stone carried it before the simulation.
    const mark = next.spirit?.slot;
    if (bag.length>3 && mark!=null && kept[mark]!==s.spirit.slot) next.spirit=null;
    const choice = borrow(next,riskOnly)[0];
    if (!choice || choice.factor<2 || kept[choice.slot]==null) return null;
    return {...choice,slot:kept[choice.slot]};
  }

  // Prefer a guaranteed continuation that preserves a revival. A clear
  // might return zero, or still leave no legal move after white responds.
  function last(s) {
    if (s.bag.length!==1 || s.reward || s.over) return null;
    const revive = s.adventure && s.skills.includes('revive') && !s.revived;
    const moves = [];
    for (let i=0; i<s.board.length; i++) {
      const p = G.preview(s,i);
      if (p && (p.points || revive)) moves.push(p);
    }
    moves.sort((a,b)=>b.points-a.points);
    let backup = null;
    for (const {i,points} of moves) {
      if (!points && backup) break;
      const {state} = G.play(s,i);
      if (state.over) continue;
      if (!state.event?.revive) return {kind:'save',i,points};
      if (!backup) backup = {kind:'revive',i,points};
    }
    return backup || {kind:'end',i:null,points:moves[0]?.points ?? 0};
  }

  // Classify the shape at placement, before white replies. A live three
  // must be able to make a four with two legal ends, even for split threes.
  // A lone closed four earns no cue, but can be one arm of a fork.
  function shape(s,i,slot=0) {
    const p = G.preview(s,i,slot);
    if (!p || p.points) return null;
    const placed = {...s,board:s.board.slice()};
    placed.board[i] = p.type;
    const black = j => placed.board[j] && placed.board[j]!=='white';
    const free = j => G.legal(placed,j);
    const threats = [];
    for (const [dx,dy] of axes) {
      const row = [];
      for (let k=-4; k<=4; k++) {
        const x = i%s.w+k*dx, y = Math.floor(i/s.w)+k*dy;
        if (x>=0 && x<s.w && y>=0 && y<s.h) row.push(x+y*s.w);
      }
      const center = row.indexOf(i);
      let open = null;
      const extensions = [];
      for (let a=Math.max(center-4,0); a<center && a+5<row.length; a++) {
        if (!free(row[a]) || !free(row[a+5])) continue;
        const inner = row.slice(a+1,a+5);
        const line = inner.filter(black);
        if (line.length===4) {
          open = {line,ends:[row[a],row[a+5]],kind:'four'};
          break;
        }
        if (line.length!==3) continue;
        const gap = inner.find(free);
        // An extension that clears a crossing line isn't a quiet setup.
        if (gap!=null && G.preview(placed,gap,slot)?.points===0) {
          // An end can become exhausted only once the inner four exists.
          placed.board[gap]=p.type;
          if (free(row[a]) && free(row[a+5])) extensions.push({line,gap});
          placed.board[gap]=null;
        }
      }
      if (open) {
        threats.push(open);
        continue;
      }
      // Several windows of a long broken line can have the same finish.
      // Count that gap just once, including on a rectangular board.
      const wins = new Map();
      for (let a=Math.max(center-4,0); a<=center && a+4<row.length; a++) {
        const cells = row.slice(a,a+5), line = cells.filter(black);
        if (line.length!==4) continue;
        const gap = cells.find(free);
        if (gap!=null) wins.set(gap,{line,ends:[gap],kind:'closed'});
      }
      if (wins.size) threats.push(...wins.values());
      else if (extensions.length) threats.push({line:extensions[0].line,
        ends:extensions.map(x=>x.gap),kind:'three'});
    }
    if (!threats.length || (threats.length===1 && threats[0].kind==='closed')) return null;
    return {kind:threats.length>1?'fork':threats[0].kind,
      lines:threats.map(x=>x.line),ends:threats.flatMap(x=>x.ends)};
  }
  // A strict borrow must connect the setup to an announced opening. Fill
  // the opening first to find the other gap, then let setup() verify the
  // real order, visible hand and white tax. With Moon, an already complete
  // line at the opening allows a setup anywhere.
  function borrowStarts(s) {
    const starts=new Set(), board=s.board.slice(), trial={...s,board};
    for(const hole of new Set(G.threatLines(s).flat())) {
      if(s.bans[hole]==='black') continue;
      board[hole]=null;
      if(s.skills.includes('moon') && G.preview(trial,hole)?.points) return null;
      board[hole]='normal';
      for(const [dx,dy] of axes) for(const step of [-1,1]) {
        let x=hole%s.w, y=Math.floor(hole/s.w);
        while(true) {
          x+=dx*step; y+=dy*step;
          if(x<0 || x>=s.w || y<0 || y>=s.h) break;
          const i=y*s.w+x;
          if(board[i] && board[i]!=='white') continue;
          if(i!==s.threat && G.preview(trial,i)?.points) starts.add(i);
          break;
        }
      }
      board[hole]=s.board[hole];
    }
    return starts;
  }

  // Check the actual hand after white responds. A fork can lose either
  // finish, and paying white's tax can change the slot of a gold stone.
  function finish(s,hint) {
    if(!hint?.ends?.length || (hint.risk && s.path?.risk?.id!==hint.risk)) return null;
    let best=null;
    for(const cell of hint.ends) for(let slot=0;slot<3;slot++) {
      const p=G.preview(s,cell,slot);
      if(!p?.points || (hint.risk && !winsRisk(p)) || (hint.kind==='borrow' && !p.borrow)) continue;
      if(!best || p.points>best.points) best={cell,slot,points:p.points};
    }
    return best && {cell:best.cell,slot:best.slot};
  }

  // Only use an announced clear to predict tax or new tide marks. For
  // quiet moves test the goal *before* white takes a point. The caller
  // still requires a protected gap or two distinct qualifying finishes.
  function riskEnds(s,i,slot,fuse,gaps) {
    const ready={...s,bag:publicBag(s)};
    const start=fuse ? G.fuse(ready,'lock') : ready;
    const p=G.preview(start,i,slot);
    if(!p || p.points || p.diverts) return [];
    let next;
    if(s.threat!=null && !p.stops) {
      next=G.play(start,i,slot).state;
    } else {
      next={...start,board:start.board.slice(),borrow:[],lastBlack:i,threat:null};
      next.board[i]=p.type;
      next.bag.splice(slot,1);
      if(next.omen) O.advance(next,p,null);
    }
    return [...gaps].filter(cell=>finish(next,{risk:s.path.risk.id,ends:[cell]}));
  }

  function protectedRoute(s,hand,pairs,risk) {
    const lock=hand.indexOf('lock');
    const craft=lock<0 && s.bag.length>=3 && !!G.fuse({...s,bag:hand},'lock');
    let best=null, score=-Infinity;
    for(const [i,gaps] of pairs) {
      const nearby=j=>Math.abs(i%s.w-j%s.w)+Math.abs(Math.floor(i/s.w)-Math.floor(j/s.w))===1;
      for(let slot=0;slot<hand.length+Number(craft);slot++) {
        const fuse=slot===hand.length;
        const type=fuse?'lock':hand[slot];
        if(!fuse && hand.indexOf(type)!==slot) continue;
        const stops=type==='lock' && s.threat!=null && (i===s.threat || nearby(s.threat));
        const forced=s.threat!=null && i!==s.threat && !stops;
        const ends=risk ? riskEnds(s,i,fuse?0:slot,fuse,gaps) : [...gaps];
        for(const j of ends) {
          const kind=!G.legal(s,j,'white') ? 'safe' : type==='lock' && nearby(j) ? 'lock' :
            stops ? 'stop' : forced && j!==s.threat ? 'forecast' : ends.length>1 ? 'fork' : null;
          if(!kind) continue;
          const value=(fuse?-100:0)+(s.terrain[j]==='spring'?8:0)+(s.terrain[i]==='spring'?8:0)+
            (type==='lock'?-2:0)+(stops?3:0)+ends.length+(type==='anchor'?1:0);
          if(value<=score) continue;
          score=value;
          best={i,slot:fuse?0:slot,type,fuse,kind,ends:kind==='fork'?ends:[j]};
        }
      }
    }
    return best;
  }

  function borrowRoute(s,hand,risk,firstOnly=false) {
    if(s.threat==null || hand.length<2) return null;
    const starts=borrowStarts(s);
    let best=null;
    for(let slot=0;slot<hand.length;slot++) {
      if(hand.slice(0,slot).some((_,i)=>G.same(s,i,slot))) continue;
      for(let i=0;i<s.board.length;i++) {
        if(starts ? !starts.has(i) : !G.legal(s,i)) continue;
        const p=setup(s,i,slot,!!risk);
        if(p && (!best || p.points>best.points)) {
          best={i,slot,type:hand[slot],fuse:false,kind:'borrow',ends:[p.i],points:p.points};
          if(firstOnly) return best;
        }
      }
    }
    return best;
  }

  // Only show alternatives to an announced five. The first item is white's
  // actual target. Other points are possible finishes, not predicted moves.
  function whiteFinishes(s) {
    if(s.over || s.reward || s.threat==null || !G.legal(s,s.threat,'white') ||
        !G.threatLines(s).length) return [];
    const test={...s}, points=[s.threat];
    for(let i=0;i<s.board.length;i++) {
      if(i===s.threat || !G.legal(s,i,'white')) continue;
      test.threat=i;
      if(G.threatLines(test).length) points.push(i);
    }
    return points;
  }

  function forecast(s,points=whiteFinishes(s)) {
    return {double:points.length>1,borrow:points.length>0 && !!borrowRoute(s,s.bag.slice(0,3),null,true)};
  }

  // Two-ply threats provable from the board. No access to the white AI,
  // PRNG state or future draws. A legal, unblocked gap survives any one
  // reply if white must play elsewhere or if there are two distinct ends.
  function escape(s) {
    if (!s.adventure || s.demo || s.over || s.reward || s.bag.length<2) return null;
    const r=s.path?.risk;
    const risk=r?.status==='active' && [2,3].includes(r.left) ? r.id : null;
    const rescue=s.bag.length<=8 || s.dry>=5;
    if(!risk && !rescue) return null;
    const hand=s.bag.slice(0,3), pairs=new Map();
    const trial=s.lineRun?.some(line=>line.closed) && {...s,board:s.board.slice()};
    let immediate=false;
    for (const [dx,dy] of axes) {
      for(let a=0; a<s.board.length; a++) {
        const y=Math.floor(a/s.w)+4*dy;
        if(a%s.w+4*dx>=s.w || y<0 || y>=s.h) continue;
        const gaps=[];
        let possible=true;
        for(let j=a,k=0; k<5; k++,j+=dx+dy*s.w) {
          if(s.board[j]==='white' || (!s.board[j] && s.bans[j]==='black')) {
            possible=false;
            break;
          }
          if(!s.board[j]) gaps.push(j);
        }
        if(!possible) continue;
        if(gaps.length===1) {
          if(!G.legal(s,gaps[0])) continue;
          // An unrelated five needn't hide the last chance to win a wager.
          if(!risk || finish(s,{risk,ends:gaps})) return null;
          immediate=true;
        }
        if(gaps.length!==2) continue;
        for (const i of gaps) {
          if(!G.legal(s,i)) continue;
          const end=i===gaps[0]?gaps[1]:gaps[0];
          // A protected point still needs to be a legal finish. Check
          // after the setup so a genuine crossing can reopen the point.
          if(trial) {
            trial.board[i]='normal';
            const legal=G.legal(trial,end);
            trial.board[i]=null;
            if(!legal) continue;
          }
          if(!pairs.has(i)) pairs.set(i,new Set());
          pairs.get(i).add(end);
        }
      }
    }
    if(risk) {
      // Don't spend a stone on a lock if a guaranteed borrow also wins.
      const route=protectedRoute(s,hand,pairs,risk);
      const hint=route && !route.fuse ? route : borrowRoute(s,hand,risk) || route;
      if(hint) return {...hint,risk};
    }
    if(!rescue || immediate) return null;
    const late=s.threat!=null && (s.bag.length===2 || (s.dry>=5 && s.bag.length<=4));
    if(!pairs.size && !late) return null;
    const best=protectedRoute(s,hand,pairs);
    // Keep the two-step prompt and the hover preview in agreement. Before
    // spending a stone on fusion, try the visible hand against the forecast.
    if(s.threat!=null && (best || late)) {
      if(!best || best.fuse) return borrowRoute(s,hand) || best;
      const p=setup(s,best.i,best.slot);
      if(p) return {...best,kind:'borrow',ends:[p.i],points:p.points};
    }
    return best;
  }

  function interrupts(s) {
    const p=s.threat, k=s.bag.slice(0,3).indexOf('lock');
    if(p==null || k<0 || (s.bag.length===1 &&
        !(s.adventure && s.skills.includes('revive') && !s.revived))) return [];
    return [p,p-1,p+1,p-s.w,p+s.w].filter(i=>G.preview(s,i,k)?.stops);
  }
  return Object.freeze({borrow,setup,last,shape,escape,finish,whiteFinishes,forecast,interrupts});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Insight;
