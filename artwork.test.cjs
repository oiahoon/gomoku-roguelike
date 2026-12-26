'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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
