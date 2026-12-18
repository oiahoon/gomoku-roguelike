'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), vm=require('node:vm');
const C=require('./campaign.js');
const Card=require('./invite-card.js');
const day=C.day();
const run={adventure:true,starter:'plain',seed:7,score:2550,turn:43,over:'empty',clears:4,bestStreak:3};
const result={board:'day:'+day,count:51,mine:{score:2550,turn:43,rank:1,name:'private',player:'token'}};
const daily={...run,...C.daily(day),over:'stuck'};
const challenge={...result,board:day};

test('rank copy includes exact board, rank and entrants but no name or player key',()=>{
  const label=Card.rankText(run,result);
  assert.equal(label,day+' · 今日榜 第 1 名 · 共 51 人上榜 · 今日棋圣');
  assert.equal(Card.rankText(run,{...result,board:'journey'}),'历史总榜 第 1 名 · 共 51 人上榜');
  assert.equal(Card.rankText(daily,challenge),day+' · 每日同盘 第 1 名 · 共 51 人上榜');
  const below={...result,mine:{...result.mine,rank:35},leaders:[]};
  assert.equal(Card.rankText(run,below),day+' · 今日榜 第 35 名 · 共 51 人上榜');
});

test('invalid, expired or mismatched snapshots never present an unearned ranking',()=>{
  for (const data of [null,{}, {...result,mine:null}, {...result,count:0}, {...result,count:1.5},
    {...result,count:'51'}, {...result,board:'day:2001-01-01'}, {...result,board:'day:'+day+'<b>'},
    {...result,board:'today'}, {...result,board:'__proto__'}, challenge]) {
    assert.equal(Card.rankText(run,data),'');
  }
  for (const delta of [{score:2551},{turn:42},{seed:10},{starter:'gold'},{rank:0},{rank:52},{rank:'1'},{clears:2},{streak:1}])
    assert.equal(Card.rankText(run,{...result,mine:{...result.mine,...delta}}),'');
  for (const delta of [{demo:true},{intro:true},{adventure:false},{over:null},{over:'other'}])
    assert.equal(Card.rankText({...run,...delta},result),'');
  assert.equal(Card.rankText(run,{...result,leaders:[{...result.mine,seed:8}]}),'');
  assert.equal(Card.rankText({...daily,seed:1},challenge),'');
  assert.equal(Card.rankText({...daily,starter:'gold'},challenge),'');
  assert.equal(Card.rankText(daily,result),'');
  assert.equal(Card.rankText(daily,{...result,board:'journey'}),'');
});

// Capture only the printed labels from the real renderer, without a canvas dependency.
function render(input) {
  const labels=[];
  const gradient={addColorStop(){}};
  const context=new Proxy({
    fillText:(label,x,y,max)=>labels.push({label,x,y,max}),
    measureText:t=>({width:t.length*36}),
    createLinearGradient:()=>gradient, createRadialGradient:()=>gradient
  },{get:(target,k)=>target[k]??(()=>{})});
  const document={createElement:()=>({getContext:()=>context})};
  const card=vm.runInNewContext(fs.readFileSync(require.resolve('./invite-card.js'),'utf8')+';InviteCard',
    {document,Campaign:C});
  const canvas=card.draw(input);
  assert.deepEqual([canvas.width,canvas.height],[1080,1440]);
  return labels;
}
test('PNG rank band preserves the best move, URL, skills and original unranked fallback',()=>{
  const moment={w:7,h:7,i:4,lines:[[0,1,2,3,4]],turn:13,points:500,title:'回锋',
    board:[...Array(5).fill('normal'),...Array(44).fill(null)]};
  const input={...run,moment,site:'gomoku.miaowu.org/',mode:'山海行',skills:['飞星','临渊']};
  const normal=render(input);
  assert(normal.some(l=>l.label.includes('你能得几分')));
  assert.deepEqual(render({...input,ranking:challenge}),normal);
  const ranked=render({...input,ranking:result});
  assert.deepEqual(ranked.filter(l=>l.y<1200),normal.filter(l=>l.y<1200));
  assert(ranked.some(l=>l.label.includes('今日棋圣')));
  assert(ranked.some(l=>l.label.includes('51 人上榜')));
  assert(ranked.some(l=>l.label==='回锋'));
  assert(!ranked.some(l=>/private|token|你能得几分/.test(l.label)));
  assert.equal(ranked.at(-1).label,input.site);
  const plain=render({...input,...daily,stage:day,moment:null,ranking:challenge});
  assert(plain.some(l=>l.label.includes('每日同盘')));
  assert(plain.some(l=>l.label.includes('飞星')));
  assert.equal(plain.filter(l=>l.label.includes(day)).length,1);
});
