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
  assert.match(lines(s,4).join(),/余 8.*可续局.*过境补 4.*永恒/);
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
  assert.match(active,/E1.*发动.*600.*余 7/);
  assert.match(held,/保留.*200.*余 8.*过境补给/);
  assert.doesNotMatch(lines({...s,rulesVersion:23},4,1).join(),/发动|保留/);
});

test('a protected five previews its full third clear, distinguishes setup, and welcomes a crossing',()=>{
  const s=position();
  s.bag=Array(6).fill('normal');
  s.board.fill('anchor',0,3);
  s.bans.fill('white',3,5);
  s.lineRun=[{cells:[0,1,2,3,4],count:2,closed:false}];
  assert.match(lines(s,4,0,true).join(),/\+100.*再点落子.*本手照常得分/);
  const next=Game.play(s,4).state;
  assert.match(lines(next,3).join(),/可在此布局/);
  next.board[3]='normal';
  assert.equal(Game.exhausted(next,4),true);
  for(const j of [11,18,25,32]) next.board[j]='normal';
  assert.match(lines(next,4,0,true).join(),/再点落子.*一手多线.*原路将恢复/);
});

test('a resting finish explains how to reopen on both preview and tap without arming or spending',async()=>{
  const s=position(), prompts=[];
  s.bans[4]='white';
  s.lineRun=[{cells:[0,1,2,3,4],count:3,closed:true}];
  const before=structuredClone(s);
  const context={s,Game,slot:0,busy:false,mode:'',dlg:{open:false},hover:null,pendingAt:null,
    coord:()=> 'E1',clearHover(){},trialDone:()=>false,Sfx:{unlock(){}},phase:(...args)=>prompts.push(args)};
  const handlers=source.slice(source.indexOf('  function restingHint('),source.indexOf('  function burst('))+
    source.slice(source.indexOf('  async function play(i,'),source.indexOf('  function modal('));
  await vm.runInNewContext(handlers+'\nshowPreview(4,true);play(4)',context);
  assert.equal(prompts.length,2);
  for(const [title,detail] of prompts) {
    assert.match(title,/E1.*势尽/);
    assert.match(detail,/换线连五.*一手多线/);
  }
  assert.equal(context.pendingAt,null);
  assert.deepEqual(s,before);
});

test('milestone preview separates the guaranteed gift, actual top-up and extra anchor',()=>{
  const s={...position(),school:{id:'gold',hits:3},skills:['forge','storm','greed'],clears:14};
  const [spend,save]=lines(s,4,0,true);
  assert.match(spend,/发动.*补给 \+10.*余 13/);
  assert.match(save,/保留.*补给 \+9.*余 13.*再点落子/);
  const open={...position(),stage:7,clears:30};
  const t=Game.play(open,4);
  assert.equal(t.state.bag.length,12);
  assert.match(lines(open,4).join(),new RegExp('余 12.*补给 \\+'+t.black.gift));
  open.board.fill('anchor',0,2);
  open.bag=Array(4).fill('normal');
  assert.match(lines(open,4).join(),/留在盘上/);
  open.clears=27;
  assert.match(lines(open,4).join(),/补给 \+1 · 换线/);
});
