'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const G = require('./engine.js');
const M = require('./moments.js');
const FX = require('./skill-fx.js');
const Updates = require('./updates.js');

function position(clears=7, branch='edge') {
  const s = G.adventure(11);
  s.bans.fill('white');
  s.board.fill('normal',0,4);
  s.bag.fill('normal');
  s.terrain.fill(null);
  s.upgrades = ['gold',branch];
  s.clears=s.lines=clears;
  while (G.target(s)<=clears) s.stage++;
  return s;
}

test('first adventure draft includes one near-term resource and one accessible score choice',()=>{
  for(let seed=1;seed<=500;seed++){
    const s={...G.adventure(seed),reward:true,clears:1};
    const before=structuredClone(s);
    const ids=G.offers(s);
    assert.equal(new Set(ids).size,3);
    assert.equal(ids.filter(x=>['heal','spring'].includes(x)).length,1);
    assert.ok(ids.some(x=>['edgewise','forge','root'].includes(x)));
    assert.ok(!ids.some(x=>['moon','storm','land','revive'].includes(x)));
    assert.deepEqual(G.offers(s),ids);
    assert.deepEqual(s,before);
  }
  assert.deepEqual(G.offers({...G.adventure(32),reward:true,clears:1}),['spring','edgewise','root']);
});

test('fourth-clear decision changes later replenishment without adding a single stone',()=>{
  for(const [branch,kind] of [['edge','lock'],['temp','temp'],['gold','gold']]){
    for(const n of [5,6,7,8,9,10,12,14,16,18,22,28,34]) {
      const s=position(n-1,branch), before=structuredClone(s);
      const move=G.play(s,4);
      const expected=n<6 || n%2 ? undefined : n%4===2 ? 'gold' : kind;
      const {state:t,black}=move;
      assert.equal(t.event.infused,expected);
      assert.equal(t.bag.length,s.bag.length-1+black.returned+t.event.stage);
      assert.deepEqual(t.bag.slice(0,3),['normal','normal','normal']);
      assert.equal(t.bag[3],expected||'normal');
      assert.deepEqual(s,before);
      assert.deepEqual(move,G.play(before,4));
      if (!t.reward) assert.equal(G.play(t,0).state.event.infused,undefined);
    }
  }
});

test('pay white first, skip an empty conversion and preserve every remaining special',()=>{
  const s=position(7,'temp');
  s.bag=['normal','gold'];
  s.skills=['greed'];
  s.board[0]='anchor';
  s.board.fill('white',7,11);
  s.bans[11]=null;
  s.threat=11;
  const {state,white,black}=G.play(s,4);
  assert.equal(black.returned,1);
  assert.equal(white.cost,1);
  assert.deepEqual(state.bag,['gold']);
  assert.equal(state.event.infused,undefined);
  s.skills.push('wind');
  const protectedTurn=G.play(s,4).state;
  assert.equal(protectedTurn.event.infused,'temp');
  assert.deepEqual(protectedTurn.bag,['gold','temp']);
});

test('heal pays on the first ordinary five unless a previous clear already benefited',()=>{
  const s=position();
  s.skills=['heal'];
  const {black:b,state}=G.play(s,4);
  assert.equal(b.returned,4);
  assert.equal(b.healBonus,1);
  assert.equal(FX.value('heal',b),'+1颗');
  assert.equal(state.triggers.heal,1);
  const again=G.preview({...s,triggers:state.triggers},4);
  assert.equal(again.returned,3);
  assert.deepEqual(again.effects,[]);
  s.board[0]='anchor';
  assert.equal(G.preview(s,4).returned,3);
  assert.equal(G.preview({...s,triggers:{heal:1}},4).returned,3);
});

test('cross pays one on a single streak or three for a crossing, never both',()=>{
  const s=position();
  s.skills=['cross'];
  assert.equal(G.preview(s,4).crossBonus,0);
  s.streak=1;
  const chain=G.preview(s,4);
  assert.equal(chain.returned,4);
  assert.equal(chain.crossBonus,1);
  assert.equal(FX.value('cross',chain),'+1颗');
  assert.equal(G.preview(s,6).crossBonus,0);
  for(const j of [11,18,25,32]) s.board[j]='normal';
  const two=G.preview(s,4);
  assert.equal(two.crossBonus,3);
  assert.equal(two.returned,8);
  assert.equal(FX.value('cross',two),'+3颗');
});

test('legacy save keeps the old first draft, heal, cross, stock and AI after a reload',()=>{
  const s=position();
  delete s.rulesVersion;
  s.skills=['heal','cross'];s.streak=1;
  const original=JSON.parse(JSON.stringify(s));
  const {state,black}=G.play(original,4);
  assert.deepEqual(black.effects,[]);
  assert.equal(black.returned,3);
  assert.equal(state.event.infused,undefined);
  assert.ok(state.bag.every(t=>t==='normal'));
  assert.equal(state.aiVersion,G.aiVersion);
  assert.deepEqual(G.offers({...original,seed:32,skills:[],reward:true,clears:1}),['storm','moon','revive']);
});

test('the tide drill uses seed 11 with one real draw, both paths end after two placements',()=>{
  for(const [i,at,score] of [[27,40,800],[40,5,200]]){
    const s=M.trial('tide');
    assert.equal(s.turn,M.drills.tide.start);
    assert.equal(s.threat,40);
    assert.deepEqual(s.bag.slice(0,3),['normal','normal','normal']);
    const setup=G.play(s,i).state;
    assert.equal(setup.replyAt,at);
    assert.equal(setup.bag[2],'gold');
    const end=G.play(setup,26,2).state;
    assert.equal(end.score,score);
    assert.equal(end.turn,7);
    assert.equal(end.reward,false);
    assert.equal(end.demo,true);
  }
});

test('release notes are reachable, scripts load in order, cache keys match the displayed release',()=>{
  const doc=fs.readFileSync(require.resolve('./index.html'),'utf8');
  assert.match(doc,/<a href="\?updates=1" id="version" aria-haspopup="dialog"/);
  assert.ok(Updates.html().includes('v'+Updates.version));
  assert.match(Updates.html(),/往期更新/);
  const resources=Array.from(doc.matchAll(/(?:href|src)="([^"]+\.(?:js|css))([^"]*)"/g));
  assert.ok(resources.length>=20);
  for(const [,file,query] of resources) {
    assert.equal(query,'?v='+Updates.version);
    assert.ok(fs.existsSync(require.resolve('./'+file)));
  }
  const scripts=resources.map(x=>x[1]).filter(x=>x.endsWith('.js'));
  assert.deepEqual(scripts.slice(-4),['insight.js','recap.js','updates.js','game.js']);
});
