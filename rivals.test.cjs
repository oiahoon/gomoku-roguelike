'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');
const index = (point,w=7) => point.charCodeAt(0)-65+(Number(point[1])-1)*w;
function position(black, white, skills = []) {
  const s = G.adventure(1);
  s.level='standard';
  s.stage=1;
  s.terrain.fill(null);
  s.bans.fill(null);
  s.bag.fill('normal');
  s.skills=skills;
  for (const [type,line] of Object.entries({normal:black,white}))
    for (const c of line.split(' ')) if (c) s.board[index(c)]=type;
  return s;
}
const crossroads = () => position('E3 E4 E7','F4 B6 D6 E6 C7',['echo','edgewise','moon']);

test('after four misses the expert can press for a four instead of cutting a quiet three', () => {
  const s = {...position('A1 B1','A7 B7 C7'), level:'expert', stage:3, clears:10, dry:3};
  const reply = patch => G.play({...s,...patch},index('C1')).state;
  const now = reply({});
  assert.equal(now.dry,4);
  assert.deepEqual([now.replyAt,now.threat],[index('E7'),index('D7')]);
  assert.equal(reply({daily:'2026-12-17'}).replyAt,now.replyAt);
  assert.equal(reply({bag:['normal','lock','anchor']}).replyAt,now.replyAt);
  for (const patch of [{dry:2},{rulesVersion:18},{intro:true},{demo:true}]) {
    const t = reply(patch);
    assert.deepEqual([t.replyAt,t.threat,t.defense],[index('E1'),null,'guard']);
  }
  // D7 remains committed even if a cut has become urgent in the meantime.
  const follow = G.play(now,index('D1'));
  assert.equal(follow.white.i,now.threat);
  assert.equal(follow.white.lines.length,1);
  assert(G.preview(follow.state,index('E1')).points);
});

test('late pressure cannot override a mandatory block, an open fork or an anticipated fork', () => {
  for (const [black,move,cut] of [
    ['B4 C4 F4','E4','D4'],
    ['B3 C3','D3','E3'],
    ['A2 C2','E2','D2'],
  ]) {
    const s = {...position(black,'A7 B7 C7'),level:'expert',stage:3,clears:10,dry:6};
    const result = G.play(s,index(move));
    assert.equal(result.white.i,index(cut));
    assert.equal(result.state.threat,null);
    assert.deepEqual(result.white,G.play({...s,rulesVersion:18},index(move)).white);
  }
});

test('styles rotate by stage in both journeys, including endless stages, never in legacy or trial games', () => {
  const s=G.adventure(777);
  const cycle=['attack','guard','steady'];
  for(let stage=0;stage<12;stage++) {
    assert.equal(G.rival({...s,stage}),cycle[stage%3]);
    assert.equal(G.rival({...s,stage,daily:'2026-12-17'}),cycle[stage%3]);
  }
  for(const old of [undefined,2,16,17]) assert.equal(G.rival({...s,rulesVersion:old}),null);
  for(const skip of [G.create(),G.demo(),{...s,demo:true},{...s,intro:true}]) assert.equal(G.rival(skip),null);
});

test('same position and RNG, only the policy changes: force a four, cut across, or eliminate a counter', () => {
  const s=crossroads();
  // Hold standard strength fixed in all three probes.
  const move=stage=>G.play({...s,stage},index('E2')).state;
  const a=move(3), g=move(1), t=move(2);
  assert.deepEqual([a.replyAt,a.threat],[index('C6'),index('F6')]);
  assert.deepEqual([g.replyAt,g.threat,g.defense],[index('E5'),index('G3'),'guard']);
  assert.deepEqual([t.replyAt,t.threat,t.defense],[index('E1'),null,'guard']);
});

test('steady white declines a clear that reopens a dangerous anchor line', () => {
  const s=position('D3','E3 D6 E6 F6',['greed','root']);
  s.board[index('D5')]='anchor';
  const before=G.play({...s,rulesVersion:17,stage:2}, index('D2')).state;
  assert.equal(before.threat,index('B6'));
  const steady=G.play({...s,stage:2}, index('D2')).state;
  assert.equal(steady.threat,null);
  assert.equal(steady.defense,'counter');
});

test('the reply that crosses a boundary uses the departing style, including after expansion', () => {
  const s=position('A1 B1 C1 D1 E2 E3 E4 E7','F4 B6 D6 E6 C7',['edgewise','moon']);
  s.clears=5;
  const r=G.play(s,index('E1'));
  const control=G.play({...s,clears:4},index('E1'));
  assert.equal(r.state.stage,2);
  assert.equal(G.rival(r.state),'steady');
  assert.equal(r.white.i,control.white.i);
  assert.equal(r.white.i,index('E5'));
  assert.equal(r.state.replyAt,index('E5',8));
});

test('styles always take an available forced cut, respect forecasts and never inspect the hidden draw', () => {
  for (const stage of [1,2,3,4,5]) {
    const level=stage<3?'standard':'expert';
    const urgent={...position('B4 C4 F4','B2 D2 F7'),stage,level};
    assert.equal(G.play(urgent,index('E4')).white.i,index('D4'));
    const s={...position('','B1 C1 D1 E1'),stage,level,threat:index('A1')};
    assert.equal(G.play(s,index('G7')).white.i,s.threat);
    assert.equal(G.play(s,index('A1')).white.i,index('F1'));
    s.bag[1]='lock';
    assert.equal(G.play(s,index('A1'),1).state.reply,'interrupted');
    const open={...crossroads(),stage,level};
    const json=JSON.stringify(open);
    const result=G.play(open,index('E2'));
    assert.equal(JSON.stringify(open),json);
    assert.deepEqual(result,G.play(JSON.parse(json),index('E2')));
    for (const bag of [['normal','gold'], ['normal','anchor','lock','gold']]) {
      const alt=G.play({...open,bag},index('E2'));
      assert.deepEqual(alt.white,result.white);
      assert.equal(alt.state.rng,result.state.rng);
      assert.equal(alt.state.threat,result.state.threat);
    }
  }
});
