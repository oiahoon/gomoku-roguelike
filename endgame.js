// A shortcut for the last one or two black moves, never an early loss.
// Generate regular moves so the clock, white replies, undo and server replay
// are exactly the same as if these intersections were tapped individually.
const Endgame = (() => {
  'use strict';
  const G = typeof Game !== 'undefined' ? Game : require('./engine.js');
  const axes = [[1,0],[0,1],[1,1],[1,-1]];

  // A future five must already contain at least three black stones. A white
  // stone can disappear on its reply, so count it as a possible final hole.
  function candidates(s) {
    const pairs=new Map(), recheck=new Set();
    for (const [dx,dy] of axes) {
      windows: for (let a=0;a<s.board.length;a++) {
        const y=Math.floor(a/s.w)+4*dy;
        if(a%s.w+4*dx>=s.w || y<0 || y>=s.h) continue;
        const gaps=[];
        for(let k=0,j=a;k<5;k++,j+=dx+dy*s.w) {
          if(s.board[j] && s.board[j]!=='white') continue;
          if(s.bans[j]==='black' || gaps.length===2) continue windows;
          gaps.push(j);
        }
        if(gaps.length===1) {
          if(G.legal(s,gaps[0])) return null;
          if(s.bag.length===2) recheck.add(gaps[0]);
        }
        if(gaps.length!==2 || s.bag.length<2) continue;
        for(const i of gaps) if(G.legal(s,i)) {
          if(!pairs.has(i)) pairs.set(i,new Set());
          pairs.get(i).add(gaps[0]===i ? gaps[1] : gaps[0]);
        }
      }
    }
    // A four interrupted by white can be completed after playing anywhere
    // if that exact white piece is released. Only a possible white five can
    // open it. A non-scoring black placement cannot unlock a new white five.
    // An empty but exhausted finish can also reopen on the last turn
    // (a crossing or the last legal point). Test the actual reply.
    for(const hole of recheck) {
      if(s.board[hole] && !canRelease(s,hole)) continue;
      for(let i=0;i<s.board.length;i++) if(G.legal(s,i)) {
        if(!pairs.has(i)) pairs.set(i,new Set());
        pairs.get(i).add(hole);
      }
    }
    return pairs;
  }

  function canRelease(s,hole) {
    for(const [dx,dy] of axes) {
      windows: for(let start=-4;start<=0;start++) {
        let gaps=0;
        for(let k=start;k<start+5;k++) {
          const x=hole%s.w+k*dx, y=Math.floor(hole/s.w)+k*dy;
          if(x<0 || x>=s.w || y<0 || y>=s.h) continue windows;
          const j=y*s.w+x;
          if(s.board[j]!=='white' && (!G.legal(s,j,'white') || ++gaps>1)) continue windows;
        }
        if(gaps<=1) return true;
      }
    }
    return false;
  }

  function plan(s) {
    if(!s.adventure || s.reward || s.over || s.intro || s.demo || s.drill || s.lockTrial ||
       !s.bag.length || s.bag.length>2 || (!s.revived && s.skills.includes('revive'))) return null;
    const pairs=candidates(s);
    if(!pairs) return null;
    // With two stones a fusion leaves one move. No fusion can turn an
    // unscoring placement into a five, and unused revivals were excluded.
    for(const [i,ends] of pairs) {
      for(let slot=0;slot<s.bag.length;slot++) {
        if(s.bag.indexOf(s.bag[slot])!==slot) continue;
        const move=G.play(s,i,slot);
        if(!move || move.black.points) return null;
        for(const j of ends) if(G.preview(move.state,j)?.points) return null;
      }
    }
    const moves=[];
    let position=s;
    while(!position.over && moves.length<s.bag.length) {
      const i=position.board.findIndex((_,k)=>G.legal(position,k));
      const move=G.play(position,i,0);
      if(!move || move.black.points || move.state.event?.revive || move.state.reward) return null;
      moves.push(move);
      position=move.state;
    }
    return position.over && position.score===s.score ? moves : null;
  }
  return Object.freeze({plan});
})();
if(typeof module!=='undefined' && module.exports) module.exports=Endgame;
