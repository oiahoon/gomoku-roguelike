'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),Game=require('./engine');
const source=fs.readFileSync(require.resolve('./game.js'),'utf8');
const preview=source.slice(source.indexOf('  function previewText('),source.indexOf('  function showPreview('));

function lines(s,i,slot=0,arm=false) {
  const move=Game.play(s,i,slot);
  const coord=j=>String.fromCharCode(65+j%s.w)+(1+Math.floor(j/s.w));
  const fmt=n=>n.toLocaleString('en-US');
  return vm.runInNewContext(preview+'\npreviewText(move,"普通棋","",arm)',{s,Game,slot,arm,move,fmt,coord});
}
function position() {
  const s=Game.adventure(42);
  s.bans.fill(null);
  s.terrain.fill(null);
  s.board.fill('normal',0,4);
  return Object.assign(s,{bag:['normal'],stage:3,clears:10});
}

test('preview differentiates empty bag, revival and stage supply on the last stone',()=>{
  const s=position();
  assert.match(lines(s,12).join(),/余 0.*本局结束/);
  s.skills=['revive'];
  assert.match(lines(s,12).join(),/余 4.*可续局.*绝处逢生/);
  s.clears=14;
  assert.match(lines(s,4).join(),/余 7.*可续局.*过境补 4/);
});

test('a full board can end the game even with stones remaining',()=>{
  const s=Game.adventure(42);
  s.bans.fill('black');
  s.bans[17]=null;
  assert.match(lines(s,17).join(),/余 23.*无处落子.*结束/);
});

test('spending Greed may end a run when declining it would save the player',()=>{
  const s=position();
  s.skills=['greed'];
  s.board.fill('anchor',0,2);
  const before=structuredClone(s);
  const [active,held]=lines(s,4);
  assert.match(active,/发动.*300.*余 0.*结束/);
  assert.match(held,/保留.*100.*余 1.*可续局/);
  assert.deepEqual(s,before);
  const [current,alternative]=lines({...s,holdGreed:true},4,0,true);
  assert.match(current,/保留.*余 1.*可续局/);
  assert.match(alternative,/发动.*余 0.*结束.*再点落子/);
  assert.doesNotMatch(alternative,/可续局/);
});

test('both Greed totals include white tax and stage refill, using the selected slot',()=>{
  const s=position();
  s.skills=['greed'];
  s.board.fill('white',7,11);
  Object.assign(s,{clears:14,threat:11,bag:['normal','gold']});
  const [active,held]=lines(s,4,1);
  assert.match(active,/E1.*发动.*600.*余 6/);
  assert.match(held,/保留.*200.*余 7.*过境补给/);
  assert.doesNotMatch(lines({...s,rulesVersion:23},4,1).join(),/发动|保留/);
});
