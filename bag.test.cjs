'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('./engine.js');
const S = require('./spirit.js');
const F = require('./festival.js');

const specials = bag => bag.filter(t => t !== 'normal');
test('new journeys spread the same shuffled specials without disturbing the board, offers or starter', () => {
  const openingTypes = new Set(), firstSlots = new Set();
  for (const starter of ['plain','gold','lock','anchor']) {
    for (let seed = 0; seed < 256; seed++) {
      const old = G.adventure(seed, starter, 24), next = G.adventure(seed, starter);
      assert.equal(next.bag.length, old.bag.length);
      assert.deepEqual(specials(next.bag), specials(old.bag));
      assert.deepEqual(next.bans, old.bans);
      assert.deepEqual(next.terrain, old.terrain);
      assert.equal(next.rng, old.rng);
      assert.deepEqual(next.bag, G.adventure(seed, starter).bag);
      const slots = next.bag.flatMap((t,i) => t === 'normal' ? [] : [i]);
      assert.equal(specials(next.bag.slice(0,3)).length, 1);
      assert(slots.every((i,j) => !j || i - slots[j-1] >= 2));
      assert(slots.at(-1) >= 21);
      assert.equal(next.spirit.slot, next.bag.indexOf('normal'));
      assert(next.spirit.slot < 3);
      if (starter === 'plain') {
        assert.deepEqual(old.bag, G.create(seed).bag);
        assert.deepEqual(old.bag, G.adventure(seed, starter, 23).bag);
        assert(specials(next.bag.slice(0,12)).length <= 3);
        openingTypes.add(next.bag[slots[0]]);
        firstSlots.add(slots[0]);
      } else assert.equal(next.bag[0], starter);
    }
  }
  assert.deepEqual(openingTypes, new Set(['gold','lock','anchor']));
  assert.deepEqual(firstSlots, new Set([0,1,2]));
});

function dryHand(patch = {}) {
  const s = {...G.adventure(71),turn:23,ordinaryHands:4,...patch};
  s.bag.fill('normal');
  s.terrain.fill(null);
  s.bans.fill('white');
  s.spirit = S.start(s);
  return s;
}

test('early refunds interleave beyond the next four draws without changing stock, score or forge', () => {
  const s = dryHand({turn:5,ordinaryHands:0});
  s.board.fill('normal',0,4);
  s.bag[4]='anchor';
  s.bag[8]='gold';
  s.bag[16]='lock';
  const move = patch => G.play({...s,...patch},4);
  const old = move({rulesVersion:24}), current = move({});
  assert.deepEqual(current.black, old.black);
  assert.equal(current.black.returned,3);
  assert.equal(current.state.bag.length,old.state.bag.length);
  assert.deepEqual(current.state.bag.slice(0,7),old.state.bag.slice(0,7));
  assert.equal(current.state.bag.indexOf('gold'),8);
  assert.equal(current.state.bag.indexOf('lock'),18);
  assert.deepEqual(move({turn:22}).state.bag,old.state.bag);
  const forged = move({skills:['forge']}).state;
  assert.deepEqual(forged.bag.slice(3,5),['gold','anchor']);
  assert.equal(forged.bag.length,old.state.bag.length);
});

test('a long stretch of full plain hands converts only the arriving stone and survives undo and reload', () => {
  const s = dryHand(), old = structuredClone(s);
  const play = () => G.play(s, 24, 1);
  const {state:next} = play();
  assert.deepEqual(next.bag.slice(0,3), ['normal','normal','lock']);
  assert.equal(next.bag.length, s.bag.length - 1);
  assert.equal(next.ordinaryHands, 0);
  assert.equal(next.spirit.slot, 0);
  assert.equal(next.score, 0);
  assert.equal(next.event.infused, undefined);
  assert.deepEqual(s, old);
  assert.deepEqual(play(), G.play(JSON.parse(JSON.stringify(old)), 24, 1));
  const held = G.play(next, 25, 0).state;
  assert.equal(held.ordinaryHands, 0);
  const spent = G.play(next, 25, 2).state;
  assert.equal(spent.ordinaryHands, 1);
  assert.equal(G.fuse(s,'gold').ordinaryHands, 0);
});

test('no extra special on earlier turns, short hands, legacy boards, retained specials or imminent draws', () => {
  for (const patch of [{turn:18},{ordinaryHands:3},{rulesVersion:24},{demo:true},{intro:true}]) {
    const s = dryHand(patch);
    assert.deepEqual(G.play(s, 24).state.bag, s.bag.slice(1));
  }
  for (const i of [1,2,3,4,5]) {
    const s = dryHand();
    s.bag[i] = 'anchor';
    assert.deepEqual(G.play(s, 24).state.bag, s.bag.slice(1));
  }
  const short = dryHand();
  short.bag.length = 3;
  assert.deepEqual(G.play(short,24).state.bag,['normal','normal']);
  const regular = dryHand({clears:5,stage:1});
  regular.board.fill('normal',0,4);
  const next = G.play(regular,4).state;
  assert.equal(next.event.infused,'gold');
  assert.deepEqual(specials(next.bag),['gold']);
});

test('the daily variation keeps its own opening after the versioned deal', () => {
  for (const version of [24,25]) {
    const open = day => F.open(G.adventure(20261200+day,'plain',version),'2026-12-'+day);
    const heart = open(20), gold = open(22), frontier = open(24);
    assert.equal(heart.board[24], 'anchor');
    assert.equal(heart.bag.filter(t => t === 'anchor').length, 1);
    assert.equal(gold.bag[0], 'gold');
    assert.equal(gold.bag.filter(t => t === 'gold').length, 4);
    assert(frontier.bag.includes('temp'));
    for (const s of [heart,gold,frontier]) {
      assert.equal(s.rulesVersion,version);
      assert.equal(s.spirit.slot,s.bag.indexOf('normal'));
    }
  }
});
