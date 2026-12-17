'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Rank = require('./rank.js');

test('display tags are separate from the 12-character nickname, including leading zeros', () => {
  for (const base of ['Joey','棋友_7','棋'.repeat(12),'小-明','１２３']) {
    assert.equal(Rank.validName(base),true);
    assert.deepEqual(Rank.splitName(base),{base,tag:''});
    for (const tag of ['#0000','#0482','#9999','#10000']) {
      assert.equal(Rank.validName(base+tag),false);
      assert.deepEqual(Rank.splitName(base+tag),{base,tag});
      assert.throws(()=>Rank.submit([],base+tag),/^Error: name$/);
    }
  }
});

test('only names with a valid base and a single numeric server suffix can enter the leaderboard', () => {
  for (const bad of [null,{},['a'],'','#1234','a#1','a#12ab','a#１２３４','a#1234#0123','a#0000\n',
    'a#"+"','<em>#1234','Joey #4827','x'.repeat(13)+'#4827','a#'+'0'.repeat(11)]) {
    assert.equal(Rank.splitName(bad),null);
    assert.equal(Rank.validName(bad),false);
  }
});
