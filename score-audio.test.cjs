'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const script = fs.readFileSync(path.join(__dirname,'audio.js'),'utf8') + '\nSfx';

// Deliberately advance the audio clock on every read, so a per-note
// currentTime lookup cannot accidentally pass the synchronization test.
function mock() {
  const voices = [];
  let clock = 1;
  class Node {
    connect(output) { this.output=output; }
    disconnect() { this.disconnected=true; }
  }
  class AudioContext {
    state='running';
    sampleRate=48000;
    get currentTime() { return clock+=.05; }
    createBuffer() { return {getChannelData:()=>new Float32Array(1)}; }
    createOscillator() {
      const source=Object.assign(new Node(),{
        frequency:{},stops:[],
        start(time) { this.startTime=time; },
        stop(time) { this.stops.push(time); }
      });
      voices.push(source);
      return source;
    }
    createGain() {
      const gain={
        setValueAtTime() {},
        linearRampToValueAtTime(value) { this.peak=value; },
        exponentialRampToValueAtTime(value) { this.tail=value; }
      };
      return Object.assign(new Node(),{gain});
    }
  }
  const audio=vm.runInNewContext(script,{window:{AudioContext}});
  audio.unlock();
  return {audio,voices};
}

const steps = [0,105,195,270,328].map(at=>({kind:'stone',at})).concat([
  {kind:'add',at:390}, {kind:'multiply',value:2,at:530},
  {kind:'multiply',value:3,at:665}, {kind:'bonus',at:800}, {kind:'final',tone:'peak',at:950},
  {kind:'return',at:1050}, {kind:'return',at:1080}
]);
const attacks = voices=>[...new Set(voices.map(s=>s.startTime))];

test('every paced cue sounds, including quick recovery, with distinct multiplier and record notes',()=>{
  const Showcase=require('./showcase.js'), Bloom=require('./bloom.js'), Payout=require('./payout.js');
  for(const id of ['skills','epic']) for(const quick of [false,true]) {
    const {before,move:{black}}=Showcase.scene(id);
    const {cues,ignite,final,gather}=Bloom.timeline(Payout.plan(black,before),{tone:'peak'},{quick,peak:400});
    const {audio,voices}=mock();
    const stop=audio.sequence(cues);
    const start=voices[0].startTime;
    const notes=at=>voices.filter(v=>Math.abs((v.startTime-start)*1000-at)<1e-6).map(v=>v.frequency.value);
    for(const c of cues) assert(notes(c.at).length,id+' '+c.kind+' '+c.at);
    const climb=cues.filter(c=>c.chain!=null).map(c=>Math.max(...notes(c.at)));
    assert(climb.length>=3 && climb.every((p,i)=>!i || p>climb[i-1]));
    assert(notes(gather).length===1 && notes(gather)[0]<climb[0]);
    for(const kind of ['multiply','return']) {
      const pitches=cues.filter(c=>c.kind===kind).map(c=>Math.max(...notes(c.at)));
      assert(pitches.every((p,i)=>!i||p>pitches[i-1]));
    }
    assert(Math.min(...notes(ignite))<80 && Math.min(...notes(final))<80);
    assert(voices.every(v=>v.frequency.value>0 && Number.isFinite(v.startTime)));
    stop();
    assert(voices.every(v=>v.stops.length===2));
  }
});

test('score attacks follow one animation clock at both speeds, with rising pitches and multiplier bass',()=>{
  for(const speed of [1,.53]) {
    const {audio,voices}=mock();
    const cues=steps.map(c=>({...c,at:c.at*speed})).reverse();
    audio.sequence(Object.freeze(cues));
    const times=attacks(voices);
    const expected=steps.slice(0,speed===1?steps.length:-1); // last fast ticks coalesce
    assert.equal(times.length,expected.length);
    const pitches=times.map(t=>voices.filter(v=>v.startTime===t).map(v=>v.frequency.value));
    expected.forEach((c,i)=>{
      assert(Math.abs((times[i]-times[0])*1000-c.at*speed)<1e-6);
      if(i>0 && i<=7) assert(pitches[i][0]>pitches[i-1][0]);
      if(c.kind==='multiply') assert(Math.min(...pitches[i])<=220);
    });
    for(const source of voices) {
      assert(source.stops[0]>source.startTime && source.stops[0]-source.startTime<.56);
      assert(source.output.gain.peak<=.18 && source.output.gain.tail>0);
    }
  }
});

test('all six score endings have distinct chords and release the group after the last voice',()=>{
  const chords=new Set();
  for(const tone of ['clear','peak','cross','rescue','borrow','streak']) {
    const {audio,voices}=mock();
    const stop=audio.sequence([{at:100,tone,kind:'final'}]);
    chords.add(voices.map(v=>v.frequency.value).join(','));
    const out=voices[0].output.output;
    for(const v of voices) {
      assert(!out.disconnected);
      v.onended();
    }
    assert(out.disconnected && !out.output.disconnected);
    stop();
    assert(voices.every(v=>v.stops.length===1));
  }
  assert.equal(chords.size,6);
});

test('an interrupted replay cancels only its own remaining voices, while mute cancels everything',()=>{
  const {audio,voices}=mock();
  const cancel=audio.sequence(steps);
  const [ended,...pending]=voices.splice(0);
  ended.onended();
  audio.sequence(steps);
  audio.play('error');
  cancel();
  cancel();
  assert.equal(ended.stops.length,1);
  assert(pending.every(v=>v.stops.length===2));
  assert(voices.every(v=>v.stops.length===1));
  audio.set(false);
  assert(voices.every(v=>v.stops.length===2));
  const n=voices.length;
  audio.sequence(steps)();
  assert.equal(voices.length,n);
  audio.set(true);
  audio.sequence(steps);
  assert(voices.length>n);
});

test('rapid ticks yield to the score chord, cap simultaneous voices and tolerate missing audio',()=>{
  const {audio,voices}=mock();
  const fast=Array.from({length:90},(_,i)=>({kind:'stone',at:i*10}));
  audio.sequence([...fast,{kind:'final',at:897},null,{kind:'stone',at:Infinity}]);
  const times=attacks(voices);
  assert(times.length<45);
  assert(Math.abs(times.at(-1)-times[0]-.897)<1e-6);
  for(const t of times) assert(voices.filter(v=>v.startTime<=t && v.stops[0]>=t).length<=10);
  const quiet=vm.runInNewContext(script,{window:{}});
  quiet.unlock();
  quiet.sequence(steps)();
});
