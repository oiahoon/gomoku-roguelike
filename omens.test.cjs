'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const O = require('./omens.js');
const G = require('./engine.js');
const grid = overrides => ({
  adventure:true, rulesVersion:23, seed:1, stage:1, w:7, h:7,
  board:Array(49).fill(null),bans:Array(49).fill(null),terrain:Array(49).fill(null),
  borrow:[],rng:123,...overrides
});
const hand = (i, ...lines) => ({i,lines});
const row=[0,1,2,3,4], col=[0,7,14,21,28];
const empty = {omenHit:null,omenBonus:0};

test('three distinct stage events use a dedicated stream, never affecting the board or bag',()=>{
  const orders=new Set();
  for (let seed=0;seed<60;seed++) {
    const order=[];
    for (let stage=1;stage<=3;stage++) {
      const s=grid({seed,stage}), saved=structuredClone(s);
      O.start(s);
      const {omen,...rest}=s;
      assert.deepEqual(rest,saved);
      assert.equal(omen.left,6);
      assert(O.describe(omen));
      saved.rng=66;
      O.start(saved);
      assert.deepEqual(saved.omen,omen);
      assert.equal(new Set(omen.marks).size,{meteor:3,twins:2,tide:0}[omen.kind]);
      order.push(omen.kind);
    }
    assert.equal(new Set(order).size,3);
    orders.add(order.join('/'));
  }
  assert.equal(orders.size,6);
});

test('adventure events skip legacy runs, teaching, practice, stage zero and later stages',()=>{
  for (const flags of [{adventure:false},{rulesVersion:22},{intro:true},{demo:true},
    {demo:true,drill:'trace'},{over:'stuck'},{stage:0},{stage:4}]) {
    const s=grid(flags);
    O.start(s);
    assert.equal(s.omen,undefined);
  }
  const s=grid({demo:true,drill:'omen'});
  O.start(s);
  assert(s.omen);
  assert.deepEqual(O.preview({...s,rulesVersion:22},hand(0,s.omen.marks)),empty);
});

test('stars spawn on a contiguous playable five, including rectangular boards and diagonals',()=>{
  for (const path of [[0,1,2,3,4],[0,9,18,27,36],[0,10,20,30,40],[36,28,20,12,4]]) {
    const s=grid({w:9,h:7,board:Array(63).fill('white'),bans:Array(63).fill(null)});
    for (const i of path) s.board[i]=null;
    s.board[path[0]]='anchor';
    s.board[path[3]]='normal';
    O.start(s);
    assert.equal(s.omen.kind,'meteor');
    assert.deepEqual(new Set(s.omen.marks),new Set([path[1],path[2],path[4]]));
    s.bans[path[1]]='black';
    O.start(s);
    assert.equal(s.omen.kind,'tide');
  }
});

test('meteor pays the best single line once and spends touched stars without mutating prior snapshots',()=>{
  const s=grid({omen:{kind:'meteor',marks:[0,1,2],left:4,charged:false}});
  assert.equal(O.preview(s,hand(7,col)).omenBonus,100);
  const all=O.preview(s,hand(0,row,col));
  assert.equal(all.omenBonus,800);
  assert.equal(all.omenHit.label,'三星连珠');
  s.omen.marks=[0,1,7];
  const b=hand(0,row,col), before=structuredClone(s), next={...s};
  assert.equal(O.preview(s,b).omenBonus,300);
  O.advance(next,b);
  assert.equal(next.omen,null);
  assert.deepEqual(s,before);
  O.advance(s,hand(4,row));
  assert.deepEqual(s.omen.marks,[7]);
  assert.equal(s.omen.left,3);
});

test('twins need two scoring placements, even when the first passes through both marks',()=>{
  const s=grid({omen:{kind:'twins',marks:[0,1],left:6,charged:false}});
  const b=hand(4,row);
  assert.deepEqual(O.preview(s,hand(0)),empty);
  assert.equal(O.preview(s,b).omenBonus,75);
  assert.equal(O.preview(s,b).omenHit.label,'双生蓄力');
  const before=structuredClone(s), next={...s};
  O.advance(next,b);
  assert.deepEqual(s,before);
  assert(next.omen.charged);
  assert.deepEqual(next.omen.marks,[1]);
  assert.deepEqual(O.preview(next,hand(7,col)),empty);
  assert.equal(O.preview(next,b).omenBonus,300);
  O.advance(next,b);
  assert.equal(next.omen,null);
});

test('tide needs a finish on the opening, honors both turns and keeps fresh white clears',()=>{
  const s=grid({seed:4,borrow:[0,1,2]});
  s.bans[2]='black';
  O.start(s);
  assert.deepEqual(s.omen.marks,[0,1]);
  assert.deepEqual(O.preview(s,hand(0)),empty);
  assert.deepEqual(O.preview(s,hand(3,row)),empty);
  assert.equal(O.preview(s,hand(0,row)).omenBonus,100);
  O.advance(s,hand(0,row),{removed:[6,7]});
  assert.deepEqual(s.omen.marks,[6,7,1]);
  assert.equal(O.preview(s,hand(1,row)).omenBonus,100);
  O.advance(s,hand(8),null);
  assert.deepEqual(s.omen.marks,[6,7]);
  O.advance(s,hand(9),null);
  assert.deepEqual(s.omen.marks,[]);
});

test('the sixth placement still earns a bonus; expansion remaps all marks and fresh spots',()=>{
  const s=grid({seed:4,borrow:[0,2]});
  O.start(s);
  const remapped=O.remap(s.omen,i=>i+9);
  assert.deepEqual(remapped.fresh,[9,11]);
  assert.deepEqual(remapped.marks,[9,11]);
  assert.deepEqual(s.omen.marks,[0,2]);
  assert.equal(O.remap(null,i=>i+9),null);
  for (let i=0;i<5;i++) O.advance(s,hand(9),{removed:[0,2]});
  assert.equal(s.omen.left,1);
  assert.equal(O.preview(s,hand(0,row)).omenBonus,100);
  O.advance(s,hand(0,row),{removed:[7]});
  assert.equal(s.omen,null);
});

test('actual adventure settles the stage first and the next star clear adds points after multipliers',()=>{
  const s=G.adventure(1);
  s.bans.fill('white');
  s.terrain.fill(null);
  s.board.fill('normal',0,4);
  s.bag.fill('normal');
  s.clears=2;
  s.spirit=null;
  const {state:next,black}=G.play(s,4);
  assert.equal(black.omenBonus,0);
  assert.equal(next.omen.left,6);
  assert.equal(next.omen.kind,'meteor');
  const after=G.upgrade({...next,clears:4},'edge','W');
  assert.deepEqual(after.omen.marks,next.omen.marks.map(i=>i+1+Math.floor(i/s.w)));
  after.board.fill('normal',0,4);
  after.bag[0]='gold';
  after.omen={kind:'meteor',marks:[0,1,2],left:1,charged:false};
  const snapshot=structuredClone(after);
  const base=G.preview({...after,omen:null},4);
  const result=G.play(after,4);
  assert.equal(result.black.points,base.points+800);
  assert.equal(result.black.returned,base.returned);
  assert.equal(result.state.omen,null);
  assert.deepEqual(after,snapshot);
});
