'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const G=require('./engine.js'),I=require('./insight.js');
function line(n=3) {
  const s=G.adventure(1);
  s.bans.fill(null); s.terrain.fill(null);
  s.board.fill('normal',0,3);
  s.bag=Array(n).fill('normal');
  s.level='expert';
  return s;
}
function verify(s,kind,fuse=false) {
  const before=structuredClone(s), plan=I.escape(s);
  assert.deepEqual(s,before);
  assert.equal(plan.kind,kind);
  assert.equal(plan.fuse,fuse);
  const ready=fuse?G.fuse(s,'lock'):s;
  const result=G.play(ready,plan.i,plan.slot);
  assert(!result.black.points);
  assert(plan.ends.some(j=>G.preview(result.state,j)?.points));
}
test('a protected five can run out, but its point can still finish a crossing',()=>{
  const {choose}=require('./scripts/balance.cjs');
  const s=line(2);
  s.board.fill('anchor',0,3);
  s.bans[3]=s.bans[4]='white';
  s.lineRun=[{cells:[0,1,2,3,4],count:3,closed:true}];
  const before=structuredClone(s);
  assert.equal(I.escape(s),null);
  assert.equal(choose(G,s,null,true).forced,false);
  assert.deepEqual(s,before);

  // E1 cannot complete the horizontal line by itself. E5 creates a cross.
  s.board[3]='normal';
  for(const j of [11,18,25]) s.board[j]='normal';
  assert(G.exhausted(s,4));
  const hint=I.escape(s);
  assert.equal(hint.i,32);
  assert.deepEqual(hint.ends,[4]);
  const next=G.play(s,hint.i).state;
  assert.equal(G.preview(next,4).lines.length,2);
  assert.equal(choose(G,s,null,true).forced,true);
});

test('an exhausted finish does not mask a different two-stone escape',()=>{
  const s=line(2);
  s.board[3]='normal';
  s.bans[4]=s.bans[46]='white';
  s.board.fill('normal',42,45);
  s.lineRun=[{cells:[0,1,2,3,4],count:3,closed:true}];
  verify(s,'safe');
  assert.deepEqual(I.escape(s).ends,[46]);
});

test('escape costs one stock only when a crafted lock is necessary',()=>{
  verify(line(),'lock',true);
  const s=line(2);
  assert.equal(I.escape(s),null);
  s.bag[1]='lock';
  verify(s,'lock');
  s.bans[4]='white';
  verify(s,'safe');
  s.bans[4]='black';
  assert.equal(I.escape(s),null);
  assert.equal(I.escape({...line(),fused:true}),null);
});
test('escape respects the last stone, reward, active tutorial, immediate win and hidden draws',()=>{
  for(const patch of [{bag:['lock']},{reward:true},{demo:true},{over:'stuck'},{adventure:false}])
    assert.equal(I.escape({...line(),...patch}),null);
  const s=line(9);
  assert.equal(I.escape(s),null);
  s.dry=5;
  const plan=I.escape(s);
  s.bag.fill('gold',3); s.rng++;
  assert.deepEqual(I.escape(s),plan);
  s.board[3]='normal';
  assert.equal(I.escape(s),null);
});
test('the announced reply and distinct open ends are safe setups even without fusion',()=>{
  const s=line(2);
  s.board.fill('white',7,11); s.threat=11;
  verify(s,'forecast');
  const t=line(2);
  t.board[0]=null;t.board[3]='normal';
  verify(t,'fork');
});
test('a publicly visible borrow can replace a paid lock even with only three stones',()=>{
  const s=line();
  s.board.fill(null);
  for(const i of [2,9,16,23]) s.board[i]='white';
  s.threat=30;
  for(const i of [28,29,31]) s.board[i]='normal';
  verify(s,'borrow');
  const h=I.escape(s);
  assert.equal(h.i,32);
  assert.equal(h.ends[0],I.setup(s,h.i,h.slot).i);
  const next=G.play(s,h.i,h.slot).state;
  assert.equal(G.preview(next,h.ends[0]).points,h.points);
});
test('interrupt advice needs a playable, surviving lock and an actual white reply',()=>{
  const s=line();
  s.threat=35; s.bans[35]='black';
  for(const i of [14,21,28,42]) s.board[i]='white';
  assert.deepEqual(I.interrupts(s),[]);
  assert.deepEqual(I.interrupts(G.fuse(s,'lock')),[36]);
  s.bag[2]='lock';
  assert.deepEqual(I.interrupts(s),[36]);
  s.bag=['lock'];
  assert.deepEqual(I.interrupts(s),[]);
  s.skills=['revive'];
  assert.deepEqual(I.interrupts(s),[36]);
  s.board[36]='normal';
  assert.deepEqual(I.interrupts(s),[]);
  for(const i of [37,38,39,40]) s.board[i]='normal';
  s.board[36]=null;
  assert(G.preview(s,36).points);
  assert.deepEqual(I.interrupts(s),[]);
});

function endgame() {
  const s=line(4);
  s.board.fill(null);
  // White is about to free C4. F4 is only useful *after* that happens.
  for(const i of [2,9,16,23]) s.board[i]='white';
  for(const i of [21,22,24]) s.board[i]='normal';
  s.threat=30;
  s.bag[1]='gold';
  s.dry=5;
  return s;
}
test('late rescue finds a borrow hidden behind a white stone, with two to four stones left',()=>{
  const s=endgame();
  const expected={i:25,slot:0,type:'normal',fuse:false,kind:'borrow',ends:[23],points:400};
  for(const stock of [2,3,4]){
    const a={...s,bag:s.bag.slice(0,stock)};
    assert.deepEqual(I.escape(a),expected);
    verify(a,'borrow');
    const {state}=G.play(a,25,0);
    assert.equal(G.preview(state,23,0).points,expected.points);
  }
  assert.equal(I.escape({...s,dry:4}),null);
  assert.equal(I.escape({...s,bag:[...s.bag,'normal']}),null);
  assert.equal(I.escape({...s,bag:['normal']}),null);
  assert.equal(I.escape({...s,threat:null}),null);
  s.bans[23]='black';
  assert.equal(I.escape(s),null);
});
test('late borrow uses only public stones and yields to an existing two-step route or immediate five',()=>{
  const s=endgame(),expected=I.escape(s);
  s.rng++;
  Object.defineProperty(s.bag,'3',{get(){throw Error('hidden draw read')}});
  assert.deepEqual(I.escape(s),expected);
  s.board.fill('normal',35,38);
  s.bans[39]='white';
  assert.equal(I.escape(s).kind,'safe');
  assert.deepEqual(I.escape(s),I.escape({...s,dry:0}));
  s.board[38]='normal';
  assert.equal(I.escape(s),null);
});
test('Moon allows an off-line move to prepare an already complete opening',()=>{
  const s=endgame();
  s.board[25]='normal';
  s.bans[26]='black';
  assert.equal(I.escape(s),null);
  s.skills=['moon'];
  verify(s,'borrow');
  assert.deepEqual(I.escape(s),{i:0,slot:0,type:'normal',fuse:false,kind:'borrow',ends:[23],points:400});
});
