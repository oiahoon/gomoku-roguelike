// Shared by the game and the offline score renderer.
const Soundtrack = (() => {
  'use strict';
  // Match the measured integrated loudness of the opening track at playback.
  const tracks = [
    ['song-jian','松间对弈',-12.8],
    ['ting-quan','石上清泉',-13.3],
    ['guo-jian','竹影渡涧',-14.3],
    ['deng-feng','云鼓登峰',-12.0],
    ['wen-yue','一弦问月',-14.9],
    ['wu-jin','山海无尽',-12.9]
  ].map(([file,title,lufs])=>({
    src:'audio/'+file+'.mp3',compact:'audio/'+file+'.m4a',title,trim:10**((-12.8-lufs)/20)
  }));
  const beat = 60/72;
  const forStage = stage => tracks[Math.min(stage,tracks.length-1)] || tracks[0];
  const bar = beat*4;
  const duration = bar*32;
  const weights = fraction => [Math.cos(fraction*Math.PI/2),Math.sin(fraction*Math.PI/2)];

  // Music changes independently of game releases. Updating this revision
  // replaces entries in place, without wiping a player's other caches.
  const revision='six-realms-1';
  function createLibrary(host) {
    let store;
    try {
      store=host.caches?.open('yijing-music').catch(()=>null);
    } catch { /* Storage may be blocked even on a secure origin. */ }
    const aac=host.document?.createElement('audio').canPlayType?.('audio/mp4; codecs="mp4a.40.2"');
    const source=track=>aac ? track.compact : track.src;
    const mime=src=>src.endsWith('.m4a') ? 'audio/mp4' : 'audio/mpeg';
    let opening, ready, starter;
    async function local(track) {
      try {
        const cache=await store;
        // The previous MP3 has the same score, timing and loudness.
        for(const src of aac ? [track.compact,track.src] : [track.src]) {
          const entry=await cache?.match(src);
          if(entry?.headers.get('X-Yijing-Music')!==revision) continue;
          const blob=await entry.blob();
          if(blob.size && blob.type===mime(src)) return blob;
        }
      } catch { /* Missing or evicted files can be fetched again. */ }
    }
    async function save(src,blob) {
      try {
        const cache=await store;
        if(cache) await cache.put(src,new host.Response(blob,{
          headers:{'Content-Type':mime(src),'X-Yijing-Music':revision}
        }));
      } catch { /* Quota or private mode: keep the in-memory copy. */ }
    }
    function cancelPrime() {
      if(starter) {
        starter.removeAttribute('src');
        starter.load();
      }
      starter=ready=opening=null;
    }
    async function prime(track) {
      if(opening===track) return;
      cancelPrime();
      opening=track;
      const blob=await local(track);
      if(opening!==track) return;
      ready=blob;
      // Reuse this exact element at first touch. Never play before a gesture.
      if(!blob && aac && host.Audio && !host.document.hidden && !host.navigator?.connection?.saveData &&
         host.navigator?.onLine!==false) {
        starter=new host.Audio();
        starter.preload='metadata';
        starter.src=source(track);
      }
    }
    function claim(track) {
      if(opening!==track || !starter) return;
      const media=starter;
      starter=null;
      return media;
    }
    function take(track) {
      const blob=opening===track && ready;
      cancelPrime();
      return blob;
    }
    function request(track,background=false) {
      const controller=new host.AbortController();
      const {signal}=controller;
      async function load() {
        if(store) {
          const hit=await local(track);
          if(hit) return hit;
        }
        if(signal.aborted || (background && host.navigator?.onLine===false)) return;
        let src=source(track);
        const options={signal,priority:background?'low':'auto'};
        let response=await host.fetch(src,options);
        if(src===track.compact && response.status===404 && !signal.aborted) {
          src=track.src;
          response=await host.fetch(src,options);
        }
        if(!response.ok || response.status===206) throw Error('Incomplete music');
        const blob=await response.blob();
        if(signal.aborted) return;
        if(blob.size===0 || (blob.type && !blob.type.startsWith('audio/')))
          throw Error('Invalid music');
        if(store) save(src,blob);
        return blob;
      }
      return {track,controller,result:load().catch(()=>null)};
    }
    return {prime,cancelPrime,claim,take,source,request};
  }

  // Two streaming players share the music fader and ducking envelope. Only
  // the incoming stream is ever repositioned, while it is still silent.
  function createPlayer(ctx,output,host,library=createLibrary(host)) {
    let current, next, spare, target, incoming, volume, frame, paused=true;
    let fraction=0, alignments=0, startAt, last, deadline;
    let warm, upcoming;
    function discardWarm() {
      warm?.controller.abort();
      warm=null;
    }
    function preload() {
      if(paused || next || !upcoming || !output || !host.fetch ||
          current.media.paused || current.media.readyState<3 || warm ||
          (spare?.track===upcoming && spare.blob && !spare.media.error)) return;
      warm=library.request(upcoming,true);
      const job=warm;
      job.result.then(blob=>{if(!blob && job===warm) warm=null});
    }
    function channel(media=new host.Audio()) {
      media.loop=true;
      media.onplaying=()=>{if(current?.media===media) preload()};
      let fader;
      if(output) {
        fader=ctx.createGain();
        ctx.createMediaElementSource(media).connect(fader);
        fader.connect(output);
      }
      return {media,fader};
    }
    function level(slot,weight) {
      const gain=weight*slot.track.trim;
      if(slot.fader) slot.fader.gain.value=gain;
      else slot.media.volume=Math.min(1,gain*volume);
    }
    function start(slot,track,weight,url) {
      const media=slot.media;
      if(url || slot.track!==track || media.error) {
        if(slot.blob) host.URL.revokeObjectURL(slot.blob);
        slot.blob=url;
        slot.track=track;
        media.title=track.title;
        const existing=media.getAttribute?.('src');
        const failed=media.error && existing===track.compact;
        const src=url || (failed ? track.src : library.source(track));
        media.onerror=src===track.compact ? ()=>{
          media.onerror=null;
          media.src=track.src;
          if(!paused && (slot===current || slot===next)) media.play()?.catch(()=>{});
        } : null;
        if(media.error || existing!==src) media.src=src;
        media.preload='auto';
      }
      level(slot,weight);
      if(media.paused) media.play()?.catch(()=>{});
    }
    function cancelFrame() {
      if(frame!=null) host.cancelAnimationFrame(frame);
      frame=null;
    }
    function settle(promote) {
      cancelFrame();
      next.pending?.controller.abort();
      next.pending=null;
      if(promote) [current,next]=[next,current];
      level(current,1);
      next.media.pause();
      spare=next;
      next=null;
      fraction=0;
      if(!paused && promote && target!==current.track) transition();
      else if(current.track===target && !paused) preload();
    }
    // A static host may not support byte ranges. A local object URL keeps
    // seeking reliable with only one compressed file per channel in memory.
    async function prepare(slot,track) {
      const media=slot.media;
      const buffered=media.buffered, seekable=media.seekable;
      const replay=slot.track===track && !media.error && (slot.blob ||
        (buffered?.length===1 && buffered.start(0)===0 && buffered.end(0)>=duration-.1 &&
         seekable?.length && seekable.end(seekable.length-1)>=duration-.1));
      if(!output || !host.fetch || replay) {
        start(slot,track,0);
        return;
      }
      // Promote the in-flight download instead of starting a second one.
      const job=slot.pending=warm?.track===track ? warm : library.request(track);
      if(job===warm) warm=null;
      const blob=await job.result;
      if(job.controller.signal.aborted || slot.pending!==job) return;
      if(!blob) return settle(false);
      try {
        start(slot,track,0,host.URL.createObjectURL(blob));
        slot.pending=null;
      } catch { settle(false); }
    }
    function transition() {
      next=spare || channel();
      spare=null;
      incoming=target;
      alignments=0;
      startAt=null;
      // Download time on mobile must not consume the alignment and fade budget.
      deadline=ctx.currentTime+120;
      frame=host.requestAnimationFrame(step);
      prepare(next,target);
    }
    function step() {
      const now=ctx.currentTime, a=current.media, b=next.media;
      const reverse=target===current.track;
      if(now>deadline || (reverse && fraction===0)) return settle(false);
      frame=host.requestAnimationFrame(step);
      if(next.pending) return;
      if(b.error) return settle(false);
      if(!reverse && (b.paused || b.seeking || b.readyState<3)) {
        // Buffering must never fade a healthy outgoing track to silence.
        last=now;
        if(fraction===0) startAt=null;
        return;
      }
      if(startAt===null) {
        const delta=Math.abs(a.currentTime-b.currentTime);
        if(!a.error && Math.min(delta,duration-delta)>.045) {
          if(alignments++>=5) return settle(false);
          try { b.currentTime=a.currentTime%duration; }
          catch { settle(false); }
          return;
        }
        // All six scores have the same 120 ms pickup and harmonic grid.
        const untilBeat=(.12-a.currentTime%beat+beat)%beat;
        startAt=now+untilBeat;
        deadline=startAt+15;
        last=startAt;
      }
      if(now<startAt) return;
      const amount=Math.max(0,now-last)/bar;
      last=now;
      fraction=Math.max(0,Math.min(1,fraction+(reverse?-amount:amount)));
      const [from,to]=weights(fraction);
      level(current,from);
      level(next,to);
      if(fraction===1 || (reverse && fraction===0)) settle(fraction===1);
    }
    function play(track,gain,advance=false) {
      upcoming=advance ? tracks[tracks.indexOf(track)+1] : null;
      if(warm && warm.track!==track && warm.track!==upcoming) discardWarm();
      target=track;
      volume=gain;
      if(!current) current=channel(library.claim(track));
      if(paused || current.media.paused) {
        paused=false;
        const cached=output && library.take(track);
        start(current,track,1,cached ? host.URL.createObjectURL(cached) : undefined);
        return;
      }
      if(next && fraction===0 && target!==incoming) settle(false);
      if(!next && target!==current.track) transition();
      else if(!next) preload();
      if(!output) {
        const [a,b]=weights(fraction);
        level(current,a);
        if(next) level(next,b);
      }
    }
    function pause() {
      paused=true;
      discardWarm();
      if(next) settle(!next.pending && next.track===target && next.media.readyState>=3);
      current?.media.pause();
    }
    return {play,pause,get paused(){return paused || !current || current.media.paused}};
  }
  return {tracks,beat,bar,duration,weights,forStage,createPlayer,createLibrary};
})();
if (typeof module!=='undefined' && module.exports) module.exports=Soundtrack;
