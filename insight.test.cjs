'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');
const Insight = require('./insight.js');
const Moments = require('./moments.js');

function fixture(pieces=[], bans=[]) {
  const s = G.adventure(11);
  s.bans.fill(null);
  s.terrain.fill(null);
  s.bag.fill('normal');
  for (const i of pieces) s.board[i]='normal';
  for (const i of bans) s.bans[i]='black';
  return s;
}

test('seed 11: taking F6 leaves a plain five at F4, preparing G4 earns the bonus', () => {
  let s = G.adventure(11, 'plain', 24);
  for (const i of [24,23,25,22]) s = G.play(s,i).state;
  s = G.play(s,15,2).state;
  assert.equal(s.threat,40);
  const before = structuredClone(s);
  assert.equal(Insight.setup(s,40), null);
  const redirect = G.play(s,40).state;
  assert.deepEqual(Insight.borrow(redirect)[0],{i:26,slot:2,points:200,factor:1});
  // The newly drawn gold isn't in the player's hand during the setup.
  assert.deepEqual(Insight.setup(s,27),{i:26,slot:1,points:400,factor:2});
  const after = G.play(s,27).state;
  const options = Insight.borrow(after);
  assert.deepEqual(options[0],{i:26,slot:2,points:800,factor:2});
  assert.equal(options.length,5);
  assert.ok(options.slice(1).every(x => x.factor===1 && x.points===0));
  assert.deepEqual(s,before);
});

test('hints distinguish bare holes, a scoring five, strict borrowing and moon', () => {
  const s = G.play(Moments.trial('skills'),17).state;
  const options = Insight.borrow(s);
  assert.deepEqual(options[0],{i:24,slot:0,points:1800,factor:3});
  assert.deepEqual(options[1],{i:40,slot:0,points:400,factor:2});
  assert.equal(options.at(-1).points,0);
  s.bans[24]='black';
  s.bans[40]='white';
  assert.ok(Insight.borrow(s).every(x=>x.i!==24));
  assert.equal(Insight.borrow(s)[0].i,40);
  assert.deepEqual(Insight.borrow({...s,reward:true}),[]);
  assert.deepEqual(Insight.borrow({...s,over:'stuck'}),[]);
  assert.equal(Insight.setup(Moments.trial('skills'),17).points,1800);
});

test('preview respects the visible hand, even when the tax can take a visible ordinary stone', () => {
  const s = Moments.trial('skills');
  s.bag=['gold','normal','lock','normal'];
  const plan = {i:24,slot:2,points:1200,factor:3};
  assert.deepEqual(Insight.setup(s,17),plan);
  assert.equal(Insight.borrow(G.play(s,17).state)[0].points,1800);
  s.bag[3]='gold';
  assert.deepEqual(Insight.setup(s,17),plan);
  assert.equal(Insight.borrow(G.play(s,17).state)[0].points,1200);
  s.skills.push('wind');
  assert.deepEqual(Insight.setup(s,17),{i:24,slot:1,points:1800,factor:3});
  s.bag=['gold','normal'];
  assert.equal(Insight.setup(s,17).slot,1);
  s.bag=['gold'];
  assert.equal(Insight.setup(s,17),null);
});

test('a hidden tax payment cannot promise a transferred spirit or reveal the draw', () => {
  const s={...Moments.trial('skills'),demo:false,skills:['moon'],
    spirit:{slot:1,i:null,form:'moon',spent:false}};
  const plan={i:24,slot:2,points:1200,factor:3};
  for (const tail of ['normal','gold','lock','anchor']) {
    s.bag=['gold','normal','lock',tail];
    const before=structuredClone(s);
    assert.deepEqual(Insight.setup(s,17),plan);
    assert.deepEqual(s,before);
    const {state}=G.play(s,17);
    const reply=G.preview(state,plan.i,state.bag.indexOf('lock'));
    assert.equal(reply.points,tail==='normal' ? plan.points : plan.points+240);
  }
  Object.defineProperty(s.bag,'3',{get(){throw Error('hidden draw read')}});
  assert.deepEqual(Insight.setup(s,17),plan);
  // A hidden spirit also cannot promise to transfer to a visible stone.
  s.spirit.slot=3;
  assert.deepEqual(Insight.setup(s,17),plan);
});

test('guaranteed spirit bonuses survive duplicate pieces, tax and fully visible hands', () => {
  const s={...Moments.trial('skills'),demo:false,skills:['moon'],
    spirit:{slot:1,i:null,form:'moon',spent:false},bag:['gold','normal','lock']};
  const bonus={i:24,slot:2,points:1440,factor:3};
  assert.deepEqual(Insight.setup(s,17),bonus); // tax always passes the mark to the lock
  s.bag=['gold','normal','lock','normal'];
  s.spirit.slot=2;
  assert.deepEqual(Insight.setup(s,17),bonus);
  s.bag=['gold','lock','lock','gold'];
  assert.deepEqual(Insight.setup(s,17),bonus);
  s.bag=['gold','normal','normal','gold'];
  s.spirit.slot=1;
  assert.deepEqual(Insight.setup(s,17),{...bonus,slot:1});
  s.spirit.slot=2;
  assert.deepEqual(Insight.setup(s,17),{...bonus,slot:1,points:1200});
  s.skills.push('wind');
  const plan=Insight.setup(s,17);
  assert.equal(plan.slot,2);
  assert.equal(plan.points,Insight.borrow(G.play(s,17).state)[0].points);
});

test('no setup hint on a scoring move, stopped forecast, diversion or illegal cell', () => {
  const s = G.demo();
  s.bag[2]='lock';
  for (const [i,slot] of [[40,0],[39,2],[41,2],[40,2],[24,0],[0,3]]) {
    assert.equal(Insight.setup(s,i,slot),null);
  }
  assert.equal(Insight.setup({...s,threat:null},17),null);
  s.board[24]=null;
  assert.ok(G.preview(s,24).points>0);
  assert.equal(Insight.setup(s,24),null);
});

test('last stone considers stage supply, refunds, revival, and zero-refund scoring', () => {
  const s=fixture([21,22,23,24]);
  assert.equal(Insight.last(s),null);
  s.bag = ['normal'];
  assert.deepEqual(Insight.last(s),{kind:'save',i:25,points:100});
  s.skills=['revive'];
  assert.equal(Insight.last(s).kind,'save');
  s.bag=['anchor'];
  for (const i of [21,22,23,24]) s.board[i]='anchor';
  assert.deepEqual(Insight.last(s),{kind:'revive',i:25,points:100});
  assert.deepEqual(Insight.last({...s,revived:true}),{kind:'end',i:null,points:100});
  assert.deepEqual(Insight.last({...s,clears:2}),{kind:'save',i:25,points:100});
  s.board.fill(null);
  assert.deepEqual(Insight.last({...s,revived:true}),{kind:'end',i:null,points:0});
  assert.equal(Insight.last(s).kind,'revive');
  assert.equal(Insight.last({...s,over:'empty'}),null);
  assert.equal(Insight.last({...s,reward:true}),null);
  s.bans.fill('black');
  s.bans[0]=null;
  assert.deepEqual(Insight.last(s),{kind:'end',i:null,points:0});
});

test('a live three has a real path to an open four, including split threes', () => {
  assert.deepEqual(Insight.shape(fixture([23,25]),24),
    {kind:'three',lines:[[23,24,25]],ends:[22,26]});
  assert.deepEqual(Insight.shape(fixture([22,25]),24),
    {kind:'three',lines:[[22,24,25]],ends:[23]});
  assert.deepEqual(Insight.shape(fixture([23,25],[21]),24).ends,[26]);
  assert.equal(Insight.shape(fixture([23,25],[21,27]),24),null);
  assert.equal(Insight.shape(fixture([23,25],[22]),24),null);
  assert.equal(Insight.shape(fixture([21,22]),23),null);
  assert.equal(Insight.shape(fixture([19,20]),21),null);
  assert.equal(Insight.shape(fixture([22,23,25,26]),24),null);
  assert.equal(Insight.shape(fixture([23,25],[24]),24),null);
  // Both extensions would be cleared by a perpendicular five.
  assert.equal(Insight.shape(fixture([23,25,1,8,15,29,5,12,19,33]),24),null);
});

test('both ends must be playable for an open four; a double threat requires separate wins', () => {
  const s=fixture([22,23,25]);
  s.bans[21]='white';
  assert.deepEqual(Insight.shape(s,24),{kind:'four',lines:[[22,23,24,25]],ends:[21,26]});
  s.bans[26]='black';
  assert.equal(Insight.shape(s,24),null);
  const fork = fixture([22,23,25,17,31,38],[21,45]);
  assert.deepEqual(Insight.shape(fork,24),
    {kind:'fork',lines:[[22,23,24,25],[17,24,31,38]],ends:[26,10]});
  assert.equal(Insight.shape(fixture([23,25,17,31]),24).kind,'fork');
  assert.equal(Insight.shape(fixture([22,23,25,17,31]),24).kind,'fork');
  // Multiple windows with one gap do not form a fork.
  assert.equal(Insight.shape(fixture([21,22,25,26]),24),null);
});

test('a quiet extension that exhausts one end cannot make a live three',()=>{
  const s=fixture([1,2]);
  s.bans[0]=s.bans[4]='white';
  s.board[10]='lock';
  assert.equal(Insight.shape(s,3).kind,'three');
  s.lineRun=[{cells:[0,1,2,3,4],count:3,closed:true}];
  const before=structuredClone(s);
  assert.equal(Insight.shape(s,3),null);
  assert.deepEqual(s,before);
});

test('diagonal cues follow expanded rectangular coordinates', () => {
  const s=fixture();
  s.w=9; s.h=7;
  s.board=Array(63).fill(null);
  s.bans=Array(63).fill(null);
  s.terrain=Array(63).fill(null);
  s.board[39]='anchor';
  s.board[23]='temp';
  assert.deepEqual(Insight.shape(s,31),{kind:'three',lines:[[39,31,23]],ends:[47,15]});
});
