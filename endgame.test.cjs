'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const G=require('./engine.js'), E=require('./endgame.js');
const Replay=require('./replay.js'), Turns=require('./turns.js');
const {select,upgrade}=require('./scripts/adventure.cjs');

function tail(w=7,h=7) {
  const s=G.adventure(17);
  for (const key of ['board','bans','terrain']) s[key]=Array(w*h).fill(null);
  return {...s,w,h,level:'expert',bag:['normal','normal'],score:300,dry:6};
}

function check(s) {
  const before=structuredClone(s), moves=E.plan(s);
  assert.deepEqual(s,before);
  assert(moves && moves.length>0 && moves.length<=s.bag.length);
  let current=s;
  for (const m of moves) {
    assert.deepEqual(m,G.play(current,m.black.i,current.bag.indexOf(m.black.type)));
    assert.equal(m.black.points,0);
    assert.equal(m.state.turn,current.turn+1);
    assert.equal(m.state.score,before.score);
    assert(!m.state.event.revive && !m.state.reward);
    current=m.state;
  }
  assert(current.over);
  return moves;
}

test('finish only an active adventure with at most two stones and no pending revival',()=>{
  const s=tail();
  for (const patch of [{adventure:false},{reward:true},{over:'stuck'},{intro:true},{demo:true},
    {drill:'link'},{lockTrial:true},{bag:[]},{bag:Array(3).fill('normal')},{skills:['revive']}])
    assert.equal(E.plan({...s,...patch}),null);
  assert.equal(check({...s,skills:['revive'],revived:true}).length,2);
  const one={...s,bag:['gold'],skills:['revive']};
  assert(G.play(one,0).state.event.revive);
  assert.equal(E.plan(one),null);
  assert.equal(check({...one,revived:true})[0].state.reply,'ended');
});

test('a final clear matters even with zero returns or a stage gift',()=>{
  const s=tail();
  s.bag=['anchor'];
  s.board.fill('anchor',0,4);
  s.skills=['root','greed','storm'];
  const m=G.play(s,4);
  assert(m.black.points && !m.black.returned && m.state.over);
  assert.equal(E.plan(s),null);
  s.clears=G.target(s)-1;
  const gift=G.play(s,4);
  assert(gift.state.event.stage && !gift.state.over);
  assert.equal(E.plan(s),null);
  s.bans[4]='black';
  check(s);
});

test('a second-slot lock can save a line that white would otherwise block',()=>{
  const s=tail();
  s.board.fill('normal',0,3);
  s.bag=['gold','lock'];
  assert.equal(G.play(s,3,0).state.replyAt,4);
  const t=G.play(s,3,1).state;
  assert(G.preview(t,4).points);
  assert.equal(E.plan(s),null);
  s.bans[4]='black';
  check(s);
});

test('an exhausted four allows a shortcut only if it cannot reopen next turn',()=>{
  const s=tail();
  s.board.fill('anchor',0,3);
  s.board[3]='normal';
  s.bans[4]='white';
  s.lineRun=[{cells:[0,1,2,3,4],count:3,closed:true}];
  assert.equal(check({...s,bag:['normal']}).length,1);
  assert.equal(check(s).length,2);
  const crossing=structuredClone(s);
  for(const j of [11,18,25]) crossing.board[j]='normal';
  assert.equal(E.plan(crossing),null);

  // Playing elsewhere leaves E1 as the only playable point.
  s.bans.fill('black',5,48);
  assert(G.exhausted(s,4));
  assert(G.preview(G.play(s,48).state,4)?.points);
  assert.equal(E.plan(s),null);
});

test('white clearing a hole can allow either a three-stone setup or a move off the line',()=>{
  const s=tail();
  for (const i of [2,9,16,23]) s.board[i]='white';
  for (const i of [21,22,24]) s.board[i]='normal';
  s.threat=30;
  s.bag[1]='gold';
  const setup=G.play(s,25);
  assert(setup.white.removed.includes(23));
  assert(G.preview(setup.state,23).borrow);
  assert.equal(E.plan(s),null);
  s.board[25]='normal';
  s.bans[26]='black';
  s.skills=['moon'];
  const off=G.play(s,0);
  assert(G.preview(off.state,23).borrow);
  assert.equal(E.plan(s),null);
  s.bans[23]='black';
  check(s);
});

test('every edge and diagonal on rectangular boards retains protected two-move wins',()=>{
  for(const [w,h,a,d] of [[9,7,58,1],[7,9,34,7],[9,8,31,10],[8,9,64,-7]]) {
    const s=tail(w,h);
    for(let k=0;k<3;k++) s.board[a+k*d]='normal';
    s.bans[a+4*d]='white';
    assert(G.preview(G.play(s,a+3*d).state,a+4*d).points);
    assert.equal(E.plan(s),null);
  }
});

test('forced replies, interruptions and a full board remain genuine engine outcomes',()=>{
  const s=tail();
  s.board.fill('white',1,5);
  s.threat=5;
  s.bans[0]='black';
  s.bans[5]='black';
  const [first]=check(s);
  assert.equal(first.white.i,5);
  assert(first.white.removed.length);
  assert.equal(first.white.cost,0); // last stone protected
  s.board.fill(null);
  s.board.fill('white',2,6);
  s.threat=1;
  s.bans.fill(null);
  s.bag[0]='lock';
  assert.equal(check(s)[0].state.reply,'interrupted');
  const stuck=tail();
  stuck.bans.fill('black',1);
  const moves=check(stuck);
  assert.equal(moves.length,1);
  assert.equal(moves[0].state.over,'stuck');
});

// Independent oracle. Try every available stone, intersection and fusion,
// without relying on the fast geometric filter or on a coaching suggestion.
function canScore(s) {
  if(s.over) return false;
  for(const type of ['lock','gold','temp']) {
    const fused=G.fuse(s,type);
    if(fused && canScore(fused)) return true;
  }
  for(const slot of s.bag.keys()) for(const i of s.board.keys()) {
    const p=G.preview(s,i,slot);
    if(!p) continue;
    if(p.points || (s.bag.length===2 && canScore(G.play(s,i,slot).state))) return true;
  }
  return false;
}

test('real games never skip a scoring route, and each saved ply can be undone and replayed',()=>{
  let two=0, verified=0, scoring=0;
  for(const seed of [1,2,3,4,6,9]) {
    const starter=['plain','lock','anchor','gold'][seed%4], survival=seed%2===0;
    const history=[G.adventure(seed,starter)];
    while(!history.at(-1).over) {
      const s=history.at(-1);
      assert(s.turn<300);
      if(s.bag.length<=2 && (s.revived || !s.skills.includes('revive'))) {
        const moves=E.plan(s);
        if(canScore(s)) {
          scoring++;
          assert.equal(moves,null,'scoring branch on seed '+seed+' at turn '+s.turn);
        }
        if(moves) {
          const branch=history.slice();
          for(const m of check(s)) {
            branch.push({...m.state,action:Turns.record(m,branch.at(-1).w)});
          }
          const end=branch.at(-1);
          assert.equal(Turns.recent(branch,moves.length).length,moves.length);
          const input={seed,starter,score:s.score,moves:Replay.encode(branch)};
          const actual=Replay.verify(input);
          assert.equal(actual.turn,end.turn);
          assert.deepEqual(actual.board,end.board);
          assert.equal(actual.over,end.over);
          const last=branch.pop();
          assert(!branch.at(-1).over);
          assert.throws(()=>Replay.verify({...input,moves:Replay.encode(branch)}),/completed/);
          branch.push(last);
          assert.equal(Replay.encode(branch),input.moves);
          if(moves.length===2) two++;
          verified++;
        }
      }
      const choice=select(s,survival);
      if(choice.s!==s) history.push(choice.s);
      const m=G.play(choice.s,choice.move.i,choice.move.slot);
      history.push(m.state.reward ? upgrade(m.state,survival) : m.state);
    }
  }
  assert(scoring && two && verified>=6);
});

test('the final pair in seed 1 is a comeback, including a seven-piece return, never a shortcut',()=>{
  const M=require('./moments.js'), I=require('./insight.js');
  const puzzle=M.trial('last');
  const real={...puzzle,demo:false,drill:null};
  assert.equal(E.plan(real),null);
  assert.deepEqual(I.escape(real),{i:48,slot:0,type:'normal',fuse:false,kind:'borrow',ends:[50],points:500});
  for(const s of [puzzle,real]) {
    const after=G.play(s,48).state;
    assert.equal(after.bag.length,1);
    assert(after.borrow.includes(50));
    assert.equal(E.plan(after),null);
    const {state:t,black:b}=G.play(after,50);
    assert.deepEqual([t.over,b.points,b.returned,t.bag.length,b.link],[null,500,7,7,'patience']);
    assert.equal(t.score,500);
  }
});
