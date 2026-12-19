'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {tracks,forStage,bar,createPlayer}=require('./soundtrack.js');

function fixture(options={}) {
  const decks=[], callbacks=new Set();
  const host={
    Audio:class {
      constructor() { decks.push(this); }
      currentTime=0;
      readyState=4;
      paused=true;
      play() {this.paused=false}
      pause() {this.paused=true}
    },
    requestAnimationFrame(fn) { callbacks.add(fn);return fn; },
    cancelAnimationFrame(fn) { callbacks.delete(fn); },
    ...options
  };
  const clock={
    currentTime:0,
    createGain:()=>({gain:{},connect(){}}),
    createMediaElementSource:media=>({connect:g=>media.gain=g.gain})
  };
  const player=createPlayer(clock,{},host);
  const play=i=>player.play(forStage(i),.07);
  function step(seconds) {
    clock.currentTime+=seconds;
    for(const m of decks) if(!m.paused && m.readyState>=3) m.currentTime+=seconds;
    for(const fn of [...callbacks]) {callbacks.delete(fn);fn()}
  }
  play(0);
  return {player,play,step,decks,callbacks};
}

test('six arrangements are packaged and endless stages keep the same music',()=>{
  assert.equal(new Set(tracks.map(t=>t.src)).size,6);
  for(const [i,track] of tracks.entries()) {
    assert.equal(forStage(i),track);
    assert.ok(fs.statSync(path.join(__dirname,track.src)).size>0);
  }
  assert.equal(forStage(5),forStage(29));
  const {decks,play,step}=fixture();
  play(5);step(.01);step(bar+.2);
  play(6);play(30);
  assert.equal(decks.length,2);
  assert.ok(decks[0].paused && !decks[1].paused);
});

test('silent buffering, beat alignment, one-bar equal power and no restart on redraw',()=>{
  const {decks,play,step,callbacks}=fixture();
  step(6);play(1);
  const [a,b]=decks;
  b.readyState=1;
  step(4);
  assert.equal(a.gain.value,1);
  assert.equal(b.gain.value,0);
  b.readyState=4;
  step(.01);step(.01);
  assert.ok(Math.abs(b.currentTime-a.currentTime)<1e-5);
  assert.equal(b.gain.value,0);
  step(.10+bar/2);
  assert.ok(Math.abs(a.gain.value-Math.SQRT1_2)<1e-6);
  assert.ok(Math.abs(b.gain.value/tracks[1].trim-Math.SQRT1_2)<1e-6);
  play(1);step(bar/2+.01);
  assert.ok(a.paused && !b.paused);
  assert.equal(callbacks.size,0);
  assert.equal(decks.length,2);
});

test('undo reverses the blend without a gain jump and rapid jumps use at most two channels',()=>{
  const {decks,play,step,player,callbacks}=fixture();
  play(1);step(.02);step(1.2);
  const [a,b]=decks;
  const gain=a.gain.value;
  play(0);
  assert.equal(a.gain.value,gain);
  step(.2);
  assert.ok(a.gain.value>gain);
  step(1.2);
  assert.ok(!a.paused && b.paused);
  play(2);play(3);step(.02);step(.02);step(1.3);
  play(4);step(4);step(.01);step(.01);step(5);
  assert.equal(decks.length,2);
  assert.equal(decks.find(m=>!m.paused).src,tracks[4].src);
  play(5);step(.01);player.pause();
  assert.ok(decks.every(m=>m.paused));
  assert.equal(callbacks.size,0);
});

test('a failed load or refused seek leaves the current music audible',()=>{
  const {decks,play,step,callbacks}=fixture();
  step(11);play(1);
  decks[1].error={};
  step(.1);
  assert.equal(decks[0].gain.value,1);
  decks[1].error=null;
  Object.defineProperty(decks[1],'currentTime',{get:()=>0,set(){}});
  play(2);
  for(let i=0;i<10;i++) step(.02);
  assert.ok(!decks[0].paused && decks[1].paused);
  assert.equal(callbacks.size,0);
});

test('cancelled fetch cannot revive a stale track after undo or mute',async()=>{
  const pending=[];
  const {play,player,decks}=fixture({
    AbortController,
    fetch:(url,{signal})=>new Promise(resolve=>pending.push({signal,resolve})),
    URL:{createObjectURL:()=>{throw Error('unexpected stale download')}}
  });
  play(1);play(0);
  play(2);player.pause();
  assert.equal(pending.length,2);
  for(const request of pending) {
    assert.ok(request.signal.aborted);
    request.resolve({ok:true,blob:async()=>({})});
  }
  await new Promise(resolve=>setImmediate(resolve));
  assert.ok(decks.every(m=>m.paused));
  assert.equal(decks[1].src,undefined);
});

test('a slow whole-file fallback can still switch after the old timeout',async()=>{
  let finish;
  const {decks,step,play}=fixture({AbortController,
    fetch:()=>new Promise(resolve=>finish=resolve),
    URL:{createObjectURL:()=> 'blob:local'}
  });
  play(1);
  step(37);
  assert.equal(decks[0].gain.value,1);
  finish({ok:true,blob:async()=>({})});
  await new Promise(resolve=>setImmediate(resolve));
  step(.01);step(.01);step(5);
  assert.ok(decks[0].paused && !decks[1].paused);
  assert.equal(decks[1].src,'blob:local');
});
