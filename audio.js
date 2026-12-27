// Interactive sounds share one Web Audio clock with the score animation.
// Stream the longer soundtrack so it doesn't need a full decoded PCM buffer.
const Sfx = (() => {
  let ctx, bus, noise, pulse, contact, grain, enabled = true, visible = true;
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
  function duck(seconds, owner, gather) {
    if (!dip || (seconds && music?.paused)) return;
    duckOwner = owner;
    const now = ctx.currentTime;
    dip.gain.cancelScheduledValues(now);
    if (seconds) dip.gain.setTargetAtTime(.46,now,.035);
    if (gather!=null) dip.gain.setTargetAtTime(.11,now+gather,.028);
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

  // Reuse the same small strike for placement, counting and the aftermath
  // of an impact. The high stone modes die off before the board resonance.
  function strikeBuffer() {
    const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.067),ctx.sampleRate);
    const data=buffer.getChannelData(0),grit=noise.getChannelData(0);
    for(let i=1;i<data.length;i++) {
      const t=i/ctx.sampleRate, a=t*2*Math.PI;
      data[i]=(.36*Math.sin(2510*a)+.18*grit[i%grit.length])*Math.exp(-478*t)
        +.33*Math.sin(1282*a)*Math.exp(-188*t)+.25*Math.sin(568*a)*Math.exp(-108*t);
    }
    return buffer;
  }

  // A 50 ms chip loop has an audible buzz under a long wave or wing sweep.
  // Share one non-repeating bed and read different windows for either side.
  const grainSeconds=1.8;
  function grainBuffer() {
    const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*grainSeconds),ctx.sampleRate);
    const samples=buffer.getChannelData(0);
    let state=23,rumble=0;
    for(let i=0;i<samples.length;i++) {
      state^=state<<13;state^=state>>>17;state^=state<<5;
      const white=state/2147483648;
      rumble=rumble*.96+.04*white;
      samples[i]=white*.82+rumble*1.67;
    }
    return buffer;
  }

  // Quantise only the stereo position. The centre and mono path keep
  // their direct connection, and all sends remain behind the skip fader.
  function channel(group,x) {
    if(!group || !Number.isFinite(x) || !ctx.createStereoPanner)return;
    const column=Math.round(16*Math.min(1,Math.max(0,x)))-8;
    if(!column)return;
    group.sends??=new Map();
    if(!group.sends.has(column)) {
      const send=ctx.createStereoPanner();
      send.pan.value=column*.08;
      send.connect(group.out);
      group.sends.set(column,send);
    }
    return group.sends.get(column);
  }

  function voice(start, hz, level, decay, wave = 'triangle', group, fromHz = hz, swell = 0, x=group?.x) {
    const air=wave==='air', tap=wave==='tap', hiss=wave==='noise' || air;
    const source = hiss || tap ? ctx.createBufferSource() : ctx.createOscillator();
    const gain = ctx.createGain();
    const send=channel(group,x);
    if(send)level*=Math.SQRT2; // mono to equal-power stereo
    let pitch,offset=0;
    if(tap) {
      source.buffer=(contact??=strikeBuffer());
      if(source.playbackRate)source.playbackRate.value=hz;
      source.connect(gain);
    } else if (hiss) {
      if(air) {
        source.buffer=(grain??=grainBuffer());
        offset=(group.voices.size*.213)%Math.max(.01,grainSeconds-decay);
      } else {
        source.buffer = noise;
        if (swell) source.loop = true;
      }
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      pitch = filter.frequency;
      filter.Q.value = air ? .64 : .85;
      source.connect(filter);
      filter.connect(gain);
    } else {
      if (wave === 'pulse' && pulse) source.setPeriodicWave(pulse);
      else source.type = wave === 'pulse' ? 'square' : wave;
      pitch = source.frequency;
      source.connect(gain);
    }
    if(pitch)pitch.value = hz;
    if (fromHz !== hz && pitch?.exponentialRampToValueAtTime) {
      pitch.setValueAtTime(fromHz,start);
      pitch.exponentialRampToValueAtTime(hz,start+(air ? decay*.73 : swell || Math.min(.055,decay*.22)));
    }
    const attack = swell || (tap ? .00018 : hiss ? .0005 : Math.min(.004,decay*.027));
    // A source may round down to the sample just before its first gain
    // event. Never let simultaneous edge contacts leak a unity-gain click.
    gain.gain.value = 0;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(level, start + attack);
    if(air || tap)gain.gain.exponentialRampToValueAtTime(level*(tap ? .77 : .30),start+attack+(decay-attack)*.59);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + decay);
    gain.connect(send || group?.out || bus);
    active.add(source);
    group?.voices.add(source);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      active.delete(source);
      if (group && group.voices.delete(source) && !group.voices.size) {
        group.sends?.forEach(send=>send.disconnect());
        group.out.disconnect();
      }
    };
    if(offset)source.start(start,offset);
    else source.start(start);
    source.stop(start + decay + 0.002);
  }

  const hzFor = note => 440 * 2 ** ((note - 69) / 12);

  // A short chip pulse carries the contact on phone speakers. On black,
  // the wood settles into low D. White answers on A with a lighter chime.
  function stone(t, white, point) {
    const [x,y=.5]=point || [];
    const group=Number.isFinite(x)?mix(x):undefined;
    const hz = hzFor(white ? 69 : 62);
    voice(t,(white ? 1.36 : .97)+(.5-y)*.28,.422,.059,'tap',group);
    voice(t,hz*2,.16,.040,'pulse',group);
    voice(t+.003,hz,white ? .28 : .35,white ? .106 : .135,'triangle',group,white ? hz : hz*1.14);
    if (white) voice(t+.004,hz*4,.098,.082,'triangle',group);
    else voice(t+.005,hz*.5,.20,.124,'triangle',group);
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

  // Follow actual paid intersections, including a crossing counted twice.
  // Let the chip note carry the points and use depth only for the tap.
  function touch(t,group,point,gap) {
    group.x=point?.[0];
    if(!point)return;
    const depth=point[1]-.5;
    const speed=1.07-depth*.39;
    voice(t,speed,(.211+depth*.047)*Math.min(1,gap/.055),.054,'tap',group);
  }

  // A record crossing splits outward from D, whatever the final motif.
  function ignite(t,gap,group) {
    voice(t,hzFor(38),.18,.34,'triangle',group,hzFor(62));
    voice(t+Math.min(.016,gap/4),hzFor(81),.12,.24,'pulse',group,hzFor(62));
  }

  // Reuse the short noise buffer for the brush sweeps. Only the downbeat
  // gets a sustained chord. Dense runs use shorter, lighter transients.
  function flourish(events,start,group,final,show) {
    const epic=final.route==='epic', river=final.route==='rescue';
    const material=show?.grade===4 && show.id;
    const run=river ? [71,69,66,64,62,59,57,54,52,50] :
      epic ? [50,54,57,59,62,64,66,69,71,74] : [62,66,69,71,74,76,78,81];
    const steps=river ? [62,66,71,74,76,78,81,83,86,88,90] : [66,69,74,78,81,86,88,90,93,95,98];
    const drops=river ? [64,66,69,71,74,78,81,83,86,88] : [69,74,78,81,83,86,88,90];
    const last=events.at(-1);
    const strong=final.accent===3;
    const speed=final.speed || 1;
    const note=(t,n,v,len,wave='triangle',from=n,swell=0)=>
      voice(t,hzFor(n),v,len,wave,group,hzFor(from),swell);
    function hit(t,n,v=1,len=.48,wave='pulse') {
      note(t,n,.153*v,len,wave,n+.4);
      note(t+.002,n-12,.12*v,len*1.2);
      note(t+.009,n+12,.048*v,len*.45,'sine');
    }
    function bell(t,n,v,shimmer=true) {
      note(t,n,.145*v,1.12,'sine');
      note(t+.003,n,.078*v,.19,'pulse');
      if(shimmer) note(t+.04,n+12.04,.042*v,.82,'sine',n+12.04,.062);
    }
    function drum(t,n,v) {
      voice(t,1550,.155*v,.041,'noise',group);
      note(t,n,.44*v,.60,'sine',n+25);
      note(t+.004,n+12,.23*v,.40,'triangle',n+22);
    }
    function rescue(t) {
      drum(t,50,.80);
      hit(t,74,1.16,.84);
      note(t+.019,66,.17,1.26);
      note(t+.04,62,.15,1.35,'triangle',62,.074);
      note(t+.098,69,.105,1.28,'sine',69,.13);
      hit(t+.153,78,1.12,.89);
      note(t+.153,50,.24,.55,'sine',74);
      bell(t+.287,86,.93);
    }
    function burst(t) {
      // Leave a brief pocket of silence between the pull and the impact.
      if (final.gather!=null && final.at-final.gather>=40) {
        const pull=start+final.gather*.001, len=(t-pull)*.68;
        note(pull,45,.115,len,'triangle',69,len*.76);
        voice(pull+.002,epic?3250:2200,material ? .023 : epic ? .142 : .094,len,'noise',group,420,len*.78);
      }
      if (epic) {
        // The low drum has a doubled octave for small speakers. Open the
        // chord a second time as the wings reach their widest point.
        const power=(.8+.2*(final.heat || 0)+(strong ? .15 : 0))*(material ? .83 : 1);
        drum(t,38,power*(material ? .74 : 1));
        hit(t,74,(material==='tide' ? .83 : 1.27)*power,.82);
        note(t+.009,57,.15*power,1.2);
        note(t+.017,50,.245*power,1.13,'triangle',59);
        note(t+.034,62,.19*power,1.35);
        const brush=power*(material ? .11 : 1);
        voice(t+.017,4100,.2*brush,.88,'noise',group,1700,.043);
        voice(t+.058,680,.36*brush,1.13,'noise',group,3450,.127);
        bell(t+.052,81,power,false);
        bell(t+.091,86,power,false);
        const open=t+.18*speed;
        if (strong || final.best) {
          note(open,50,.25,1.16,'triangle',62);
          note(open+.09,62,.17,1.52,'sine',62,.18);
          note(open+.18,74,.108,1.52,'sine',74,.19);
          for(const [j,n] of [final.best?93:90,86,81].entries())
            note(open+j*.062,n,.104,.64,'sine');
        }
      } else if (river) {
        if (last.kind!=='return') return rescue(t);
        note(t,47,.21,.77,'triangle',59);
        hit(t,71,.88);
        voice(t+.02,2250,.102,.61,'noise',group,600,.197);
      } else {
        const rock=material==='guard',glass=material==='star';
        drum(t,50,glass ? .25 : rock ? .48 : .56);
        hit(t,74,rock ? .71 : 1,.85,glass ? 'sine' : 'pulse');
        note(t+.008,69,.117,1.36,'triangle',69,.064);
        note(t+.025,74,.112,1.30,'sine',74,.102);
        for (const [j,n] of [81,86,90,86,93].entries())
          note(t+.013+[0,.076,.154,.299,.39][j]*speed,n,(.16-.025*j)*(rock ? .36 : 1),.94,'sine');
      }
    }
    let k=0,returns=0,powers=0,opening=0;
    for(const [i,e] of events.entries()) {
      const t=start+e.at*.001;
      const gap=((events[i+1]?.at ?? e.at+250)-e.at)*.001;
      if(e.kind==='stone')touch(t,group,show?.points?.[k],gap);
      else group.x=undefined;
      if(e.ignite) ignite(t,gap,group);
      if(e.kind==='stone') {
        const n=run[k%run.length], v=.095+Math.min(k,9)*.005;
        k++;
        note(t,n,v,Math.min(.23,gap*2.7),'pulse');
        note(t+.001,n-12,v*.92,Math.min(.32,gap*3));
        if(events[i+1]?.kind!=='stone') bell(t+.009,n+12,.4);
      } else if(e.kind==='final') {
        burst(t);
      } else if(e.kind==='return') {
        const n=drops[returns%drops.length], v=river ? .76+Math.min(returns,6)*.085:.62;
        returns++;
        note(t,n,.175*v,Math.min(.235,3*gap),'sine',n-(river?7:3));
        note(t+.003,n-12,.086*v,Math.min(.17,2*gap),'pulse');
        if (e===last) {
          if (river) rescue(t);
          else note(t+.011,74,.08,.93);
        }
      } else {
        const n=e.chain==null?climb[opening++ % climb.length]:steps[Math.min(e.chain,steps.length-1)];
        const v=1+.16*(e.heat || 0);
        hit(t,n,v,Math.min(.48,2.7*gap));
        if (epic && e.kind==='multiply') {
          const j=Math.min(powers++,3);
          drum(t,[50,47,45,42][j],.35+.09*j);
          note(t+.051,[78,81,86,90][j],.081,.29,'sine');
        } else if (epic && e.tag==='duet') {
          note(t,50,.23,.42,'sine',74);
        } else if (!epic && !river && e.tag==='duet') {
          note(t+.01,81,.113,.49,'pulse',83);
          note(t+.036,62,.16,.66);
          bell(t+.055,86,.76);
        } else if (e.skill==='edgewise' || e.skill==='slant') {
          const edge=e.skill==='edgewise';
          bell(t+.016,edge?74:81,.97);
          bell(t+.11,edge?81:74,.6);
        } else if (river) note(t+.069,n+12,.119,.48,'sine');
      }
    }
  }

  function mix(x) {
    const out=ctx.createGain();
    out.connect(output());
    return {out,x,voices:new Set()};
  }

  // Both score and crossing cues have a single clock and an isolated output.
  function phrase(schedule) {
    if (!enabled || !visible || !effectsLevel || ctx?.state !== 'running') return silent;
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
      group = mix();
      schedule(start,group);
      return cancel;
    } catch {
      cancel();
      return silent;
    }
  }

  // The approach and withdrawal occupy the same fractions of the available
  // board time as Pageant. Keep each individual contact short in slow play.
  function element(start,group,show,events) {
    const {id,climax,speed=1,origin=[.5,.5],lines=[],lead=800,release=600,tail=800}=show;
    const [x,y]=origin,hit=start+climax*.001;
    const rise=lead*.001,fall=release*.001,settle=tail*.001;
    const line=lines[0] || [],left=line[0]?.[0] ?? .1,right=line.at(-1)?.[0] ?? .9;
    const fx=(offset,from,to,gain,span,attack,type='air',at=x)=>{
      const t=Math.max(start,hit+speed*offset);
      const stretch=type==='air'?Math.min(speed,1.5):1;
      voice(t,to,gain,span*stretch,type,group,from,attack*stretch,at);
    };
    const chip=(offset,rate,gain,at)=>fx(offset,rate,rate,gain,.065,0,'tap',at);
    // The paid rays cross the edge at different times. Normalise the
    // knock across coincident contacts on symmetric or four-line clears.
    const echoes=show.echoes || [];
    const volume=(show.grade===4 ? .185 : .118)/Math.max(1,echoes.length);
    for(const {x:edge,ms} of echoes) {
      chip(ms*.001,id==='guard' ? .48 : 1.12,volume,edge);
    }
    if(show.grade!==4)return;
    switch(id) {
      case 'tide': {
        const side=left>right || x>.68 ? .85 : .15;
        fx(-rise,330,1840,.125,rise*.78,rise*.35,'air',side);
        fx(-rise*.64,191,81,.129,.65,.24,'triangle',1-side);
        fx(-rise*.46,2210,340,.204,rise*.43,rise*.19,'air',1-side);
        fx(0,166,55,.29,.68,.048,'sine');
        fx(.007,2110,6100,.292,.26,.022);
        fx(.018,890,248,.29,.51,.086);
        // The rush reaches the closer rail first. Leave space between the
        // two banks for the quick, ascending returns to the hand.
        for(const bank of [0,1]) {
          const reach=settle*(.07+.24*Math.abs(bank-x));
          fx(reach,2750,490,.25,.56,.068,'air',bank);
          fx(reach+settle*.27,680,2410,.13,.34,.057,'air',bank*.6+x*.4);
          for(const [i,p] of [920,477,1360,725].entries()) {
            const f=p*(bank ? 1.23 : .87);
            fx(reach+(.015*bank+.056*i)*settle,f*.64,f,.136-i*.019,.14,.014,'sine',bank);
          }
        }
        break;
      }
      case 'gold': {
        const paid=show.points?.length ? show.points : line.length ? line : [origin];
        for(const [i,offset] of [-.91,-.79,-.68,-.65,-.49,-.34,-.31,-.23,.13,.21,.42,.46,.7].entries()) {
          const [px,py]=paid[i%paid.length];
          const at=offset*(offset<0 ? rise : fall);
          fx(at,1120+py*2140,5400,.171,.037,.001,'air',px);
          if(i%3===1)chip(at,1.63+py,.136,px);
        }
        fx(-rise*.82,390,200,.229,rise*.81,rise*.54);
        fx(-rise*.1625,153,71,.124,.51,rise*.14,'triangle');
        // Two distinct wing openings at atlas poses 14 and 26.
        for(const [i,beat] of [0,fall*12/21].entries()) {
          const force=i ? .81 : 1;
          fx(beat,173,69,.25*force,.48,.041,'triangle');
          fx(beat,249,1220,.39*force,.45,.054);
          for(const edge of [0,1])fx(beat+.059,1590,410,.192*force,.44,.053,'air',edge);
        }
        break;
      }
      case 'wood':
        // Creak at the root and one light seed per actual return, including
        // the final bloom. A long rescue does not add phantom landings.
        fx(-rise*.93,226,172,.048,rise*.72,rise*.42,'triangle');
        fx(-rise*.73,630,2750,.091,rise*.68,rise*.45);
        for(const e of events)if(e.kind==='return') {
          const bud=show.buds?.[e.index] ?? x;
          chip((e.at-climax)/(1000*speed),1.26+.56*(bud-.5),.134,bud);
        }
        fx(.014,1690,1750,.086,.48,.044,'sine');
        for(const bank of [0,1])fx(.052+bank*fall*.18,3200,960,.113,fall*.84,.11,'air',bank);
        break;
      case 'guard':
        fx(-rise,130,480,.204,rise*.91,rise*.45);
        fx(-rise*.32,1070,165,.218,rise*.27,rise*.13);
        fx(0,156,54,.364,.75,.041,'triangle');
        chip(0,.53,.46,x);
        fx(.006,890,130,.41,.58,.023);
        fx(.052,95,52,.087,.54,.16,'triangle');
        for(const [i,p] of [.065,.13,.24,.29,.46,.57,.73,.84].entries()) {
          const at=i%2?left:right;
          chip(fall*p,.39+.108*(i*3%5)+.12*y,.331-i*.031,x+(at-x)*p);
        }
        break;
      case 'star': {
        fx(-rise*.79,1110,1175,.032,rise*.85,rise*.73,'sine',left);
        fx(-rise*.35,730,5400,.081,rise*.34,rise*.23,'air',right);
        fx(.042,3700,490,.089,fall,.12);
        fx(0,4230,4260,.064,.64,.012,'sine');
        fx(.013,2342,2350,.072,.89,.014,'sine',right);
        // Closely spaced partials sweep around the mapped stars. The
        // contact stays at the winning point while the halo opens.
        const paid=show.points?.length ? show.points : [origin];
        const center=paid.reduce((s,p)=>s+p[0],0)/paid.length;
        for(let i=0;i<7;i++) {
          const pos=center+.35*Math.cos(i*2*Math.PI/7+16*.093);
          const hz=1175+(i%2?1:-1)*(i+2)*1.5;
          fx((i-3)*rise*.103,hz*.998,hz,i===3 ? .12 : .053,.67,.012,'sine',i===3 ? x : pos);
        }
        break;
      }
    }
  }

  // The board supplies actual reveal times in ms, including speed changes.
  // Keep the stronger accent when two fast reveals would sound like one.
  function sequence(cues,show) {
    if (!Array.isArray(cues)) return silent;
    const events = [];
    for (const cue of cues.filter(c => c && Object.hasOwn(priority,c.kind) &&
        Number.isFinite(c.at) && c.at >= 0).sort((a,b)=>a.at-b.at)) {
      const last = events.at(-1);
      if (!last || cue.at-last.at >= 22 || (cue.paced && cue.at>last.at)) events.push(cue);
      else if (priority[cue.kind] > priority[last.kind]) events[events.length-1] = cue;
    }
    if (!events.length) return silent;
    return phrase((start,group)=>{
      if(show?.grade>=3)element(start,group,show,events);
      const count = events.filter(c=>c.kind==='stone').length;
      let pitch = count<=5 ? 5 : count<=10 ? 3 : 0;
      let adds = 0, powers = 0, returns = 0, support = 0, stones=0;
      const final=events.find(e=>e.kind==='final');
      if (['duet','rescue','epic'].includes(final?.route)) {
        duck(events.at(-1).at*.001+.32,group,final.gather==null?undefined:final.gather*.001);
        return flourish(events,start,group,final,show);
      }
      duck(events.at(-1).at*.001+.16,group);
      for (const [i,c] of events.entries()) {
        const t = start + c.at * .001;
        const gap = ((events[i+1]?.at ?? c.at+90)-c.at)*.001;
        if(c.kind==='stone')touch(t,group,show?.points?.[stones++],gap);
        else group.x=undefined;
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
        if(c.ignite) ignite(t,gap,group);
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
    });
  }

  function crossing({stage,count=0,edge,last,reduced,quick,manual}={}) {
    return phrase((start,group)=>{
      const rate = quick ? 650/1150 : 1;
      const note = (ms,n,level,len,wave='triangle',from=n) =>
        voice(start+ms*.001*rate,hzFor(n),level,len*rate,wave,group,hzFor(from));
      if (reduced) {
        note(0,74,.092,.29);
        note(0,81,.041,.115,'pulse');
        return;
      }
      const endless = last && stage>=5;
      duck((manual ? .65 : edge || endless ? 1.05 : .72)*rate,group);
      // A quiet open fifth leaves space for the incoming landscape music.
      note(0,62,.128,.61);
      note(0,74,.077,.15,'pulse');
      note(142,69,.092,.49);
      note(142,81,.067,.35,'sine');

      // One chip attack and one rounded drop for each visible arrival.
      // Older saves and Land can grant more than the usual four.
      const drops = [62,64,66,69,71,74,78,81,86];
      const total = Number.isSafeInteger(count) ? Math.min(count,drops.length) : 0;
      for(let i=0;i<total;i++) {
        const at = 360+270*i/Math.max(1,total-1);
        const n = drops[drops.length-total+i];
        note(at,n-12,.085,.116,'pulse');
        note(at,n,.16,i===total-1 ? .41 : .196,'sine',n-4);
      }
      if (!edge && !endless) return;
      // Let the brush lift before the frame clicks shut. A last-stone
      // crossing opens the same beat into a low drum and suspended bell.
      voice(start+(manual ? .213 : .713)*rate,2450,endless ? .108 : .067,.191*rate,'noise',group,560,.139*rate);
      const click = manual ? 450 : 950;
      const hit = start+click*.001*rate;
      voice(hit,1820,.136,.032,'noise',group);
      note(click,50,endless ? .32 : .155,.45,'triangle',endless?74:59);
      note(click,74,.118,.309,'pulse');
      if (endless) {
        note(950,38,.289,.56,'sine',62);
        note(950,62,.17,.96);
        note(968,81,.112,1.12,'sine');
        note(1015,86,.086,1.24,'sine');
      } else note(click+13,81,.09,.51,'sine');
    });
  }

  function play(name, quick = false, point) {
    if (!enabled || !visible || !effectsLevel || !ctx || ctx.state === 'closed') return;
    try {
      output();
      const t = ctx.currentTime + 0.003;
      if (name === 'pick') {
        voice(t,880,.135,.085,'pulse');
        voice(t+.023,1174.66,.09,.095,'triangle');
        return;
      }
      if (name === 'black' || name === 'white') return stone(t,name==='white',point);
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
  return { unlock, play, set, sequence, crossing, levels, visibility, setStage, retryMusic:syncMusic };
})();
