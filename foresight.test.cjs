'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');

const cell = c => 7 * (Number(c[1])-1) + c.charCodeAt(0) - 65;
const play = (s,c) => G.play(s,cell(c));
function board(level, black, white, forbidden = []) {
  const s = G.adventure(3);
  s.level = level;
  s.terrain.fill(null);
  s.bans.fill(null);
  s.bag.fill('normal');
  for (const c of black.split(' ')) s.board[cell(c)] = 'normal';
  for (const c of white.split(' ')) s.board[cell(c)] = 'white';
  for (const c of forbidden) s.bans[cell(c)] = 'black';
  return s;
}
function legacy(s) {
  const copy = JSON.parse(JSON.stringify(s));
  delete copy.aiVersion;
  return copy;
}

test('standard defuses the intersection of two future open threes before attacking', () => {
  const s = board('standard','B4 C4 D2 D3','A7 B7 C7');
  assert.equal(s.aiVersion,G.aiVersion);
  const r = play(s,'G7');
  assert.equal(r.white.i,cell('D4'));
  assert.equal(r.state.defense,'read');
  assert.equal(r.state.threat,null);
  // On the old policy white promises D7 and allows D4 to develop both axes.
  const old = play(legacy(s),'G7');
  assert.equal(old.state.threat,cell('D7'));
  const reply = play(old.state,'D4');
  assert.equal(reply.white.i,cell('D7'));
  for (const [next,a,b] of [['E4','A4','F4'],['D5','D1','D6']]) {
    const line = play(reply.state,next);
    // One reply cannot cover both ends.
    assert.ok([a,b].some(c => G.preview(line.state,cell(c))?.points));
  }
});

test('expert anticipates a setup before its promised clear, while old saves keep that opening', () => {
  const s = board('expert','C1 C3 C4','A2 B2 C2',['C6','C7']);
  const old = play(legacy(s),'G7');
  assert.equal(old.white.i,cell('D2'));
  assert.equal(old.state.threat,cell('E2'));
  // C2 has only three neighbors. C5 before the clear turns it into a
  // full strict borrow, even though no black four exists right now.
  const setup = play(old.state,'C5');
  assert.equal(setup.white.i,cell('E2'));
  assert.equal(G.preview(setup.state,cell('C2')).points,200);
  const safer = play(s,'G7');
  assert.equal(safer.state.threat,null);
  assert.notEqual(safer.white.i,cell('D2'));
  const standard = play({...s,level:'standard'},'G7');
  assert.equal(standard.state.threat,cell('E2'));
});

test('expert ignores impossible setups and honors a legal forecast after restoration', () => {
  for (const banned of ['C5','C2']) {
    const s = board('expert','C1 C3 C4','A2 B2 C2',['C6','C7',banned]);
    const offered = play(s,'G7').state;
    assert.equal(offered.threat,cell('E2'));
    const restored = JSON.parse(JSON.stringify(offered));
    assert.equal(play(restored,'A7').white.i,offered.threat);
  }
});

test('the deeper search depends only on public information and leaves the input intact', () => {
  for (const s of [board('standard','B4 C4 D2 D3','A7 B7 C7'),
    board('expert','C1 C3 C4','A2 B2 C2',['C6','C7'])]) {
    s.skills = ['storm','moon'];
    const snapshot = JSON.stringify(s);
    const r = play(s,'G7');
    assert.equal(JSON.stringify(s),snapshot);
    for (const bag of [['normal','gold'],['normal','anchor','lock','normal','gold']]) {
      const other = play({...s,bag},'G7');
      assert.deepEqual(other.white,r.white);
      assert.equal(other.state.threat,r.state.threat);
      assert.equal(other.state.rng,r.state.rng);
    }
    const casual = {...s,level:'casual'};
    assert.deepEqual(play(casual,'G7').white,play(legacy(casual),'G7').white);
  }
});

test('free game 2: only expert avoids giving black a 400 point counter on D3', () => {
  const Turns = require('./turns.js');
  for (const [level,old] of [['standard',false],['expert',true],['expert',false]]) {
    const start=G.create(2,level);
    let s=old?legacy(start):start;
    for(const c of ['A3','B3','C3']) s=play(s,c).state;
    const r=play(s,'G7');
    const entry=Turns.describe(Turns.record(r,7));
    const setup=play(r.state,'E3').state;
    if(level==='expert' && !old) {
      assert.match(entry.detail,/C5.*放弃冲四.*借位/);
      assert.equal(r.state.threat,null);
      assert.equal(setup.board[cell('D3')],'white');
      assert.equal(G.preview(setup,cell('D3')),null);
    } else {
      assert.equal(r.state.threat,cell('D7'));
      assert.doesNotMatch(entry.detail,/放弃冲四/);
      assert.equal(play(setup,'D3').black.points,400);
    }
  }
});

test('free game 2: standard takes C5 instead of forecasting B7', () => {
  const opening=s=>['C4','D4','E2','E3'].reduce((t,c)=>play(t,c).state,s);
  const start=G.create(2,'standard');
  assert.equal(opening(legacy(start)).threat,cell('B7'));
  const s=opening(start);
  assert.equal(s.lastWhite,cell('C5'));
  assert.equal(s.defense,'read');
  assert.equal(s.threat,null);
});
