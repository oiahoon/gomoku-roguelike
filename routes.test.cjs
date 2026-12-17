'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');
const Replay = require('./replay.js');
const {choose} = require('./scripts/balance.cjs');

function reward() {
  const s = G.adventure(11);
  Object.assign(s,{clears:4,lines:4,stage:1,reward:true,upgrades:['gold']});
  s.bans.fill('white');
  s.terrain.fill(null);
  s.bag = ['normal','gold','anchor','lock','normal','anchor'];
  return s;
}

test('fourth upgrade can prepare a pivot when no ordinary is on the board, never by skipping a target',()=>{
  const s = reward(), original = structuredClone(s);
  const t = G.upgrade(s,'temp');
  assert.deepEqual(t.bag,['normal','gold','anchor','temp','lock','anchor']);
  assert.deepEqual(t.upgrades,['gold','temp']);
  assert.equal(t.reward,false);
  assert.deepEqual(s,original);
  assert.equal(G.upgrade(s,'temp',-1),null);
  assert.equal(G.upgrade(s,'temp',null),null);
  assert.equal(G.upgrade(s,'temp',0),null);
  s.board[0]='normal';
  assert.equal(G.upgrade(s,'temp'),null);
  const v = G.upgrade(s,'temp',0);
  assert.equal(v.board[0],'temp');
  assert.equal(s.board[0],'normal');
  assert.deepEqual(s.bag,v.bag);
});

test('manual fourth-clear expansion prepares one lock without consuming a special or a land grant',()=>{
  const s = reward(), original = structuredClone(s);
  for (const dir of 'NESW') {
    const t = G.upgrade(s,'edge',dir);
    assert.equal(t.w+t.h,15);
    assert.equal(t.event.edge,dir);
    assert.equal(t.event.prepared,'lock');
    assert.deepEqual(t.bag,['normal','gold','anchor','lock','lock','anchor']);
    assert.deepEqual(s,original);
  }
  s.bag = ['gold','normal','temp'];
  assert.deepEqual(G.upgrade(s,'edge','N').bag,['gold','lock','temp']);
  assert.deepEqual(G.upgrade(s,'temp').bag,['gold','temp','temp']);
  s.bag = ['gold','temp'];
  assert.equal(G.upgrade(s,'temp'),null);
  const dry = G.upgrade(s,'edge','S');
  assert.equal(dry.event.prepared,undefined);
  assert.deepEqual(dry.bag,s.bag);
  s.skills=['land'];
  const land = G.upgrade(s,'edge','W');
  assert.equal(land.event.land,2);
  assert.deepEqual(land.bag,['gold','temp','normal','lock']);
  assert.deepEqual(s.bag,['gold','temp']);
});

test('manual upgrade changes do not reach the second clear, old saves, free play or drills',()=>{
  const s = reward();
  for (const other of [{clears:2},{rulesVersion:2},{rulesVersion:undefined},{adventure:false},{demo:true}]) {
    const old = {...s,...other};
    assert.equal(G.upgrade(old,'temp'),null);
    assert.deepEqual(G.upgrade(old,'edge','E').bag,old.bag);
  }
  const auto = {...s,reward:false,clears:5,upgrades:['gold','edge']};
  auto.bag = Array(6).fill('normal');
  auto.board.fill('normal',0,4);
  const u = G.play(auto,4).state;
  assert.equal(u.event.edge,'E');
  assert.ok(!u.bag.includes('lock'));
  assert.equal(u.event.prepared,undefined);
});

test('a rooted pivot contributes once per scoring turn, before multipliers, and becomes ordinary',()=>{
  const s = G.upgrade(reward(),'temp');
  s.board.fill('normal',0,4);
  s.board[1] = s.board[2] = 'temp';
  const before = structuredClone(s);
  const p = G.preview(s,4,1);
  assert.equal(p.pivotBonus,90);
  assert.equal(p.flat,90);
  assert.equal(p.points,380);
  assert.equal(p.removed.length,3);
  const {black,state} = G.play(s,4,1);
  assert.deepEqual(p,black);
  assert.equal(state.board[1],'normal');
  assert.equal(state.board[2],'normal');
  assert.equal(state.score,380);
  assert.deepEqual(s,before);
  for(const alt of [{rulesVersion:2},{upgrades:['temp','gold']},{upgrades:['gold','edge']},{demo:true}]) {
    assert.equal(G.preview({...s,...alt},4).pivotBonus,0);
  }
  for(const j of [11,18,25,32]) s.board[j]='normal';
  s.board[11]='temp';
  const cross=G.preview(s,4);
  assert.equal(cross.lines.length,2);
  assert.equal(cross.pivotBonus,90);
  s.board[1]=s.board[2]=s.board[11]='anchor';
  s.skills=['echo'];
  assert.equal(G.preview(s,4).pivotBonus,0);
  s.bag[0]='temp';
  assert.equal(G.preview(s,4).pivotBonus,90);
  assert.equal(G.preview(s,5).pivotBonus,0);
});

test('leaderboard replays the no-target pivot choice and rejects invented targets',()=>{
  for (let seed = 1; seed <= 40; seed++) {
    const history = [G.adventure(seed)];
    let prepared=false;
    while (!history.at(-1).over) {
      const s=history.at(-1);
      const {i,slot}=choose(G,s);
      let t=G.play(s,i,slot).state;
      if (t.reward) {
        if (t.clears===4) {
          t=G.upgrade(t,'temp');
          if (!t) break;
          prepared=true;
        } else {
          t=G.upgrade(t,G.offers(t)[0] || 'gold') ?? G.upgrade(t,'edge','N');
        }
      }
      history.push(t);
      assert(history.length < Replay.maxActions);
    }
    if (!prepared) continue;
    const moves=Replay.encode(history);
    const input={seed,starter:'plain',moves,score:history.at(-1).score};
    assert.deepEqual(Replay.verify(input), history.at(-1));
    const actions = moves.match(/../g);
    const index = actions.indexOf((254+81).toString(36));
    assert(index>=0);
    actions[index]=(254+80).toString(36);
    assert.throws(()=>Replay.verify({...input,moves:actions.join('')}),/Illegal action/);
    return;
  }
  assert.fail('No empty-board pivot test case was reached');
});
