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
