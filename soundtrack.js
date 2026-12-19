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
  ].map(([file,title,lufs])=>({src:'audio/'+file+'.mp3',title,trim:10**((-12.8-lufs)/20)}));
  const beat = 60/72;
  const forStage = stage => tracks[Math.min(stage,tracks.length-1)] || tracks[0];
  const bar = beat*4;
  const duration = bar*32;
  const weights = fraction => [Math.cos(fraction*Math.PI/2),Math.sin(fraction*Math.PI/2)];

  // Two streaming players share the music fader and ducking envelope. Only
  // the incoming stream is ever repositioned, while it is still silent.
  function createPlayer(ctx,output,host) {
    let current, next, spare, target, incoming, volume, frame, paused=true;
    let fraction=0, alignments=0, startAt, last, deadline;
    function channel() {
      const media=new host.Audio();
      media.loop=true;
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
        media.src=url || track.src;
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
      next.pending?.abort();
      next.pending=null;
      if(promote) [current,next]=[next,current];
      level(current,1);
      next.media.pause();
      spare=next;
      next=null;
      fraction=0;
      if(!paused && promote && target!==current.track) transition();
    }
    // A static host may not support byte ranges. A local object URL keeps
    // seeking reliable with only one compressed file per channel in memory.
    async function prepare(slot,track) {
      if(!output || !host.fetch || (slot.track===track && slot.blob && !slot.media.error)) {
        start(slot,track,0);
        return;
      }
      const request=slot.pending=new host.AbortController();
      try {
        const response=await host.fetch(track.src,{signal:request.signal});
        if(!response.ok) throw Error('Music unavailable');
        const blob=await response.blob();
        if(request.signal.aborted) return;
        start(slot,track,0,host.URL.createObjectURL(blob));
        slot.pending=null;
      } catch {
        if(!request.signal.aborted) settle(false);
      }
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
      const [outgoing,incoming]=weights(fraction);
      level(current,outgoing);
      level(next,incoming);
      if(fraction===1 || (reverse && fraction===0)) settle(fraction===1);
    }
    function play(track,gain) {
      target=track;
      volume=gain;
      if(!current) current=channel();
      if(paused || current.media.paused) {
        paused=false;
        start(current,track,1);
        return;
      }
      if(next && fraction===0 && target!==incoming) settle(false);
      if(!next && target!==current.track) transition();
      if(!output) {
        const [a,b]=weights(fraction);
        level(current,a);
        if(next) level(next,b);
      }
    }
    function pause() {
      paused=true;
      if(next) settle(!next.pending && next.track===target && next.media.readyState>=3);
      current?.media.pause();
    }
    return {play,pause,get paused(){return paused || !current || current.media.paused}};
  }
  return {tracks,beat,bar,duration,weights,forStage,createPlayer};
})();
if (typeof module!=='undefined' && module.exports) module.exports=Soundtrack;
