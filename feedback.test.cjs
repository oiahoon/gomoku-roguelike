'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Exercise the same browser scripts used in production, without a DOM dependency
// or real timers. Audio tests check scheduling and gain envelopes.
function load(file, symbol, globals) {
  const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
  return vm.runInNewContext(source + '\n;' + symbol, globals, {filename:file});
}

function audioFixture() {
  const sources = [], gains = [];
  class AudioContext {
    state = 'running';
    sampleRate = 48000;
    currentTime = 10;
    createBuffer(channels, length) {
      return {getChannelData:()=>new Float32Array(length)};
    }
    createGain() {
      const node = {
        connect() {}, disconnect() { this.disconnected = true; },
        gain:{
          setValueAtTime() {},
          linearRampToValueAtTime(level) { this.peak = level; },
          exponentialRampToValueAtTime(level) { this.tail = level; }
        }
      };
      gains.push(node);
      return node;
    }
    createOscillator() {
      const source = {
        frequency:{}, connect() {}, disconnect() { this.disconnected = true; },
        start(t) { this.startTime = t; },
        stop(t) { this.endTime = t; this.cut = t === undefined; }
      };
      sources.push(source);
      return source;
    }
    createBufferSource() { return this.createOscillator(); }
    createBiquadFilter() { return {frequency:{},Q:{},connect() {}}; }
  }
  const audio = load('audio.js', 'Sfx', {window:{AudioContext}});
  audio.unlock();
  return {audio,sources,gains};
}

const highlights = ['peak','cross','borrow','rescue','streak'];
const cues = [...highlights,'three','four','fork','interrupt','chain','reroute','clear','crossing','resonate',
  'rare','reward','over','fuse','whiteClear','pick','black','white','error'];

function play(name, quick = false) {
  const {audio,sources,gains} = audioFixture();
  audio.play(name, quick);
  assert.ok(sources.length > 0, name);
  assert.ok(sources.every(s => Number.isFinite(s.startTime) && s.endTime > s.startTime), name);
  assert.equal(gains.length, sources.length + 1, name);
  const [bus,...voices] = gains;
  assert.ok(bus.gain.value > 0 && bus.gain.value <= .54, name);
  for (const {gain} of voices) {
    assert.ok(gain.peak > 0 && gain.peak <= .5, name);
    assert.ok(gain.tail > 0 && gain.tail < gain.peak, name);
  }
  return sources;
}

test('all cues schedule audible voices with finite lifetimes and fading gain', () => {
  for (const name of cues) play(name);
});

test('highlight motifs differ and land on the score reveal at both speeds', () => {
  const motifs = new Set();
  const span = voices => Math.max(...voices.map(s => s.startTime)) - voices[0].startTime;
  const pitches = voices => voices.map(s => s.frequency.value).filter(Number.isFinite);
  for (const name of highlights) {
    const normal = play(name), quick = play(name,true);
    assert.deepEqual(pitches(quick), pitches(normal), name);
    motifs.add(pitches(normal).join(','));
    assert.ok(Math.abs(span(normal) - .575) < .001, name);
    assert.ok(Math.abs(span(quick) - span(normal)/2) < .001, name);
  }
  assert.equal(motifs.size, highlights.length);
  assert.ok(span(play('chain')) > span(play('interrupt')));
});

test('mute cancels pending notes, disconnects the old bus and resumes with new audio', () => {
  const {audio,sources,gains} = audioFixture();
  audio.play('peak');
  const [finished,...pending] = sources;
  finished.onended();
  audio.set(false);
  assert.ok(finished.disconnected && !finished.cut);
  assert.ok(pending.length && pending.every(s => s.cut));
  const count = sources.length;
  audio.play('cross');
  assert.equal(sources.length, count);
  audio.set(true);
  audio.play('cross');
  assert.ok(sources.length > count && !sources.at(-1).cut);
  assert.ok(gains[0].disconnected);
});

test('audio remains optional on platforms without Web Audio', () => {
  const audio = load('audio.js', 'Sfx', {window:{}});
  audio.unlock();
  for (const name of cues) audio.play(name);
  audio.set(false);
  audio.unlock();
});

class Element {
  children = [];
  attrs = {};
  style = {setProperty:(key,value) => { this.style[key] = value; }};
  setAttribute(key,value) { this.attrs[key] = value; }
  append(child) { child.parent = this; this.children.push(child); }
  remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
  list() { return [this,...this.children.flatMap(child => child.list())]; }
}

function impactFixture() {
  const host = new Element(), sounds = [], timers = [];
  const document = {
    getElementById:id => id === 'effects' ? host : null,
    createElement:() => new Element(),
    createElementNS:() => new Element()
  };
  const impact = load('impact.js', 'Impact', {
    document,
    setTimeout:(run,ms) => timers.push({run,ms}),
    Sfx:{play:(name,quick) => sounds.push({name,quick})}
  });
  return {host,sounds,timers,impact};
}

const position = {from:[30,60],to:[16,60],lines:[[[30,60],[90,60]]]};
for (const kind of ['interrupted','redirected']) {
  test(kind + ' respects speed, motion preference and consecutive locks, then cleans up', () => {
    const lock = kind === 'interrupted';
    for (const quick of [false,true]) for (const reduce of [false,true]) {
      for (const chain of [undefined,2,3,'3<script>']) {
        const {host,sounds,timers,impact} = impactFixture();
        const ms = impact.show({...position,kind,quick,reduce,chain});
        const multiple = lock && Number.isSafeInteger(chain) && chain > 1;
        const name = !lock ? 'reroute' : multiple ? 'chain' : 'interrupt';
        assert.deepEqual(sounds,[{name,quick:quick || reduce}]);
        assert.equal(timers.length,1);
        assert.equal(timers[0].ms,ms);
        assert.ok(ms > 0 && ms <= (reduce ? 440 : quick ? 530 : 850));
        const nodes = host.list();
        const has = cls => nodes.some(n => n.attrs.class === cls);
        assert.equal(has('ward-knot'),multiple);
        assert.equal(has('break-ink'),lock && !reduce);
        assert.equal(has('reply-spark'),!lock && !reduce);
        assert.equal(has('reply-ring'),!lock);
        const banner = nodes.find(n => n.className?.includes('ward-banner'));
        if (lock) {
          const text = banner.innerHTML.replace(/<[^>]+>/g,'');
          assert.ok(text.includes(multiple ? '连续阻断 ×' + chain : '成功阻断'));
          assert.doesNotMatch(banner.innerHTML,/<script>/);
        } else assert.equal(banner,undefined);
        timers[0].run();
        assert.equal(host.children.length,0);
      }
    }
  });
}

test('ordinary replies and incomplete coordinates do not play cues or delay input', () => {
  const {impact,host,timers,sounds} = impactFixture();
  for (const kind of ['played','blocked','ended']) assert.equal(impact.show({...position,kind}),0);
  assert.equal(impact.show({kind:'redirected',from:[12,12]}),0);
  assert.equal(impact.show({kind:'interrupted',to:[12,12]}),0);
  assert.equal(host.children.length + timers.length + sounds.length,0);
});

test('highlight reveals individual multipliers in order and keeps a compact accessible alternative',()=>{
  const fx=load('highlights.js','Highlights',{document:{createElement:()=>({ ...new Element(),dataset:{},append:Element.prototype.append,setAttribute:Element.prototype.setAttribute })}});
  const black={i:3,lines:[[0,1,2,3,4]],returned:3,gold:true,borrowFactor:2,effects:[]};
  const points={tone:'peak',title:'一手千钧',base:250,multiplier:4,bonus:25,total:1025};
  for(const [quick,reduce,ms] of [[false,false,1250],[true,false,620],[false,true,500]]) {
    const host=new Element();
    assert.equal(fx.show({host,black,points,xy:i=>[10*i,25],quick,reduce}),ms);
    const band=host.children[0].children[0], sum=band.children[1];
    assert.deepEqual(sum.children.map(x=>x.textContent),['250',...(quick||reduce?['× 4']:['× 2','× 2']),'+ 25','回收 3 颗']);
    assert.equal(band.children[2].textContent,'+1,025');
    assert.equal(host.children[0].className.includes('animated'),!reduce);
  }
});
