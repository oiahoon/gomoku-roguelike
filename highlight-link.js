// A scoring move is reproducible from its opening and the actions leading
// up to it. No snapshots, scores, identities or later decisions travel.
const HighlightLink = (() => {
  'use strict';
  const G = typeof Game !== 'undefined' ? Game : require('./engine.js');
  const R = typeof Replay !== 'undefined' ? Replay : require('./replay.js');
  const F = typeof Festival !== 'undefined' ? Festival : require('./festival.js');
  const starters = ['plain','gold','lock','anchor'];
  // Replay older deals, opponents, refunds and line restrictions as played.
  const versions = new Map([23,24,25,26,27,28,29,30,31,G.rulesVersion].map(v=>[v.toString(36),v]));
  function encode(history,turn) {
    if (!Array.isArray(history) || !Number.isInteger(turn) || turn<1 || turn>R.maxTurns) return null;
    try {
      // A fusion may add another checkpoint on the same turn. Stop at
      // the placement, before any later craft or skill selection.
      const states=history.slice(0,R.maxActions+1);
      const end=states.findIndex(s=>s.turn===turn);
      if (end<1 || states[end].score<=states[end-1].score) return null;
      const prefix=states.slice(0,end+1);
      const {seed,starter,daily,rulesVersion}=prefix[0];
      const version=rulesVersion.toString(36);
      if (versions.get(version)!==rulesVersion || prefix.some(s=>!s.adventure || s.demo || s.intro)) return null;
      let moves=R.encode(prefix,rulesVersion);
      // In the live UI an upgrade replaces the placement checkpoint.
      // Replay emits the placement and that upgrade as two actions.
      if (R.isReward(parseInt(moves.slice(-2),36))) moves=moves.slice(0,-2);
      // Ordinary games can have a date-shaped seed too. Use a distinct
      // opening marker to avoid changing any pre-festival replay links.
      return [version,F.rule(daily)?'f':starters.indexOf(starter),seed.toString(36),moves].join('.');
    } catch { return null; }
  }

  function decode(token) {
    if (typeof token!=='string' || token.length>12+2*R.maxActions) return null;
    const parts=token.split('.');
    const version=versions.get(parts[0]);
    if (parts.length!==4 || !version || !/^[0-3f]$/.test(parts[1])) return null;
    const [,starter,opening,moves]=parts, seed=parseInt(opening,36);
    if (!Number.isInteger(seed) || seed<0 || seed>0xffffffff || seed.toString(36)!==opening ||
        !moves || moves.length%2 || moves.length>2*R.maxActions || /[^0-9a-z]/.test(moves)) return null;
    try {
      let before=G.adventure(seed,starters[starter],version);
      if (starter==='f') {
        const date=String(seed).replace(/^(20\d\d)(\d\d)(\d\d)$/,'$1-$2-$3');
        if (!F.rule(date)) return null;
        before=F.open(before,date);
      }
      for(let i=0;i<moves.length;i+=2) {
        const code=parseInt(moves.slice(i,i+2),36);
        const next=R.step(before,code);
        if (!next) return null;
        if (i+2===moves.length) {
          // The last action must itself be a legal, canonical scoring
          // placement. Rebuild its full receipt for the shared animation.
          if (next.score<=before.score) return null;
          const move=R.placement(before,code);
          return move?.black.points ? {before,move} : null;
        }
        before=next;
      }
    } catch { return null; }
  }
  return Object.freeze({encode,decode});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = HighlightLink;
