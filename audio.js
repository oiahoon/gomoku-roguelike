// Interactive sounds share one Web Audio clock with the score animation.
// Stream the longer soundtrack so it doesn't need a full decoded PCM buffer.
const Sfx = (() => {
  let ctx, bus, noise, pulse, enabled = true, visible = true;
  let music, musicBus, dip, duckOwner;
  let stage = 0, advance = false, library;
  let musicLevel = 50, effectsLevel = 80;
  const active = new Set();
  // A quadratic fader gives fine control at quiet listening levels.
  const musicGain = () => .28 * (musicLevel/100)**2;
  const effectsGain = () => .0054 * effectsLevel;

  function syncMusic() {
    if (!ctx || !enabled || !visible || !musicLevel) {
      if (!enabled || !visible || !musicLevel) library?.cancelPrime();
      music?.pause();
      return;
    }
    try {
      if (!music) {
        if (!window.Audio) return;
        // Local files can play directly, but media nodes may be blocked.
        if (window.location.protocol !== 'file:') {
          musicBus = ctx.createGain();
          dip = ctx.createGain();
          musicBus.gain.value = 0;
          musicBus.connect(dip);
          dip.connect(ctx.destination);
        }
        music = Soundtrack.createPlayer(ctx,musicBus,window,library);
      }
      if (musicBus) {
        const gain = musicBus.gain, now = ctx.currentTime;
        if (music.paused) gain.setValueAtTime(0,now);
        gain.setTargetAtTime(musicGain(),now,music.paused ? .18 : .025);
      }
      music.play(Soundtrack.forStage(stage),musicGain(),advance);
    } catch { /* A media failure must not disable game sounds. */ }
  }

  function setStage(value,canAdvance=false) {
    const track=Soundtrack.forStage(value);
    if(!ctx && visible && enabled && musicLevel && window.location?.protocol!=='file:') {
      library ??= Soundtrack.createLibrary(window);
      library.prime(track);
    }
    if (Soundtrack.forStage(stage)===track && canAdvance===advance) return;
    stage=value;
    advance=canAdvance;
    syncMusic();
  }

  // Dip under a whole phrase, never pump on each stone. A cancelled replay
  // can release only its own dip, even when the next one has already begun.
  function duck(seconds, owner) {
    if (!dip || (seconds && music?.paused)) return;
    duckOwner = owner;
    const now = ctx.currentTime;
    dip.gain.cancelScheduledValues(now);
    if (seconds) dip.gain.setTargetAtTime(.46,now,.035);
    dip.gain.setTargetAtTime(1,now+seconds,.23);
  }

  function unlock() {
    if (!enabled || !visible || !(musicLevel || effectsLevel)) return;
    try {
      if (!ctx) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        ctx = new Audio({ latencyHint: 'interactive' });
        noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.05), ctx.sampleRate);
        const samples = noise.getChannelData(0);
        // Short shift-register noise burst and a band-limited 25% pulse.
        let bits = 1;
        for (let i = 0; i < samples.length; i++) {
          bits = (bits >> 1) | (((bits ^ (bits >> 1)) & 1) << 14);
          samples[i] = bits & 1 ? 1 : -1;
        }
        if (ctx.createPeriodicWave) {
          const real = new Float32Array(13);
          for (let i=1; i<real.length; i++) real[i] = Math.sin(i*Math.PI/4)/i;
          pulse = ctx.createPeriodicWave(real,new Float32Array(real.length));
        }
      }
      if (ctx.state !== 'running') ctx.resume()?.catch(() => {});
      if (!music || music.paused) syncMusic();
    } catch { /* Audio is optional in restricted browsers. */ }
  }

  function stopEffects() {
    // A fresh output on unmute prevents earlier arpeggios bleeding through.
    bus?.disconnect();
    bus = null;
    for (const source of active) {
      try { source.stop(); } catch { /* Already ended. */ }
    }
    active.clear();
    duck(0);
  }

  function set(on) {
    enabled = !!on;
    if (!enabled) stopEffects();
    syncMusic();
  }

  function visibility(show) {
    visible = show;
    if (!visible) stopEffects();
    syncMusic();
  }

  function levels(bgm,fx) {
    const adjustMusic = musicLevel !== bgm;
    musicLevel = bgm;
    effectsLevel = fx;
    if (!effectsLevel) stopEffects();
    else if (bus) bus.gain.setTargetAtTime(effectsGain(),ctx.currentTime,.015);
    if (adjustMusic) syncMusic();
  }

  function output() {
    if (!bus) {
      bus = ctx.createGain();
      bus.gain.value = effectsGain();
      bus.connect(ctx.destination);
    }
    return bus;
  }

  function voice(start, hz, level, decay, wave = 'triangle', group, fromHz = hz) {
    const hiss = wave === 'noise';
    const source = hiss ? ctx.createBufferSource() : ctx.createOscillator();
    const gain = ctx.createGain();
    if (hiss) {
      source.buffer = noise;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = hz;
      filter.Q.value = 0.85;
      source.connect(filter);
      filter.connect(gain);
    } else {
      if (wave === 'pulse' && pulse) source.setPeriodicWave(pulse);
      else source.type = wave === 'pulse' ? 'square' : wave;
      source.frequency.value = hz;
      if (fromHz !== hz && source.frequency.exponentialRampToValueAtTime) {
        source.frequency.setValueAtTime(fromHz,start);
        source.frequency.exponentialRampToValueAtTime(hz,start+Math.min(.055,decay*.22));
      }
      source.connect(gain);
    }
    const attack = hiss ? 0.0005 : Math.min(0.004, decay * 0.027);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    gain.connect(group ? group.out : bus);
    active.add(source);
    group?.voices.add(source);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      active.delete(source);
      if (group && group.voices.delete(source) && !group.voices.size) group.out.disconnect();
    };
    source.start(start);
    source.stop(start + decay + 0.002);
  }

  const hzFor = note => 440 * 2 ** ((note - 69) / 12);

  // A short chip pulse carries the contact on phone speakers. On black,
  // the wood settles into low D. White answers on A with a lighter chime.
  function stone(t, white) {
    const hz = hzFor(white ? 69 : 62);
    voice(t,white ? 3600 : 2050,.24,.022,'noise');
    voice(t,hz*2,.20,.040,'pulse');
    voice(t+.003,hz,white ? .28 : .35,white ? .106 : .135,'triangle',null,white ? hz : hz*1.14);
    if (white) voice(t+.004,hz*4,.098,.082,'triangle');
    else voice(t+.005,hz*.5,.20,.124,'triangle');
  }

  // Chip arpeggios share the soundtrack's D pentatonic scale.
  const melodies = {
    start:      [.086, [57,62,69]],
    undo:       [.063, [74,69,62]],
    clear:      [0.087, [62, 66, 69, 74]],
    fuse:       [0.055, [74, 69, 74, 81]],
    crossing:   [0.085, [57, 62, 66, 69, 74, 78, 81, 86]],
    rare:       [0.075, [62, 69, 74, 78, 81, 86, 88, 90]],
    resonate:   [0.077, [62, 69, 74, 78, 81]],
    whiteClear: [0.080, [71, 69, 64]],
    reward:     [0.105, [69, 74, 78]],
    over:       [0.158, [69, 66, 64, 57, 62]]
  };

  function pluck(t, note, level, decay) {
    const hz = hzFor(note);
    voice(t,hz,level,decay*.84,'pulse');
    voice(t,hz/2,level*.88,decay,'triangle');
    voice(t,hz*2,level*.25,Math.min(.12,decay*.4),'square');
  }

  // The last pluck coincides with the final score at 46% of the animation.
  // Cross alternates two registers, rescue turns a falling phrase upward.
  const highlights = {
    peak:   [[0,50],[95,62],[171,69],[238,74],[298,78],[345,81],[385,86],[575,86]],
    cross:  [[0,62],[78,74],[174,66],[252,78],[346,69],[424,81],[575,86]],
    rescue: [[0,66],[110,64],[211,59],[318,62],[412,69],[489,71],[575,74]],
    borrow: [[0,66],[90,69],[182,71],[280,74],[398,78],[575,81]],
    streak: [[0,66],[84,69],[198,74],[285,81],[395,86],[575,90]]
  };
  function highlight(t, name, speed) {
    const notes = highlights[name];
    notes.forEach(([ms,note],i) => {
      const end = i === notes.length - 1;
      const at = t + ms * .001 * speed;
      const level = end ? .145 : .089 + .03 * i / notes.length;
      pluck(at, note, level, (end ? .71 : .44) * speed);
      if (end && name === 'peak') {
        // The pause after the ascent makes room for a low D and a soft fifth.
        voice(at,146.83,.18,.52 * speed);
        voice(at,440,.08,.62 * speed);
      }
    });
  }

  // D major pentatonic. Longer lines start lower to leave room for the
  // multipliers. Each ending has a different upper voice or bass interval.
  const scale = [50,52,54,57,59,62,64,66,69,71,74,76,78,81,83,86];
  const climb = [69,71,74,76,78,81,83,86,88,90,93];
  const endings = {
    clear:[74,57], peak:[86,50,69], cross:[81,57,66],
    rescue:[74,59,66], borrow:[81,62,69], streak:[83,59,66]
  };
  const priority = {return:0,stone:1,add:2,skill:3,bonus:3,multiply:4,final:5};
  const silent = () => {};

  // The board supplies actual reveal times in ms, including speed changes.
  // Keep the stronger accent when two fast reveals would sound like one.
  function sequence(cues) {
    if (!enabled || !visible || !effectsLevel || ctx?.state !== 'running' || !Array.isArray(cues)) return silent;
    const events = [];
    for (const cue of cues.filter(c => c && Object.hasOwn(priority,c.kind) &&
        Number.isFinite(c.at) && c.at >= 0).sort((a,b)=>a.at-b.at)) {
      const last = events.at(-1);
      if (!last || cue.at-last.at >= 22 || (cue.paced && cue.at>last.at)) events.push(cue);
      else if (priority[cue.kind] > priority[last.kind]) events[events.length-1] = cue;
    }
    if (!events.length) return silent;
    let group;
    function cancel() {
      if (!group || group.cancelled || !group.voices.size) return;
      group.cancelled = true;
      if (duckOwner === group) duck(0);
      // Silence only this run. The white reply or the next demo may already
      // be playing through the shared output when a replay is interrupted.
      const now = ctx.currentTime;
      try {
        group.out.gain.setValueAtTime(1,now);
        group.out.gain.linearRampToValueAtTime(0,now+.006);
      } catch { /* The context can close during a replay. */ }
      for (const source of group.voices) {
        if (active.has(source)) try { source.stop(now+.008); } catch { /* Ended. */ }
      }
    }
    try {
      const start = ctx.currentTime + .003;
      const count = events.filter(c=>c.kind==='stone').length;
      let pitch = count<=5 ? 5 : count<=10 ? 3 : 0;
      let adds = 0, powers = 0, returns = 0, support = 0;
      group = {out:ctx.createGain(),voices:new Set()};
      group.out.connect(output());
      duck(events.at(-1).at*.001+.16,group);
      for (const [i,c] of events.entries()) {
        const t = start + c.at * .001;
        const gap = ((events[i+1]?.at ?? c.at+90)-c.at)*.001;
        // Save the last fifth of the dynamic range for an in-run record.
        // Keep rapid hits separate even at the top of the crescendo.
        const drive = .8*(c.heat ?? 0) + (c.best ? .2 : 0);
        const ring = Math.min(.29+.1*drive,3*gap);
        // Carry one rising phrase across flat points, multipliers and duets.
        const step = c.chain == null ? null : climb[Math.min(c.chain,climb.length-1)];
        // Let the lower octave grow into the lead without adding voices.
        const note = (midi,level,decay,harmonic=.34,delay=0) => {
          const hz = hzFor(midi);
          if (!harmonic) return voice(t+delay,hz,level,decay,'triangle',group);
          voice(t+delay,hz,level*(1+.18*drive),decay,'pulse',group);
          voice(t+delay,hz/2,level*(harmonic+.48*drive),decay*(.75+.25*drive),'triangle',group);
        };
        if(c.ignite) {
          // Split from middle D in opposite directions on the crossing beat.
          // The rising pulse carries the impact on small speakers.
          voice(t,hzFor(38),.18,.34,'triangle',group,hzFor(62));
          voice(t+Math.min(.016,gap/4),hzFor(81),.12,.24,'pulse',group,hzFor(62));
        }
        switch(c.kind) {
          case 'stone':
            note(scale[pitch],.081+.003*pitch,ring);
            if (++pitch>12) pitch=8;
            break;
          case 'add':
            note(step ?? scale[Math.min(13,Math.max(10,pitch)+adds++)],.115,ring,.48);
            break;
          case 'multiply':
            note(step ?? (c.rank ? [78,81,83,86][c.rank-1] : scale[Math.min(14,Math.max(12,pitch+adds)+powers++)]),.134,ring,.5);
            note(c.rank ? [50,54,57,62][c.rank-1] : c.value>=3 ? 50 : 57,.145,ring,0);
            break;
          case 'skill':
            note(step ?? scale[10+support++%5],.127,ring,.55);
            note(62,.078,ring,0);
            break;
          case 'bonus':
            note(step ?? (c.pair ? [81,86,88,90][c.pair-1] : ({trace:88,spirit:85,omen:90})[c.tag]||83),.135,ring);
            if(c.tag==='trace' || c.tag==='duet') note(c.tag==='trace'?64:c.pair>1?78:74,.1,ring,0);
            break;
          case 'final': {
            const [top,bass,fifth] = Object.hasOwn(endings,c.tone) ? endings[c.tone] : endings.clear;
            if(c.gather!=null) note(45,.15,.12*c.speed,0,(c.gather-c.at)*.001);
            note(top,.15,.54+.18*drive);
            note(bass,.17+.009*drive,.45+.1*drive,0);
            if (fifth) note(fifth,.082,.39,0);
            // A short answer between the downbeat and the first landing.
            // Use the same playback rate as the visible burst.
            if(c.accent) {
              note(57,.11,.19,.32);
              note(81,.082,.21,.24,.064*c.speed);
              if(c.accent>=2) note(86,.09,.28,.26,.124*c.speed);
              if(c.best || c.accent===3) {
                // Double the root on impact, then drop one octave underneath.
                voice(t,hzFor(38),.18,.46,'triangle',group,hzFor(50));
                note(c.best?93:90,c.best ? .095 : .074,.33,.21,.158*c.speed);
              }
            }
            break;
          }
          case 'return':
            note(scale[7+returns++%9],.093,Math.min(.15,ring),.38);
            break;
        }
      }
      return cancel;
    } catch {
      cancel();
      return silent;
    }
  }

  function play(name, quick = false) {
    if (!enabled || !visible || !effectsLevel || !ctx || ctx.state === 'closed') return;
    try {
      output();
      const t = ctx.currentTime + 0.003;
      if (name === 'pick') {
        voice(t,880,.135,.085,'pulse');
        voice(t+.023,1174.66,.09,.095,'triangle');
        return;
      }
      if (name === 'black' || name === 'white') return stone(t,name==='white');
      const speed = quick ? .5 : 1;
      if (name==='three' || name==='four' || name==='fork') {
        const notes = {three:[66,69],four:[69,74,78],fork:[62,74,81]}[name];
        notes.forEach((n,i)=>pluck(t+(.025+i*.045)*speed,n,.055,.205*speed));
        return;
      }
      if (Object.hasOwn(highlights,name)) {
        duck(.74*speed);
        return highlight(t,name,speed);
      }
      if (name === 'interrupt' || name === 'chain') {
        duck((name==='chain' ? .52 : .32)*speed);
        // A damped low string cuts off the forecast. A rising fifth gives
        // the turn back to black, distinct from the longer scoring cues.
        voice(t, 1390, 0.22, 0.038, 'noise');
        voice(t, 146.83, 0.24, 0.18 * speed);
        voice(t + 0.055 * speed, 587.33, 0.15, 0.34 * speed,'pulse');
        voice(t + 0.055 * speed, 1174.66, 0.049, 0.17 * speed);
        voice(t + 0.146 * speed, 880, 0.13, 0.59 * speed,'pulse');
        voice(t + 0.146 * speed, 1760, 0.042, 0.22 * speed);
        if (name === 'chain') {
          pluck(t + .225 * speed,83,.10,.35 * speed);
          pluck(t + .322 * speed,86,.13,.52 * speed);
        }
        return;
      }
      if (name === 'reroute') {
        // A quiet descending response, layered under the regular white click.
        voice(t + 0.015 * speed, 739.99, 0.064, 0.16 * speed);
        voice(t + 0.091 * speed, 493.88, 0.063, 0.22 * speed);
        return;
      }
      if (name === 'error') {
        voice(t, 220, 0.125, 0.13,'square');
        voice(t + 0.066, 164.81, 0.13, 0.14,'square');
        return;
      }
      if (!Object.hasOwn(melodies,name)) return;
      const [interval, notes] = melodies[name];
      const short = name==='undo' || name==='start';
      if (!short) duck((name==='over' ? 1.12 : .74)*speed);
      const level = short ? .13 : name==='whiteClear' ? .105 : .155;
      notes.forEach((note, i) => {
        const start = t + i * interval * speed;
        const decay = short ? .23 : i === notes.length - 1 ? .98 : .59;
        pluck(start,note,level,decay * speed);
      });
    } catch { /* Keep gameplay available if audio is interrupted. */ }
  }
  return { unlock, play, set, sequence, levels, visibility, setStage, retryMusic:syncMusic };
})();
