'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Bloom = require('./bloom.js');
const Showcase = require('./showcase.js');
const Moments = require('./moments.js');
const Payout = require('./payout.js');
const read = file => fs.readFileSync(path.join(__dirname,file));

// These overlays use the alpha flag and canvas dimensions in a VP8X header.
// Verify the packed files as served, without requiring Blender on a test host.
function overlay(file) {
  const bytes = read(file);
  assert.equal(bytes.toString('ascii',0,4),'RIFF',file);
  assert.equal(bytes.readUInt32LE(4)+8,bytes.length,file);
  assert.equal(bytes.toString('ascii',8,16),'WEBPVP8X',file);
  assert.ok(bytes[20] & 0x10,file+' is missing transparency');
  return {width:bytes.readUIntLE(24,3)+1,height:bytes.readUIntLE(27,3)+1,size:bytes.length};
}

test('stones stay square, transparent and small, with one versioned request per base stone',()=>{
  const html = read('index.html').toString(), css = read('style.css').toString();
  const names = ['obsidian','ivory','amethyst','malachite','rime','sunstone','spirit'];
  let total = 0;
  for(const name of names) {
    const file = name+'.webp';
    const {width,height,size} = overlay(file);
    assert.equal(width,height);
    assert.ok(width>=160);
    total+=size;
    const url = css.match(new RegExp('url\\("('+name+'\\.webp[^"]*)"\\)'))?.[1];
    assert.ok(url,file);
    if(name==='obsidian' || name==='ivory') {
      assert.ok(url.includes('?v='));
      assert.ok(html.includes('rel="preload" as="image" href="'+url+'"'));
    } else assert.ok(!html.includes(file));
  }
  assert.ok(total<=50*1024,'seven stones exceeded 50 KiB');
});

test('sheet dimensions match the five charms and seven pairs of collection layers',()=>{
  const charms = overlay('school-charms.webp'), cabinet = overlay('wardrobe-art.webp');
  assert.equal(charms.width,5*charms.height);
  assert.equal(cabinet.height*3,cabinet.width*7);
  const mist = overlay('realm-mist.webp');
  assert.equal(mist.width,6*mist.height);
  assert.ok(charms.size+cabinet.size+mist.size<=220*1024);
  assert.doesNotMatch(read('index.html').toString(),/href="(?:wardrobe-art|school-charms)\.webp/);
});

test('each finale has 12 square poses with transparency and no eager preload',()=>{
  const html=read('index.html').toString();
  assert.doesNotMatch(html,/finish-(epic|duet|rescue)\.webp/);
  for(const route of ['epic','duet','rescue']) {
    const {width,height,size}=overlay('finish-'+route+'.webp');
    assert.equal(width/4,height/3);
    assert.ok(Number.isInteger(width/4) && width/4>=240);
    assert.ok(size<=128*1024);
  }
});

test('finishes decode only for known routes and share one request across replays',async()=>{
  const images=[];
  class Image {
    constructor(){images.push(this)}
    async decode(){}
  }
  const fx=vm.runInNewContext(read('radiance.js').toString()+';Radiance',{Image});
  assert.equal(fx.prepareFinish('../other'),undefined);
  assert.equal(fx.prepareFinish('constructor'),undefined);
  assert.equal(images.length,0);
  fx.prepareArt();
  fx.prepareArt();
  assert.deepEqual(images.map(i=>i.src),['auras.webp']);
  const ready=fx.prepareFinish('duet');
  assert.equal(fx.prepareFinish('duet'),ready);
  assert.equal(images.length,2);
  Object.assign(images[1],{naturalWidth:1152,naturalHeight:864});
  await images[1].onload();
  assert.equal(await ready,true);
  assert.equal(await fx.prepareFinish('duet'),true);
  const invalid=fx.prepareFinish('rescue');
  await images[2].onload();
  assert.equal(await invalid,false);
  const missing=fx.prepareFinish('epic');
  images[3].onerror();
  assert.equal(await missing,false);
});

test('the four theatre receipts keep the same totals and sound cues at impact',()=>{
  for(const [id,points] of [['plain',100],['duet',420],['rescue',500],['epic',12300]]) {
    const {before,move:{black,state}}=Showcase.scene(id);
    const plan=Payout.plan(black,before),award=Moments.explain(black,before,state);
    assert.equal(plan.total,points);
    assert.equal(Bloom.finale(plan,award),id==='plain'?undefined:id);
    for(const slow of [true,false]) {
      const t=Bloom.timeline(plan,award,{slow});
      const cue=id==='rescue'?t.cues.filter(e=>e.kind==='return').at(-1):t.cues.find(e=>e.kind==='final');
      assert.equal(t.climax,cue.at);
      assert.ok(t.duration>t.climax);
    }
    for(const mode of [{reduce:true},{quick:true}])assert.equal(Bloom.timeline(plan,award,mode).route,undefined);
  }
});

const Pageant=require('./pageant.js');
const tableaux=[
  ['dragon','tide','sea-dragon',1800,36,28],
  ['summit','guard','mountain-seal',685,24,15],
  ['stars','star','celestial-dial',420,24,16],
  ['spring','wood','spring-tree',500,24,16],
  ['phoenix','gold','fire-phoenix',12300,36,14]
];
function receipt(id) {
  const {before,move:{black,state}}=Showcase.scene(id);
  const plan=Payout.plan(black,before),award=Moments.explain(black,before,state);
  return {before,black,plan,award};
}
test('contacts follow the paid order, including crossings, and return only the actual buds',()=>{
  for(const [id] of tableaux){
    const {before,black,plan,award}=receipt(id);
    const show=Pageant.select(plan,award,before,black);
    const xy=i=>[i%before.w,Math.floor(i/before.w)].map((a,k)=>
      50+(a-([before.w,before.h][k]-1)/2)*100/(Math.max(before.w,before.h)+.84));
    const pos=i=>xy(i).map(v=>v/100);
    const normal=Pageant.score(show,Bloom.timeline(plan,award),black,xy);
    const slow=Pageant.score(show,Bloom.timeline(plan,award,{slow:true}),black,xy);
    assert.deepEqual(normal.origin,pos(black.i));
    assert.deepEqual(normal.points,plan.steps.filter(e=>e.kind==='stone').map(e=>pos(e.i)));
    assert.deepEqual(normal.lines,black.lines.map(line=>line.map(pos)));
    assert.equal(normal.buds.length,id==='spring'?plan.returned:0);
    assert(normal.buds.every(x=>x>0 && x<1));
    assert.equal(normal.echoes.length,black.lines.length*2);
    for(const [i,{x,ms}] of normal.echoes.entries()){
      assert(x>=0 && x<=1 && ms>0 && ms<normal.tail);
      assert(Math.abs(ms-slow.echoes[i].ms)<1);
    }
  }
});
test('a rectangular board and its reflection share the same wave travel times',()=>{
  const route={id:'guard',grade:4};
  const clock={climax:1400,duration:1970,speed:1,items:[]};
  const b={i:3,lines:[[0,1,2,3,4]]};
  const sound=Pageant.score(route,clock,b,i=>[10+i*9,38]);
  const flipped=Pageant.score(route,clock,b,i=>[90-i*9,38]);
  assert.deepEqual(sound.echoes.map(p=>p.x),[0,1]);
  assert.deepEqual(flipped.echoes.map(p=>p.x),[1,0]);
  for(const [i,{x,ms}] of sound.echoes.entries()){
    const distance=Math.abs(x-sound.origin[0])*360;
    assert(Math.abs(ms-flipped.echoes[i].ms)<1e-6);
    assert.equal(Pageant.crest(ms,sound.tail,distance),1);
    assert.equal(Pageant.crest(0,sound.tail,distance),0);
    assert.equal(Pageant.crest(sound.tail,sound.tail,distance),0);
  }
  assert(sound.echoes[0].ms<sound.echoes[1].ms);
});
test('the five board transformations are transparent, six columns wide and loaded on demand',()=>{
  let total=0;
  for(const [,,name,,count] of tableaux){
    const {width,height,size}=overlay(name+'.webp');
    assert.equal(width/6,height/(count/6));
    assert.ok(width<=2048 && width>=1800);
    assert.ok(!read('index.html').toString().includes(name+'.webp'));
    total+=size;
  }
  assert.ok(total<2*1024*1024);
});
test('school, rescue and record poses peak on their original receipt beat even at slow speed',()=>{
  assert.deepEqual(Showcase.wonders.map(s=>s.id),tableaux.map(t=>t[0]));
  for(const [id,element,,total,count,downbeat] of tableaux){
    const {before,black,plan,award}=receipt(id);
    assert.equal(plan.total,total);
    assert.equal(black.points,total);
    assert.deepEqual(Pageant.select(plan,award,before,black),{grade:4,id:element});
    assert.ok(black.lines.every(line=>line.includes(black.i)));
    if(id==='summit'){
      assert.equal(before.turn,42);
      assert.deepEqual(black.schoolHit,{id:'guard',level:3,value:280});
    }
    for(const slow of [true,false]){
      const clock=Bloom.timeline(plan,award,{slow});
      const {frame,lead,release,tail}=Pageant.timing(element,clock);
      assert.ok(lead*clock.speed<=clock.climax && release<tail);
      assert.equal(frame(-lead),0);
      assert.equal(frame(0),downbeat);
      assert.equal(frame(release),count-1);
      assert.equal(frame(tail+1000),count-1);
      const lands=clock.items.filter(e=>e.kind==='land');
      assert.equal(lands.length,plan.returned);
      assert.equal(clock.climax,id==='spring'?lands.at(-1).at:clock.final);
    }
  }
});
test('plain clears and familiar scores do not repeat a full cinematic',()=>{
  const select=(id,patch={})=>{
    const {plan,award,before,black}=receipt(id);
    return Pageant.select(plan,award,{...before,...patch},black).grade;
  };
  assert.equal(select('plain'),1);
  assert.equal(select('cross'),2);
  assert.equal(select('peak'),4);
  assert.equal(select('peak',{peak:1200}),3);
  assert.equal(select('stars',{triggers:{starfall:1}}),3);
  assert.equal(select('phoenix',{peak:20000}),4);
  assert.equal(select('spring',{peak:20000}),4);
});
test('a cold sheet is shared, invalid frames back off and the two-slot cache evicts the oldest',async()=>{
  const images=[];
  let now=1;
  class Image {
    constructor(){images.push(this)}
    async decode(){}
  }
  const fx=vm.runInNewContext(read('pageant.js').toString()+';Pageant',{Image,Date:{now:()=>now}});
  const get=(id,grade=4)=>fx.prepare({id,grade});
  assert.equal(get('constructor'),undefined);
  assert.equal(get('wood',3),undefined);
  assert.equal(images.length,0);
  const tide=get('tide');
  assert.equal(tide,get('tide'));
  Object.assign(images[0],{naturalWidth:2016,naturalHeight:2016});
  await images[0].onload();
  assert.equal(await tide,true);
  const bad=get('guard');
  Object.assign(images[1],{naturalWidth:1824,naturalHeight:1824});
  await images[1].onload();
  assert.equal(await bad,false);
  assert.equal(bad,get('guard'));
  now+=3100;
  const retry=get('guard');
  images[2].onerror();
  assert.equal(await retry,false);
  assert.equal(tide,get('tide'));
  get('wood');get('guard');
  assert.deepEqual(images.map(i=>i.src),['sea-dragon.webp','mountain-seal.webp','mountain-seal.webp','spring-tree.webp','mountain-seal.webp']);
});

test('a decoded bitmap is reused and bitmap failure preserves a usable image',async()=>{
  const images=[],calls=[];
  class Image {
    constructor(){images.push(this);this.naturalWidth=this.naturalHeight=2016}
    async decode(){}
  }
  const createImageBitmap=async image=>{
    calls.push(image.src);
    if(calls.length===2)throw Error('bitmap unsupported');
    return {width:image.naturalWidth,height:image.naturalHeight};
  };
  const fx=vm.runInNewContext(read('pageant.js').toString()+';Pageant',{Image,createImageBitmap});
  for(const id of ['gold','tide']){
    const show={grade:4,id};
    const ready=fx.prepare(show);
    await images.at(-1).onload();
    assert.equal(await ready,true);
    assert.equal(fx.prepare(show),ready);
  }
  assert.deepEqual(calls,['fire-phoenix.webp','sea-dragon.webp']);
});

test('no optional ink or distant background preload, no sheet downloads on data saver or 2G',()=>{
  assert.doesNotMatch(read('index.html').toString(),/<link[^>]*href="(?:auras|horizons|mountains)\.webp/);
  const images=[],connection={saveData:true};
  class Image {constructor(){images.push(this)}}
  const env={Image,navigator:{connection}};
  const fx=vm.runInNewContext(read('pageant.js')+';Pageant',env);
  const art=vm.runInNewContext(read('radiance.js')+';Radiance',env);
  const show={id:'gold',grade:4};
  for(const mode of ['4g','2g','slow-2g']){
    connection.effectiveType=mode;
    fx.prepare(show,true);fx.prepare(show);art.prepareArt();
    connection.saveData=false;
  }
  connection.effectiveType='3g';
  fx.prepare(show,true);
  assert.equal(images.length,0);
  fx.prepare(show);
  assert.deepEqual(images.map(i=>i.src),['fire-phoenix.webp']);
});
test('a background guess cannot flood the connection or evict a pending selection',async()=>{
  const images=[];
  class Image {
    constructor(){images.push(this)}
    removeAttribute(name){assert.equal(name,'src');this.aborted=true}
  }
  const fx=vm.runInNewContext(read('pageant.js')+';Pageant',{Image});
  const get=(id,predict)=>fx.prepare({grade:4,id},predict);
  const pending=get('tide',true);
  assert.equal(images[0].fetchPriority,'low');
  assert.equal(get('wood',true),undefined);
  assert.equal(get('tide'),pending);
  get('guard');get('star');
  assert.equal(await pending,false);
  assert(images[0].aborted);
  assert.equal(images.length,3);
  assert(!images[1].aborted);
});

test('first performances draw five distinct actors without a network, late sheets only replace the next take',async()=>{
  const images=[],actors=[];
  class Image {
    constructor(){this.naturalWidth=1800;images.push(this)}
  }
  const noop=()=>{};
  // Track the source sent to the visible pass. No bitmap implementations
  // are required, and a clear or a shadow alone cannot satisfy this check.
  const context=()=>new Proxy({createLinearGradient:()=>({addColorStop:noop}),
    createRadialGradient:()=>({addColorStop:noop})},{get:(o,key)=>o[key]??noop});
  const document={createElement:()=>({dataset:{},getContext:context,remove:noop})};
  const Currents={start:()=>({canvas:document.createElement(),draw:noop})};
  const wood={querySelectorAll:()=>[],classList:{add:noop,remove:noop},dataset:{}};
  const root={closest:()=>wood,dataset:{}};
  const fx=vm.runInNewContext(read('pageant.js')+';Pageant',{Image,document,Currents});
  const ctx=context();
  ctx.drawImage=(img,...args)=>{
    if(args.length===8)actors.push(img.dataset?.actor||img.src);
  };
  for(const [scene,id,name,,frames] of tableaux){
    const {before,black,plan,award}=receipt(scene);
    const show=fx.select(plan,award,before,black),clock=Bloom.timeline(plan,award);
    const xy=i=>[10+i%before.w*80/(before.w-1),10+Math.floor(i/before.w)*80/(before.h-1)];
    const bind=()=>fx.bind({root,show,clock,black,xy,ctx,shine:noop,glow:{},trail:noop,animate:noop});
    const ready=fx.prepare(show);
    const actor=bind(),{lead}=fx.timing(id,clock);
    actors.length=0;
    actor.draw(-lead*.65,false);
    assert.deepEqual(actors,[id]);
    const img=images.at(-1);
    img.naturalHeight=frames/6*300;
    await img.onload();assert(await ready);
    actor.draw(0,true);
    assert.deepEqual(actors,[id,id]);
    actor.dispose();
    const replay=bind();
    replay.draw(-lead*.65,false);
    replay.draw(0,false);
    assert.deepEqual(actors.slice(2),[name+'.webp',name+'.webp']);
    replay.dispose();
  }
});
