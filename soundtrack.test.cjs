'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {tracks,forStage,bar,createPlayer,createLibrary}=require('./soundtrack.js');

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
  const play=(i,advance=false)=>player.play(forStage(i),.07,advance);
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

const flush=()=>new Promise(resolve=>setImmediate(resolve));
const mp3=()=>new Response('music',{headers:{'Content-Type':'audio/mpeg'}});
function storage() {
  const files=new Map(), loads=[];
  const cache={
    match:async path=>files.get(path)?.clone(),
    put:async (path,response)=>files.set(path,response)
  };
  const host={AbortController,Response,caches:{open:async()=>cache},
    fetch:async path=>{loads.push(path);return mp3()},
    URL:{createObjectURL:()=> 'blob:cached',revokeObjectURL(){}}
  };
  return {host,files,loads,cache};
}

test('only an advancing game preloads, and crossing reuses the unfinished download',async()=>{
  const requests=[];
  const {decks,play,step,player}=fixture({
    AbortController,URL:{createObjectURL:()=> 'blob:local'},
    fetch:(path,options)=>new Promise(resolve=>requests.push({path,...options,resolve}))
  });
  const a=decks[0];
  a.onplaying();
  assert.equal(requests.length,0);
  a.readyState=1;
  play(0,true);
  assert.equal(requests.length,0);
  a.readyState=4;
  a.onplaying();a.onplaying();
  assert.equal(requests.length,1);
  assert.equal(requests[0].path,tracks[1].src);
  assert.equal(requests[0].priority,'low');
  play(1,true);step(10);
  assert.equal(requests.length,1);
  assert.equal(a.gain.value,1);
  assert.equal(requests[0].signal.aborted,false);
  requests[0].resolve(mp3());
  await flush();
  step(.01);step(.01);step(1);
  assert.equal(requests.length,1);
  step(bar);
  assert.equal(decks[1].src,'blob:local');
  assert.equal(requests[1].path,tracks[2].src);
  player.pause();
  assert.ok(requests[1].signal.aborted);
});

test('a new session can prime and reuse cached tracks offline, ignoring stale revisions',async()=>{
  const {host,files,loads}=storage();
  const first=createLibrary(host);
  await first.prime(tracks[0]);
  assert.deepEqual(loads,[]);
  await first.request(tracks[1],true).result;
  await flush();
  const library=createLibrary(host);
  host.navigator={onLine:false};
  await library.prime(tracks[1]);
  assert.equal(await library.take(tracks[1]).text(),'music');
  assert.equal((await library.request(tracks[1],true).result).size,5);
  files.get(tracks[1].src).headers.set('X-Yijing-Music','old');
  assert.ok(!await library.request(tracks[1],true).result);
  assert.equal(loads.length,1);
  host.navigator.onLine=true;
  assert.ok(await library.request(tracks[1],true).result);
  assert.equal(loads.length,2);
});

test('quota errors keep the memory preload usable and endless stages stop prefetching',async()=>{
  const {host,cache,loads}=storage();
  cache.put=async()=>{throw Error('quota')};
  const {play,step,decks}=fixture(host);
  play(0,true);
  await flush();
  play(1,true);
  await flush();
  assert.equal(decks[1].src,'blob:cached');
  assert.deepEqual(loads,[tracks[1].src]);
  step(.01);step(5);
  await flush();
  play(5,true);
  await flush();
  step(.01);step(.01);step(5);
  play(6,true);
  await flush();
  assert.deepEqual(loads,[tracks[1].src,tracks[2].src,tracks[5].src]);
});

test('failed, partial, empty and non-audio responses never enter the music cache',async()=>{
  const {host,files}=storage();
  const library=createLibrary(host);
  for(const response of [new Response(null,{status:503}),new Response(mp3().body,{status:206}),
      new Response(new Uint8Array()),new Response('<html>')]) {
    host.fetch=async()=>response;
    assert.ok(!await library.request(tracks[1],true).result);
  }
  await flush();
  assert.equal(files.size,0);
});

const aacDocument={createElement:()=>({canPlayType:type=>type.includes('mp4a.40.2')?'probably':''})};

test('all six compact scores have a front-loaded MP4 index and save at least half the bytes',()=>{
  for(const track of tracks) {
    const bytes=fs.readFileSync(path.join(__dirname,track.compact));
    const moov=bytes.indexOf('moov');
    assert.ok(moov>0 && moov<bytes.indexOf('mdat'));
    assert.ok(bytes.includes('mp4a'));
    assert.ok(bytes.length<fs.statSync(path.join(__dirname,track.src)).size/2);
  }
});

test('AAC playback reuses the previous MP3 cache and saves new AAC files with the correct type',async()=>{
  const {host,loads,files}=storage();
  await createLibrary(host).request(tracks[0]).result;
  await flush();
  host.document=aacDocument;
  const lib=createLibrary(host);
  await lib.prime(tracks[0]);
  assert.equal(lib.take(tracks[0]).type,'audio/mpeg');
  host.fetch=async src=>{
    loads.push(src);
    return new Response('aac',{headers:{'Content-Type':'audio/x-m4a'}});
  };
  await lib.request(tracks[1],true).result;
  await flush();
  assert.equal(files.get(tracks[1].compact).headers.get('Content-Type'),'audio/mp4');
  await lib.prime(tracks[1]);
  assert.equal(lib.claim(tracks[1]),undefined);
  assert.equal(lib.take(tracks[1]).type,'audio/mp4');
  assert.deepEqual(loads,[tracks[0].src,tracks[1].compact]);
});

test('the opening player reuses its metadata request and avoids early traffic in data saver mode',async()=>{
  const media=[];
  const host={document:aacDocument,navigator:{connection:{saveData:true}},
    Audio:class {
      constructor(){media.push(this)}
      paused=true;
      writes=0;
      set src(value){this.url=value;this.writes++}
      getAttribute(){return this.url}
      play(){this.paused=false}
      removeAttribute(){this.url=null}
      load(){this.cancelled=true}
    }};
  const lib=createLibrary(host);
  await lib.prime(tracks[0]);
  assert.equal(media.length,0);
  host.navigator.connection.saveData=false;
  await lib.prime(tracks[1]);
  assert.ok(media[0].paused);
  assert.equal(media[0].preload,'metadata');
  lib.cancelPrime();
  assert.ok(media[0].cancelled);
  await lib.prime(tracks[0]);
  const player=createPlayer({},null,host,lib);
  player.play(tracks[0],.07);
  assert.equal(media.length,2);
  assert.equal(media[1].url,tracks[0].compact);
  assert.equal(media[1].writes,1);
  assert.equal(media[1].paused,false);
  media[1].onerror();
  assert.equal(media[1].url,tracks[0].src);
  assert.equal(media[1].onerror,null);
});

test('a missing AAC asset falls back to the original MP3 without confusing the cache keys',async()=>{
  const {host,files,loads}=storage();
  host.document=aacDocument;
  host.fetch=async src=>{
    loads.push(src);
    return src===tracks[1].compact ? new Response(null,{status:404}) : mp3();
  };
  const lib=createLibrary(host);
  assert.equal((await lib.request(tracks[1]).result).type,'audio/mpeg');
  await flush();
  assert.deepEqual(loads,[tracks[1].compact,tracks[1].src]);
  assert.deepEqual([...files.keys()],[tracks[1].src]);
});
