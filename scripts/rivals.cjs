// node scripts/rivals.cjs [positive seed count]
// Compare three policies from the SAME position, level and RNG. The stage
// varies only in probes with a non-scoring black move, so neither the refund
// nor crossing a stage can affect the observations. The main run is untouched.
'use strict';
const assert = require('node:assert/strict');
const G = require('../engine.js');
const {choose} = require('./balance.cjs');
const count = Number(process.argv[2] || 500);
assert(Number.isSafeInteger(count) && count > 0, 'Expected a positive seed count');
const stats = {};
let first = 0, turns = 0, announced = 0, stopped = 0, diverted = 0;

function sample(s, m) {
  const rows = [3,4,5].map(stage => {
    const probe = {...s, stage};
    const {state:t} = G.play(probe, m.i, m.slot);
    return {style:G.rival(probe), at:t.replyAt, threat:t.threat, defense:t.defense};
  });
  for (const r of rows) {
    const a = stats[s.level+'/'+r.style] ??= {moves:0, forecast:0, defend:0, counter:0, distinct:0};
    a.moves++;
    if (r.threat != null) a.forecast++;
    if (['read','fork','guard'].includes(r.defense)) a.defend++;
    if (r.defense === 'counter') a.counter++;
    if (!rows.some(o => o !== r && o.at === r.at)) a.distinct++;
  }
}

for (let seed=1; seed<=count; seed++) {
  let s=G.adventure(seed);
  while (!s.over) {
    assert(s.turn < 300, 'Nonterminating run on seed '+seed);
    const m=choose(G,s);
    const {state:t,black,white}=G.play(s,m.i,m.slot);
    turns++;
    if (t.clears===1 && black.points && t.turn>=5 && t.turn<=8) first++;
    if (s.threat!=null && t.reply!=='ended') {
      if (black.stops) { stopped++; assert.equal(t.reply,'interrupted'); }
      else if (black.diverts) { diverted++; assert.notEqual(t.replyAt,t.aim); }
      else { announced++; assert.equal(t.replyAt,t.aim); assert(white.lines.length); }
    }
    // Remove forced replies: immediately promised clears, other white wins,
    // black fours and unplayable positions are shared by all policies.
    if (s.stage>0 && !black.points && s.threat==null && white &&
        !white.lines.length && t.defense!=='block') sample(s,m);
    s=t;
    if (s.reward) s=G.upgrade(s,G.offers(s)[0] || 'gold') ??
      G.upgrade(s,'edge','E') ?? G.upgrade(s,'edge','S');
  }
}
console.log({seeds:count,turns,firstIn5to8:first,forecastHonored:announced,stopped,diverted});
const ratio = (x,n) => +(100*x/n).toFixed(2);
console.log('Score policy, plain bag. Rates per 100 non-forced replies. Distinct = chose a different cell from both other styles.');
console.table(Object.fromEntries(Object.entries(stats).map(([style,a])=>[style,{
  moves:a.moves, forecast:ratio(a.forecast,a.moves), defend:ratio(a.defend,a.moves),
  avoidedBorrow:ratio(a.counter,a.moves), distinct:ratio(a.distinct,a.moves)
}])));
