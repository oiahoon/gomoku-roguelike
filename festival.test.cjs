'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const F=require('./festival.js');
const G=require('./engine.js');
const C=require('./campaign.js');
const R=require('./replay.js');
const Link=require('./highlight-link.js');
const {select,upgrade}=require('./scripts/adventure.cjs');
const date=i=>new Date(Date.parse('2026-12-19')+i*86400000).toISOString().slice(0,10);
const plain=d=>G.adventure(C.daily(d).seed);
const count=(a,v)=>a.filter(x=>x===v).length;
const slots=(a,v)=>a.flatMap((x,i)=>x===v?[i]:[]);

test('Beijing midnight starts a six-day rotation without changing old openings',()=>{
  const midnight=Date.parse('2026-12-18T16:00:00Z');
  assert.equal(F.rule(C.day(midnight-1)),null);
  assert.equal(F.rule(C.day(midnight)).id,'diamond');
  assert.equal(F.rule('2028-02-29'),F.rule('2028-03-06'));
  for(const d of ['2026-12-17','2026-12-18','2024-02-29']) {
    assert.equal(F.rule(d),null);
    assert.deepEqual(F.open(plain(d),d),{...plain(d),daily:d});
  }
  for(const d of [undefined,null,7,'2026-12-31T12:00','2026-12-32','2027-02-29','day:2026-12-19']) {
    assert.equal(F.rule(d),null);
    assert.throws(()=>F.open(plain(date(0)),d));
  }
  assert.throws(()=>F.open(plain(date(1)),date(0)));
  assert.throws(()=>F.open(G.adventure(20261219,'gold'),date(0)));
  assert.throws(()=>F.open(G.play(plain(date(0)),24).state,date(0)));
  assert.throws(()=>F.open(F.open(plain(date(0)),date(0)),date(0)));
});

test('all daily layouts avoid conflicting terrain and preserve the opening RNG and spirit mark',()=>{
  for(let n=0;n<730;n++) {
    const d=date(n),base=plain(d),s=F.open(base,d);
    assert.equal(F.rule(d),F.rule(date(n+6)));
    assert.equal(s.daily,d);
    assert.equal(s.rng,base.rng);
    assert.deepEqual(base,plain(d));
    assert.deepEqual(s,F.open(plain(d),d));
    assert.equal(s.spirit.slot,s.bag.indexOf('normal'));
    assert.equal(s.bag.length,[24,23,22,24,24,24][n%6]);
    assert.equal(s.w,n%6===5?8:7);
    assert.equal(s.h,7);
    for(const layer of [s.bans,s.terrain,s.board]) assert.equal(layer.length,s.w*s.h);
    for(let i=0;i<s.board.length;i++) assert([s.bans[i],s.board[i],s.terrain[i]].filter(Boolean).length<=1);
    assert.equal(count(s.bans,'black'),2);
    assert.equal(count(s.bans,'white'),n%6===4?4:2);
    assert.equal(count(s.terrain,'spring'),n%6===2?4:2);
    assert.equal(count(s.terrain,'gold'),n%6===0?4:n%6===4?3:2);
    switch(n%6) {
      case 0: assert.deepEqual(slots(s.terrain,'gold'),[16,18,30,32]);break;
      case 1: assert.equal(s.board[24],'anchor');assert.equal(count(s.bag,'anchor'),1);break;
      case 2: assert.deepEqual(slots(s.terrain,'spring'),[17,23,25,31]);break;
      case 3: assert.equal(s.bag[0],'gold');assert.equal(count(s.bag,'gold'),4);break;
      case 4: assert.deepEqual(slots(s.bans,'white'),[8,12,36,40]);assert.equal(s.terrain[24],'gold');break;
      case 5:
        assert.equal(count(s.bag,'temp'),1);
        for (let i=7;i<s.board.length;i+=8) assert(G.legal(s,i) && !s.terrain[i]);
    }
  }
});

function run(d,special=true) {
  let s=special?F.open(plain(d),d):plain(d);
  const history=[s];
  let lastHit;
  while(!s.over) {
    assert(s.turn<300);
    const {s:before,move}=select(s,true);
    if(before!==s) history.push(before);
    const m=G.play(before,move.i,move.slot);
    if(m.black.points) {
      m.state.receipt={i:move.i};
      lastHit=m.state.turn;
    }
    s=m.state.reward?upgrade(m.state,true):m.state;
    history.push(s);
  }
  return {history:structuredClone(history),lastHit,
    entry:{board:special?d:'journey',seed:s.seed,starter:'plain',moves:R.encode(history),score:s.score}};
}

test('all six variants survive saves, full replay, the ranking bundle and highlight replay',()=>{
  const source=require('./scripts/edge.cjs')();
  assert.doesNotMatch(source,/require\(|module\.exports/);
  const server=vm.runInNewContext(source+'\nReplay',{Deno:{env:{get:k=>''},serve(){}}});
  for(let n=0;n<6;n++) {
    const d=date(n),{entry,history,lastHit}=run(d);
    const s=history.at(-1);
    assert(s.score>0);
    assert.equal(R.encode(history),entry.moves);
    const verified=R.verify(entry);
    assert.deepEqual(JSON.parse(JSON.stringify(server.verify(entry))),JSON.parse(JSON.stringify(verified)));
    assert.deepEqual(verified.board,s.board);
    assert.equal(verified.turn,s.turn);
    assert.equal(verified.daily,d);
    assert.equal(verified.score,s.score);
    const token=Link.encode(history,lastHit),scene=Link.decode(token);
    assert.equal(token.split('.')[1],'f');
    assert.equal(scene.before.daily,d);
    assert.equal(scene.move.state.score,s.score);
    assert.equal(scene.move.state.turn,lastHit);
    assert.throws(()=>R.verify({...entry,board:date(n+1)}));
    assert.throws(()=>R.verify({...entry,starter:'lock'}));
    assert.throws(()=>R.verify({...entry,board:'day:'+d}));
    assert.throws(()=>R.encode([plain(d),...history.slice(1)]));
  }
});

test('an ordinary seed with identical digits remains ordinary even with forged festival fields',()=>{
  const d=date(1),{entry,history,lastHit}=run(d,false);
  const actual=R.verify({...entry,daily:d,festival:F.rule(d),terrain:['gold']});
  assert.equal(actual.daily,undefined);
  assert.equal(actual.score,history.at(-1).score);
  const token=Link.encode(history,lastHit);
  assert.equal(token.split('.')[1],'0');
  assert.equal(Link.decode(token).before.daily,undefined);
  assert.throws(()=>R.verify({...run(d).entry,board:'journey',daily:d}));
  for(const seed of [20261218,20271232,20280230,24]) {
    const parts=token.split('.');
    parts[1]='f';
    parts[2]=seed.toString(36);
    assert.equal(Link.decode(parts.join('.')),null);
  }
});
