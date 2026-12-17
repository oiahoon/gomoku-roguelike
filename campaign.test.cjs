'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('./campaign.js');
const read = input => C.fromQuery(new URLSearchParams(input));

test('invitations use the custom domain at its root and the Pages project subpath elsewhere', () => {
  const state={seed:2,level:'expert',score:400};
  for(const [origin,expected] of [
    ['https://gomoku.miaowu.org','https://gomoku.miaowu.org/'],
    ['https://oiahoon.github.io','https://oiahoon.github.io/gomoku-roguelike/'],
    ['https://gomoku.miaowu.org.invalid','https://oiahoon.github.io/gomoku-roguelike/'],
    ['http://localhost:8000','https://oiahoon.github.io/gomoku-roguelike/']
  ]) {
    const url='https://'+C.shareSite(origin)+C.invitation(state);
    assert.equal(url,expected+'?seed=2&level=expert&goal=400');
    assert.deepEqual(C.fromQuery(new URL(url).searchParams),{seed:2,level:'expert',goal:400});
  }
});

test('the same daily board starts at midnight UTC+8 in all device time zones', () => {
  assert.equal(C.day(Date.parse('2024-02-29T15:59:59.999Z')), '2024-02-29');
  assert.equal(C.day(Date.parse('2024-02-29T16:00:00Z')), '2024-03-01');
  const s = C.daily('2024-02-29');
  assert.equal(s.seed,20240229);
  assert.equal(s.starter,'plain');
  assert.deepEqual(read(C.query(s)), s);
  assert.deepEqual(read('?daily=today&starter=anchor'), C.daily());
  assert.deepEqual(read('?daily=2024-02-29&starter=gold&seed=5'),s);
  assert.equal(read('?daily=2025-02-29'), null);
  assert.equal(read('?daily=2099-11-03'), null);
});
test('challenge links preserve classic difficulty and adventure presets without leaking saved state', () => {
  for (const s of [{seed:2,level:'expert'}, {seed:0,adventure:true,starter:'anchor'}]) {
    assert.deepEqual(read(C.query({...s,board:[0],score:4200})), s);
  }
  assert.equal(read('?seed=4294967296'),null);
  assert.equal(read('?seed=%3Cscript%3E'),null);
  assert.equal(read('?mode=adventure&seed=17&starter=constructor').starter,'plain');
  assert.equal(read('?level=expert'),null);
});
test('the same personal best never grants another unlock and records remain separated', () => {
  assert.deepEqual(C.unlocked(0, 1), ['流光']);
  assert.deepEqual(C.unlocked(3, 3), []);
  assert.deepEqual(C.unlocked(1, 6), ['守势','长青']);
  assert.equal(C.recordId({adventure:true,level:'expert'}), 'adventure');
  assert.notEqual(C.recordId(C.daily('2024-07-09')), C.recordId(C.daily('2024-07-10')));
  assert.equal(C.stage(5), '无尽 1');
  assert.equal(C.stage(9), '无尽 5');
});

test('invitations reproduce the chosen opening and only carry a bounded target', () => {
  for (const opening of [C.daily('2026-01-02'),{seed:24,starter:'lock',adventure:true},{seed:2,level:'expert'}]) {
    const link=C.invitation({...opening,score:2450,board:['private'],nickname:'hidden'});
    assert.deepEqual(read(link),{...opening,goal:2450});
    assert.ok(!link.includes('private') && !link.includes('hidden'));
    for (const bad of ['0','-2','1.2','NaN','<img>','999999999','1e5'])
      assert.deepEqual(read(C.query(opening)+'&goal='+bad),opening);
  }
});
