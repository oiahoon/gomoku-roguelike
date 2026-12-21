'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const script = fs.readFileSync(path.join(__dirname,'audio.js'),'utf8') + '\nSfx';

function fixture() {
  const voices = [], gains = [];
  class Node {
    connect(out) { this.out=out; }
    disconnect() { this.disconnected=true; }
  }
  class AudioContext {
    state='running';
    sampleRate=48000;
    time=0;
    get currentTime() { return this.time+=.025; }
    createBuffer() { return {getChannelData:()=>new Float32Array(1)}; }
    createOscillator() {
      const source = Object.assign(new Node(),{
        frequency:{}, stops:[],
        start(at) { this.at=at; },
        stop(at) { this.stops.push(at); }
      });
      voices.push(source);
      return source;
    }
    createBufferSource() { return this.createOscillator(); }
    createBiquadFilter() { return Object.assign(new Node(),{frequency:{},Q:{}}); }
    createGain() {
      const gain = {
        targets:[],
        setValueAtTime() {}, linearRampToValueAtTime(level) { this.peak=level; },
        exponentialRampToValueAtTime() {},
        setTargetAtTime(value,at) { this.targets.push([value,at]); },
        cancelScheduledValues(at) { this.targets=this.targets.filter(t=>t[1]<at); }
      };
      gains.push(gain);
      return Object.assign(new Node(),{gain});
    }
  }
  const music={paused:false,play(){ this.paused=false; },pause(){ this.paused=true; }};
  const window={AudioContext,Audio:true,location:{protocol:'https:'}};
  const Soundtrack={createPlayer:()=>music,forStage:s=>s};
  const audio=vm.runInNewContext(script,{window,Soundtrack});
  audio.unlock();
  return {audio,voices,dip:gains[1],music};
}

const lastStone = {stage:5,count:4,last:true};
const times = (voices,quick=false) => voices.map(v=>
  Math.round((v.at-voices[0].at)*1000000*(quick?1150/650:1))/1000);

test('each actual supply arrival sounds once on the same rising clock, including Land and fast play',()=>{
  for(const quick of [false,true]) for(const count of [1,2,3,4,5,6,7]) {
    const {audio,voices,dip}=fixture();
    audio.crossing({stage:2,quick,count,edge:true});
    const at=times(voices,quick);
    const drops=voices.filter((v,i)=>at[i]>=360 && at[i]<=630 && v.type==='sine');
    assert.equal(drops.length,count);
    for(const [i,v] of drops.entries()) {
      assert.equal(at[voices.indexOf(v)],require('./realms').arrival(i,count));
      if(i) assert(v.frequency.value>drops[i-1].frequency.value);
    }
    const brush=voices.find(v=>v.loop);
    assert(brush.at>drops.at(-1).at);
    const contact=voices.filter(v=>v.buffer && !v.loop);
    assert.equal(contact.length,1);
    assert.equal(at[voices.indexOf(contact[0])],950);
    assert(brush.stops[0]<contact[0].at);
    assert.equal(dip.targets.length,2);
    assert(dip.targets[0][0]<1 && dip.targets[1][0]===1);
    for(const v of voices) {
      const gain=v.buffer ? v.out.out.gain : v.out.gain;
      assert(v.at<v.stops[0] && gain.peak>0 && gain.peak<=.5);
    }
  }
});

test('only a last stone entering endless opens the low drum and sustained bell',()=>{
  for(const stage of [1,4,5,6]) for(const last of [false,true]) {
    const {audio,voices}=fixture();
    audio.crossing({stage,count:4,last});
    const endless=last && stage>=5;
    assert.equal(voices.some(v=>v.buffer),endless);
    assert.equal(voices.some(v=>v.frequency.value<80),endless);
    assert.equal(voices.some(v=>v.stops[0]-voices[0].at>2),endless);
    assert.equal(times(voices).includes(950),endless);
    const group=voices[0].out.out;
    for(const v of voices) v.onended();
    assert(group.disconnected && !group.out.disconnected);
  }
});

test('reduced motion gives one quiet confirmation without a delayed hit or music dip',()=>{
  const {audio,voices,dip}=fixture();
  audio.crossing({...lastStone,edge:true,reduced:true});
  assert.equal(new Set(times(voices)).size,1);
  assert(voices.every(v=>!v.buffer && v.stops[0]-v.at<.3 && v.out.gain.peak<.1));
  assert.deepEqual(dip.targets,[]);
});

test('skipping a crossing fades only its own notes and leaves a newer score dip intact',()=>{
  const {audio,voices,dip}=fixture();
  const stop=audio.crossing(lastStone);
  const [first,...rest]=voices.splice(0);
  first.onended();
  audio.sequence([{kind:'final',at:400}]);
  const targets=dip.targets.slice();
  stop();stop();
  assert.equal(first.stops.length,1);
  assert(rest.every(v=>v.stops.length===2 && v.stops[1]<.3));
  assert(voices.length && voices.every(v=>v.stops.length===1));
  assert.deepEqual(dip.targets,targets);
});

test('mute, backgrounding and zero effects cancel all scheduled crossing voices without replay',()=>{
  for(const method of ['set','visibility','levels']) {
    const {audio,voices,music}=fixture();
    const toggle=on=>method==='levels'?audio.levels(50,on?80:0):audio[method](on);
    const stop=audio.crossing(lastStone);
    toggle(false);
    const n=voices.length;
    audio.crossing(lastStone)();
    stop();
    assert.equal(music.paused,method!=='levels');
    assert(voices.every(v=>v.stops.length===2 && v.stops[1]===undefined));
    toggle(true);
    assert.equal(voices.length,n);
  }
  const missing=vm.runInNewContext(script,{window:{}});
  missing.unlock();
  missing.crossing(lastStone)();
});

test('manual expansion closes the shorter brush stroke at 450ms',()=>{
  for(const quick of [false,true]){
    const {audio,voices}=fixture();
    audio.crossing({manual:true,quick,edge:'N',count:2});
    const contact=voices.find(v=>v.buffer && !v.loop);
    assert.equal(times(voices,quick)[voices.indexOf(contact)],450);
  }
});
