// All cues run on the audio clock. No samples, downloads or timer callbacks.
const Sfx = (() => {
  let ctx, bus, noise, enabled = true;
  const active = new Set();

  function unlock() {
    if (!enabled) return;
    try {
      if (!ctx) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        if (!Audio) return;
        ctx = new Audio({ latencyHint: 'interactive' });
        noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.05), ctx.sampleRate);
        const samples = noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      }
      if (ctx.state !== 'running') ctx.resume()?.catch(() => {});
    } catch { /* Audio is optional in restricted browsers. */ }
  }

  function set(on) {
    enabled = !!on;
    if (enabled) return;
    // A fresh output on unmute prevents earlier arpeggios bleeding through.
    bus?.disconnect();
    bus = null;
    for (const source of active) {
      try { source.stop(); } catch { /* Already ended. */ }
    }
    active.clear();
  }

  function voice(start, hz, level, decay, hiss = false) {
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
      source.frequency.value = hz;
      source.connect(gain);
    }
    const attack = hiss ? 0.0005 : Math.min(0.004, decay * 0.027);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    gain.connect(bus);
    active.add(source);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      active.delete(source);
    };
    source.start(start);
    source.stop(start + decay + 0.002);
  }

  // Sharp stone contact, two short inharmonic resonances and the wooden board.
  function stone(t, pitch, level) {
    const p = pitch * (0.977 + Math.random() * 0.046);
    voice(t, 2750 * p, level * 0.55, 0.019, true);
    voice(t, 1420 * p, level * 0.27, 0.033);
    voice(t, 814 * p, level * 0.38, 0.05);
    voice(t + 0.001, 338 * p, level * 0.33, 0.092);
  }

  // Pentatonic plucks in D. Upper partials fade first, like a damped string.
  const melodies = {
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
    const hz = 440 * 2 ** ((note - 69) / 12);
    voice(t, hz, level, decay);
    voice(t, hz * 2.004, level * 0.41, decay * 0.55);
    voice(t, hz * 3.012, level * 0.22, decay * 0.22);
    voice(t, hz * 4, level * 0.28, 0.03, true);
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

  function play(name, quick = false) {
    if (!enabled || !ctx || ctx.state === 'closed') return;
    try {
      if (!bus) {
        bus = ctx.createGain();
        bus.gain.value = 0.54;
        bus.connect(ctx.destination);
      }
      const t = ctx.currentTime + 0.003;
      if (name === 'pick') return stone(t, 1.56, 0.18);
      if (name === 'black') return stone(t, 0.93, 0.75);
      if (name === 'white') return stone(t, 1.22, 0.56);
      const speed = quick ? .5 : 1;
      if (name==='three' || name==='four' || name==='fork') {
        const notes = {three:[66,69],four:[69,74,78],fork:[62,74,81]}[name];
        notes.forEach((n,i)=>pluck(t+(.025+i*.045)*speed,n,.055,.205*speed));
        return;
      }
      if (Object.hasOwn(highlights,name)) return highlight(t,name,speed);
      if (name === 'interrupt' || name === 'chain') {
        // A damped low string cuts off the forecast. A rising fifth gives
        // the turn back to black, distinct from the longer scoring cues.
        voice(t, 1390, 0.22, 0.038, true);
        voice(t, 146.83, 0.24, 0.18 * speed);
        voice(t + 0.055 * speed, 587.33, 0.15, 0.34 * speed);
        voice(t + 0.055 * speed, 1174.66, 0.049, 0.17 * speed);
        voice(t + 0.146 * speed, 880, 0.13, 0.59 * speed);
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
        voice(t, 220, 0.21, 0.13);
        voice(t + 0.066, 164.81, 0.18, 0.14);
        return;
      }
      if (!melodies[name]) return;
      const [interval, notes] = melodies[name];
      const level = name === 'whiteClear' ? 0.095 : 0.155;
      notes.forEach((note, i) => {
        const start = t + i * interval * speed;
        const decay = i === notes.length - 1 ? 0.98 : 0.59;
        pluck(start,note,level,decay * speed);
      });
    } catch { /* Keep gameplay available if audio is interrupted. */ }
  }
  return { unlock, play, set };
})();
