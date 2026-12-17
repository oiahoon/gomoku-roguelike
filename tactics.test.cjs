'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');
const point = c => 7 * (Number(c[1])-1) + c.charCodeAt(0)-65;
const put = (list, names, value) => {
  for (const c of names.split(' ')) list[point(c)] = value;
};

function position(black, white = '', level = 'expert') {
  const s = G.adventure(3);
  s.level = level;
  s.terrain.fill(null);
  s.bans.fill(null);
  s.bag.fill('normal');
  put(s.board,black,'normal');
  if (white) put(s.board,white,'white');
  return s;
}

test('expert prevents a double open three before either four exists', () => {
  const s = position('B4 C4 D2 D3 E1','B6 B2 C6 G2');
  const r = G.play(s,point('G7'));
  assert.equal(r.white.i,point('D4'));
  assert.equal(r.state.defense,'read');
  // Taking C3 instead lets D4 create two open threes. For every possible
  // white cut, one black extension still has two distinct ways to finish.
  const missed = {...s,board:s.board.slice()};
  put(missed.board,'G7 D4','normal');
  put(missed.board,'C3','white');
  for (let w=0;w<49;w++) {
    if (!G.legal(missed,w,'white')) continue;
    const after = {...missed,board:missed.board.slice()};
    after.board[w] = 'white';
    const horizontal = !['A4','E4','F4'].map(point).includes(w);
    const [setup,a,b] = horizontal ? ['E4','A4','F4'] : ['D5','D1','D6'];
    assert.ok(G.legal(after,point(setup)));
    after.board[point(setup)] = 'normal';
    assert.ok(G.preview(after,point(a)).points);
    assert.ok(G.preview(after,point(b)).points);
  }
});

test('expert weighs a counter before making a four that would release C2', () => {
  const s = position('C1 C3 C4 C5','A2 B2 C2');
  put(s.bans,'C6 C7','black');
  const r = G.play(s,point('G7'));
  assert.equal(r.state.threat,null);
  const standard = G.play({...s, level:'standard'},point('G7'));
  assert.equal(standard.state.threat,point('E2'));
  const reply = G.play(standard.state,point('A7'));
  assert.ok(reply.state.borrow.includes(point('C2')));
  assert.equal(G.preview(reply.state,point('C2')).points,100);
});

test('standard can guard an adjacent lock setup in preference to an exposed attack', () => {
  const s = position('A2 B2 C2','B4 C4 D4','standard');
  put(s.bans,'F2','black');
  put(s.bans,'F4','white');
  const r = G.play(s,point('G7'));
  assert.ok(['D2','E2'].map(point).includes(r.white.i));
  assert.equal(r.state.defense,'guard');
});

for (const level of ['standard','expert']) {
  test(level + ' denies the better terrain when two open fours compete', () => {
    const s = position('B2 C2 D2 E2 B4 C4 D4 E4','',level);
    for (const [first,tile] of [['F4','gold'],['A4','spring'],['F2','gold'],['A2','spring']]) {
      s.terrain.fill(null);
      s.terrain[point(first)] = tile;
      const r = G.play(s,point('G7'));
      assert.equal(r.white.i,point(first));
      assert.equal(r.state.defense,'block');
    }
  });

  test(level + ' distinguishes long lines from a multi-line score', () => {
    const s = position('A1 B1 D1 E1 F1 G1 B5 C5 E5 F5 D3 D4 D6 D7','',level);
    assert.equal(G.preview(s,point('C1')).points,100);
    assert.equal(G.preview(s,point('D5')).points,200);
    assert.equal(G.play(s,point('G7')).white.i,point('D5'));
  });

  test(level + ' reads the board and learned skills, never the hand or hidden bag', () => {
    const s = position('B2 C2 D2 E2 B4 C4 D4 E4','',level);
    s.skills = ['seal','storm','echo'];
    s.board[point('C2')] = 'lock';
    // C2 blocks D2 and B2 which are already black.
    s.terrain[point('F2')] = 'spring';
    const input = JSON.stringify(s);
    const r = G.play(s,point('G7'));
    assert.equal(JSON.stringify(s),input);
    assert.equal(r.white.i,point('F2'));
    for (const bag of [['normal','gold'], ['normal','anchor','lock','gold'],Array(20).fill('normal')]) {
      const alt = G.play({...s,bag},point('G7'));
      assert.equal(alt.white.i,r.white.i);
      assert.equal(alt.state.rng,r.state.rng);
      assert.equal(alt.state.threat,r.state.threat);
    }
  });
}
