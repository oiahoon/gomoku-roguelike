'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const script = fs.readFileSync(path.join(__dirname,'audio.js'),'utf8') + '\nSfx';

// Deliberately advance the audio clock on every read, so a per-note
// currentTime lookup cannot accidentally pass the synchronization test.
function mock(stereo=false) {
  const voices = [], bursts = [], sends=[];
  let clock = 1;
  class Node {
    connect(output) { this.output=output; }
    disconnect() { this.disconnected=true; }
  }
  class AudioContext {
    state='running';
    sampleRate=48000;
    get currentTime() { return clock+=.05; }
    createBuffer(channels,length) {
      const data=new Float32Array(length);
      return {getChannelData:()=>data,duration:length/this.sampleRate};
    }
    source(list) {
      const source=Object.assign(new Node(),{
        frequency:{
          setValueAtTime(hz,time) { this.from=hz; this.start=time; },
          exponentialRampToValueAtTime(hz,time) { this.to=hz; this.end=time; }
        },stops:[],playbackRate:{value:1},
        start(time,offset=0) { this.startTime=time; this.offset=offset; },
        stop(time) { this.stops.push(time); }
      });
      list.push(source);
      return source;
    }
    createOscillator() { return this.source(voices); }
    createBufferSource() { return this.source(bursts); }
    createBiquadFilter() { return Object.assign(new Node(),{frequency:{},Q:{}}); }
    createGain() {
      const gain={
        setValueAtTime() {},
        linearRampToValueAtTime(value) { this.peak=value; },
        exponentialRampToValueAtTime(value) { this.tail=value; }
      };
      return Object.assign(new Node(),{gain});
    }
  }
  if(stereo)AudioContext.prototype.createStereoPanner=function(){
    const node=Object.assign(new Node(),{pan:{value:0}});
    sends.push(node);
    return node;
  };
  const audio=vm.runInNewContext(script,{window:{AudioContext}});
  audio.unlock();
  return {audio,voices,bursts,sends};
}

const steps = [0,105,195,270,328].map(at=>({kind:'stone',at})).concat([
  {kind:'add',at:390}, {kind:'multiply',value:2,at:530},
  {kind:'multiply',value:3,at:665}, {kind:'bonus',at:800}, {kind:'final',tone:'peak',at:950},
  {kind:'return',at:1050}, {kind:'return',at:1080}
]);
const attacks = voices=>[...new Set(voices.map(s=>s.startTime))];

test('higher subtotals strengthen the lead, lower octave and release without extra attacks',()=>{
  const levels=[0,.35,.66,.96,1].map(heat=>{
    const {audio,voices}=mock();
    audio.sequence([{kind:'add',at:0,heat},{kind:'final',at:400,heat,tone:'peak'}]);
    const [lead,body,top,,bass]=voices;
    assert.equal(voices.length,6);
    assert.equal(attacks(voices).length,2);
    assert.equal(lead.frequency.value,2*body.frequency.value);
    assert(voices.every(v=>v.output.gain.peak<=.18));
    return [lead.output.gain.peak,body.output.gain.peak,body.stops[0]-body.startTime,
      top.output.gain.peak,top.stops[0]-top.startTime,bass.output.gain.peak];
  });
  assert.deepEqual(levels[0].slice(0,2),[.115,.115*.48]);
  for(let i=1;i<levels.length;i++) assert(levels[i].every((v,j)=>v>levels[i-1][j]));
});

test('the crossing has a single rising pulse and a record resolves higher at every speed',()=>{
  for(const speed of [.53,1,2.25]) {
    const play=best=>{
      const {audio,voices}=mock();
      audio.sequence([{kind:'add',at:0,heat:.4},
        {kind:'multiply',at:200*speed,heat:.8,ignite:best,best},
        {kind:'bonus',at:300*speed,heat:1,best},
        {kind:'final',at:410*speed,heat:1,accent:3,best,speed,tone:'peak'}]);
      return voices;
    };
    const plain=play(false), record=play(true);
    const rising=v=>v.frequency.from<v.frequency.to;
    assert.deepEqual(plain.filter(rising),[]);
    const [up]=record.filter(rising);
    assert.equal(record.filter(rising).length,1);
    const kick=record.find(v=>v.frequency.from>v.frequency.to);
    assert(Math.abs((kick.startTime-record[0].startTime)-.2*speed)<1e-6);
    assert.equal(kick.frequency.from,up.frequency.from);
    assert(up.startTime>=kick.startTime && up.startTime<kick.startTime+.1*speed);
    assert(record.every(v=>!v.frequency.from || (v.frequency.start===v.startTime && v.frequency.end<v.stops[0])));
    assert(Math.max(...record.map(v=>v.frequency.value))>Math.max(...plain.map(v=>v.frequency.value)));
  }
});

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

test('special phrases follow the live ledger and cancel the brush sweeps as well as the notes',()=>{
  const Showcase=require('./showcase.js'), Bloom=require('./bloom.js');
  const Payout=require('./payout.js'), Moments=require('./moments.js');
  for (const id of ['duet','rescue','epic','peak']) for (const slow of [false,true]) {
    const {before,move}=Showcase.scene(id);
    const plan=Payout.plan(move.black,before);
    const {cues,gather,final,climax}=Bloom.timeline(plan,Moments.explain(move.black,before,move.state),{slow});
    const {audio,voices,bursts}=mock();
    const stop=audio.sequence(cues);
    const start=voices[0].startTime;
    const at=(v,t)=>Math.abs((v.startTime-start)*1000-t)<1e-6;
    const all=[...voices,...bursts];
    assert(all.every(v=>v.stops[0]>v.startTime));
    assert(voices.every(v=>v.frequency.value>0 && Number.isFinite(v.frequency.value)));
    assert(bursts.some(v=>at(v,climax)),id+' downbeat');
    const windup=bursts.find(v=>v.loop && v.startTime<start+final/1000);
    if (gather!=null) {
      assert(windup && windup.startTime>=start+gather/1000);
      assert(windup.stops[0]<start+(final-35)/1000);
    } else assert(!windup);
    if (id==='rescue') {
      assert(climax>final && !bursts.some(v=>at(v,final)));
    }
    if (id==='epic') {
      assert(voices.some(v=>v.startTime>start+final/1000+.1 && v.stops[0]>start+final/1000+1.4));
    }
    stop();stop();
    assert(all.every(v=>v.stops.length===2));
  }
});

test('an extended rescue still resolves once, exactly on the final recovered stone',()=>{
  for(const count of [1,3,12,21]){
    const {audio,voices,bursts}=mock();
    const returns=Array.from({length:count},(_,index)=>({kind:'return',index,at:1020+41*index,paced:true}));
    audio.sequence([
      ...Array.from({length:18},(_,k)=>({kind:'stone',at:k*31})),
      {kind:'final',route:'rescue',at:680},...returns
    ]);
    const start=voices[0].startTime;
    const hits=bursts.filter(v=>!v.loop);
    assert.equal(hits.length,1);
    assert(Math.abs((hits[0].startTime-start)*1000-returns.at(-1).at)<1e-6);
    assert(voices.every(v=>v.frequency.value>0 && Number.isFinite(v.frequency.value)));
    audio.visibility(false);
    assert([...voices,...bursts].every(v=>v.stops.length===2));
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

test('element sounds keep the original beat and share its cancellation even in slow motion',()=>{
  const Showcase=require('./showcase.js'), Bloom=require('./bloom.js');
  const Payout=require('./payout.js'), Moments=require('./moments.js'), Pageant=require('./pageant.js');
  for(const {id} of Showcase.wonders)for(const slow of [false,true]){
    const {before,move:{black,state}}=Showcase.scene(id);
    const plan=Payout.plan(black,before),award=Moments.explain(black,before,state);
    const {cues,climax,speed}=Bloom.timeline(plan,award,{slow});
    const base=mock(),full=mock();
    base.audio.sequence(cues);
    const cancel=full.audio.sequence(cues,{...Pageant.select(plan,award,before,black),climax,speed});
    const beat=base.voices[0].startTime+climax/1000;
    const effects=[];
    for(const key of ['voices','bursts']){
      const extra=full[key].length-base[key].length;
      assert.ok(extra>0);
      assert.deepEqual(full[key].slice(extra).map(v=>v.startTime),base[key].map(v=>v.startTime));
      effects.push(...full[key].slice(0,extra));
    }
    // Water hits on the dive, the wood chime follows the last return.
    // The pre-hit swell may come from noise alone.
    const offset={dragon:0,phoenix:-.13,spring:.014,summit:0,stars:.042}[id];
    assert.ok(effects.some(v=>Math.abs(v.startTime-beat-offset*speed)<1e-6));
    assert.ok(effects.some(v=>v.startTime<beat) && effects.some(v=>v.startTime>beat));
    cancel();cancel();
    assert.ok([...full.voices,...full.bursts].every(v=>v.stops.length===2));
  }
});

// Unfiltered buffers are the short physical contact. The air and brush
// voices pass through a bandpass first, and never count as stone taps.
const contacts=bursts=>bursts.filter(v=>v.output.gain);
const pan=v=>v.output.output.pan?.value || 0;

test('placement and scoring reuse the same strike with board-relative pan and depth',()=>{
  const {audio,voices,bursts,sends}=mock(true);
  audio.play('black',false,[.12,.22]);
  audio.play('white',false,[.86,.58]);
  assert.ok(pan(bursts[0])<0 && pan(bursts[1])>0);
  const points=[[.12,.22],[.5,.24],[.86,.58],[.5,.24]];
  const cues=points.map((_,i)=>({kind:'stone',at:i*76}));
  audio.sequence([...cues,{kind:'final',at:480}],{grade:1,points});
  const taps=contacts(bursts).slice(2);
  assert.equal(taps.length,points.length);
  assert.deepEqual(taps.map(v=>Math.sign(pan(v))),[-1,0,1,0]);
  assert.ok(taps[0].playbackRate.value>taps[2].playbackRate.value);
  const data=taps[0].buffer.getChannelData(0);
  assert.equal(data[0],0);
  assert.ok(data.some(v=>Math.abs(v)>.4));
  assert.ok(taps.every(v=>v.buffer===bursts[0].buffer && v.output.gain.value===0));
  for(const [i,tap] of taps.entries()) {
    assert.ok(Math.abs((tap.startTime-taps[0].startTime)*1000-cues[i].at)<1e-6);
    assert.ok(voices.some(v=>v.startTime===tap.startTime && pan(v)===pan(tap)));
  }
  for(const v of [...voices,...bursts])v.onended();
  assert.ok(sends.length && sends.every(v=>v.disconnected && v.output.disconnected));
});

function sceneScore(id,slow) {
  const Showcase=require('./showcase.js'), Bloom=require('./bloom.js'), Pageant=require('./pageant.js');
  const Payout=require('./payout.js'), Moments=require('./moments.js');
  const {before,move:{black,state}}=Showcase.scene(id);
  const plan=Payout.plan(black,before),award=Moments.explain(black,before,state);
  const clock=Bloom.timeline(plan,award,{slow});
  const {w,h}=before,unit=100/(Math.max(w,h)+.84);
  const xy=i=>[50+(i%w-(w-1)/2)*unit,50+(Math.floor(i/w)-(h-1)/2)*unit];
  const show=Pageant.score(Pageant.select(plan,award,before,black),clock,black,xy);
  return {show,cues:clock.cues};
}

test('edge echoes, blossoms and both wing beats share the live pose and recovery clock',()=>{
  for(const id of ['dragon','summit','stars','spring','phoenix'])for(const slow of [false,true]){
    const {show,cues}=sceneScore(id,slow);
    const {audio,voices,bursts,sends}=mock(true);
    const cancel=audio.sequence(cues,show);
    const taps=contacts(bursts),start=Math.min(...voices.map(v=>v.startTime));
    const at=(v,ms)=>Math.abs((v.startTime-start)*1000-ms)<1e-6;
    const near=(v,x)=>Math.abs((x-.5)*1.28-pan(v))<.041;
    const hit=ms=>show.climax+ms*show.speed;
    const surfaces=bursts.filter(b=>b.buffer.duration>1);
    assert.ok(surfaces.length && surfaces.every(v=>!v.loop && v.buffer===surfaces[0].buffer &&
      v.offset+v.stops[0]-v.startTime<=v.buffer.duration));
    assert.ok(sends.length<=16);
    assert.equal(show.echoes.length,show.lines.length*2);
    for(const {x,ms} of show.echoes)assert.ok(taps.some(v=>at(v,hit(ms)) && near(v,x)));
    if(id==='spring'){
      const returns=cues.filter(c=>c.kind==='return');
      assert.equal(returns.length,show.buds.length);
      for(const {at:ms,index} of returns)assert.ok(taps.some(v=>at(v,ms) && near(v,show.buds[index])));
    }
    if(id==='phoenix'){
      for(const pose of [14,26])assert.ok(surfaces.some(v=>at(v,hit(show.release*(pose-14)/21))));
    }
    cancel();
    assert.ok([...voices,...bursts].every(v=>v.stops.length===2));
  }
});

test('silent channels never schedule spatial tails, even if an old group is skipped later',()=>{
  const {show,cues}=sceneScore('dragon',false);
  for(const method of ['visibility','set','levels']){
    const {audio,voices,bursts,sends}=mock(true);
    const enable=on=>method==='levels'?audio.levels(0,on?80:0):audio[method](on);
    const cancel=audio.sequence(cues,show);
    enable(false);
    const before=[voices.length,bursts.length,sends.length];
    audio.play('black',false,show.origin);
    audio.sequence(cues,show);
    assert.deepEqual([voices.length,bursts.length,sends.length],before);
    enable(true);
    cancel();
    assert.ok([...voices,...bursts].every(v=>v.stops.length===2));
  }
});
