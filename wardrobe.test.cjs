'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const C=require('./campaign.js'), G=require('./engine.js'), W=require('./wardrobe.js');
const end=(extra={})=>({...G.adventure(24),score:200,turn:25,clears:1,peak:200,bestStreak:1,over:'empty',...extra});
function store(value) {
  const port=new Map([['wardrobe',value]]);
  let writes=0;
  const load=(k,f)=>structuredClone(port.get(k)??f);
  const save=(k,v)=>{writes++;port.set(k,structuredClone(v));return true};
  return {port,load,save,writes:()=>writes,open:()=>W.create(load,save)};
}
test('only scored adventure and daily finishes grant cosmetics',()=>{
  const db=store(), kit=db.open();
  for(const extra of [{adventure:false},{demo:true},{intro:true},{drill:'epic'},{lockTrial:true},
    {turn:0},{clears:0},{score:0},{score:'7500'},{over:'won'},{over:null},{daily:'2026-02-31'}])
    assert.deepEqual(kit.record(end(extra)),[]);
  assert.equal(db.writes(),0);
  const first=Object.freeze(end());
  assert.deepEqual(kit.record(first),['青篁']);
  assert.deepEqual(kit.record(first),[]);
  assert.deepEqual(db.open().record(first),[]);
  assert.equal(db.writes(),1);
  assert.equal(kit.title(),'');
  assert.deepEqual(kit.record(end({...C.daily('2026-12-18'),over:'stuck'})),['初雪']);
  assert.deepEqual([...db.port.keys()],['wardrobe']);
});

test('a previous daily career record can restore the first two sets without its original date',()=>{
  const kit=store().open();
  assert.deepEqual(kit.record({adventure:true,daily:true,score:300,turn:28,clears:2,peak:200,bestStreak:1,over:'empty'}),['青篁','初雪']);
});

test('single-game unlocks have precise independent thresholds and survive reloads',()=>{
  const db=store(), a=db.open(), b=db.open();
  assert.deepEqual(a.record(end({score:7499,clears:9,peak:1499,bestStreak:2})),['青篁']);
  assert.deepEqual(b.record(end({score:7500})),['星河']);
  assert.deepEqual(a.record(end({score:1500,peak:1500})),['青金']);
  assert.deepEqual(b.record(end({bestStreak:3,clears:3})),['朱漆']);
  assert.deepEqual(a.record(end({clears:10})),['秋枫']);
  assert.deepEqual(b.record(end({...C.daily('2026-12-18'),score:8000,clears:13,peak:3000,bestStreak:4})),['初雪']);
  assert.match(db.open().panel().html,/已收藏 6 \/ 6 套/);
  assert.equal(db.writes(),6);
});

test('choosing one part preserves other parts and resetting never deletes earned items',()=>{
  const db=store(), kit=db.open();
  const first=kit.panel().actions;
  first.wearstars();
  assert.equal(db.writes(),0);
  kit.record(end({score:8000,clears:10,peak:2000}));
  const actions=kit.panel().actions;
  actions.wearlapis();
  actions.kitstones(); actions.wearmaple();
  actions.kittitle(); actions.wearstars();
  assert.equal(kit.title(),'摘星人');
  assert.equal(db.open().title(),'摘星人');
  assert.match(db.open().panel().html,/青金棋盘.*秋枫棋子 · 摘星人/);
  assert.deepEqual(Object.keys(db.port.get('wardrobe')).sort(),['board','owned','stones','title']);
  actions.wear();
  assert.equal(kit.title(),'');
  assert.match(kit.panel().html,/青金棋盘.*秋枫棋子 · 无称号/);
  actions.kitReset();
  assert.match(db.open().panel().html,/原木棋盘.*墨玉棋子 · 无称号/);
  assert.match(db.open().panel().html,/已收藏 4 \/ 6 套/);
});

test('corrupt storage and blocked writes cannot inject display text or break the panel',()=>{
  const injected='<img src=x onerror=alert(1)>';
  const db=store({owned:[injected,'__proto__','bamboo'],board:injected,title:'stars',stones:'__proto__'});
  const kit=db.open();
  assert.equal(kit.title(),'');
  assert.doesNotMatch(kit.panel().html,/__proto__|<img|onerror/);
  assert.match(kit.panel().html,/已收藏 1 \/ 6 套/);
  for(const save of [()=>false,()=>{throw Error('blocked')}]) {
    const limited=W.create(()=>{throw Error('blocked')},save);
    assert.deepEqual(limited.record(end()),['青篁']);
    assert.deepEqual(limited.record(end()),[]);
    const {actions}=limited.panel();
    actions.kittitle();actions.wearbamboo();
    assert.equal(limited.title(),'竹间客');
    assert.match(limited.panel().html,/存储不可用/);
  }
});

function cabinet(db) {
  const main={dataset:{mode:'play'}}, dialog={dataset:{}}, preview={}, note={}, grid={contains:()=>false};
  const tabs=['kitboard','kitstones','kittitle'].map(act=>({dataset:{act},setAttribute(k,v){this[k]=v}}));
  const box={querySelector:selector=>({'.kit-preview':preview,'.kit-note':note,'.kit-grid':grid})[selector],
    querySelectorAll:()=>tabs};
  const document={querySelector:id=>id==='main'?main:null,getElementById:id=>id==='wardrobe'?box:id==='dialog'?dialog:null};
  const browser=vm.runInNewContext(fs.readFileSync(require.resolve('./wardrobe.js'),'utf8')+';Wardrobe',{document,Campaign:C});
  const kit=browser.create(db.load,db.save);
  return {main,dialog,grid,tabs,preview,kit};
}

test('browser panel applies immediately, previews mixed choices and leaves other main attributes intact',()=>{
  const {main,dialog,grid,tabs,preview,kit}=cabinet(store());
  kit.record(end({score:8500,clears:10,bestStreak:4}));
  const {actions}=kit.panel();
  actions.wearbamboo();actions.kitstones();actions.wearlacquer();
  assert.deepEqual(main.dataset,{mode:'play',inlay:'bamboo',jade:'lacquer'});
  assert.deepEqual(dialog.dataset,{inlay:'bamboo',jade:'lacquer'});
  actions.kittitle();actions.wearstars();
  assert.equal(tabs[2]['aria-pressed'],true);
  assert.match(preview.innerHTML,/摘星人.*青篁棋盘 · 朱漆棋子/);
  assert.match(grid.innerHTML,/踏雪人，未解锁，/);
  actions.kitReset();
  assert.deepEqual(main.dataset,{mode:'play'});
  assert.deepEqual(dialog.dataset,{});
  assert.match(preview.innerHTML,/无称号.*原木棋盘 · 墨玉棋子/);
});

test('locked previews stay local to one tab, without writes, title changes or board repaint',()=>{
  const saved={owned:['lapis','maple'],board:'lapis',stones:'maple',title:'maple'};
  const db=store(saved), {main,dialog,grid,preview,kit}=cabinet(db);
  const {actions}=kit.panel();
  actions.wearstars();
  assert.match(preview.innerHTML,/data-inlay="stars" data-jade="maple".*仅预览.*星河棋盘.*秋枫棋子 · 登峰客/);
  assert.match(grid.innerHTML,/wearstars" aria-pressed="false" class="kit-locked kit-trial".*结束预览/);
  actions.wearstars();
  assert.match(preview.innerHTML,/使用中.*青金棋盘.*秋枫棋子 · 登峰客/);
  actions.wearlacquer();actions.kitstones();
  assert.match(preview.innerHTML,/使用中.*秋枫棋子.*青金棋盘 · 登峰客/);
  actions.wearsnow();
  assert.match(preview.innerHTML,/data-inlay="lapis" data-jade="snow".*仅预览.*初雪棋子/);
  actions.kittitle();actions.wearsnow();
  assert.match(preview.innerHTML,/仅预览.*踏雪人.*青金棋盘 · 秋枫棋子/);
  assert.equal(kit.title(),'登峰客');
  assert.deepEqual(main.dataset,{mode:'play',inlay:'lapis',jade:'maple'});
  assert.deepEqual(dialog.dataset,{inlay:'lapis',jade:'maple'});
  assert.equal(db.writes(),0);
  assert.deepEqual(db.port.get('wardrobe'),saved);
  assert.doesNotMatch(kit.panel().html,/仅预览/);
  actions.wearlapis();
  assert.equal(kit.title(),'破云者');
  assert.equal(db.writes(),1);
  assert.doesNotMatch(preview.innerHTML,/仅预览/);
});

test('cabinet art has independent rows for every unlocked mix and a live fallback',()=>{
  const css=fs.readFileSync(require.resolve('./wardrobe.css'),'utf8');
  const owned=['bamboo','snow','lacquer','lapis','maple','stars'];
  const set=['',...owned];
  for(const [i,id] of owned.entries()) {
    const row=Number(((i+1)*100/6).toFixed(4))+'%';
    assert.ok(css.includes('.kit-scene[data-inlay="'+id+'"]{--board-row:'+row+'}'));
    assert.ok(css.includes('.kit-scene[data-jade="'+id+'"]{--stone-row:'+row+'}'));
  }
  assert.ok(css.includes('wardrobe-art.webp'));
  assert.ok(fs.statSync(require.resolve('./wardrobe-art.webp')).size<128*1024);
  for(const board of set) for(const stones of set) {
    const {html}=store({owned,board,stones}).open().panel();
    assert.ok(html.includes('class="kit-preview" role="status"><span class="kit-scene" data-inlay="'+board+'" data-jade="'+stones+'"'));
    assert.ok(html.includes('class="kit-swatch" aria-hidden="true" data-inlay="'+board+'" data-jade="'+stones+'"'));
  }
});

test('themes keep move markers and special effects intact and introduce no motion',()=>{
  const css=fs.readFileSync(require.resolve('./wardrobe.css'),'utf8');
  assert.doesNotMatch(css,/animation|transition|!important|\.ban\b|\.forecast\b|\.stone\.(gold|lock|temp|anchor|soul)|#rays|#grain|#effects/);
  assert.match(css,/max-width:360px/);
  assert.match(css,/repeat\(2,minmax\(0,1fr\)\)/);
  const {actions}=store().open().panel();
  for(const act of Object.keys(actions).filter(key=>key.startsWith('wear') && key!=='wear')) {
    const id=act.slice(4);
    assert.ok(css.includes('[data-jade="'+id+'"]'));
    assert.ok(css.includes('[data-inlay="'+id+'"]'));
  }
});
