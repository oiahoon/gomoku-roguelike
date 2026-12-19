// 弈境 · 山海六境 — synchronized arrangements, 32 bars, 4/4, 72 bpm, D gong.
// Run with Node + FFmpeg. No samples, sound fonts or network access.
'use strict';
const {spawnSync} = require('node:child_process');
const path = require('node:path');
const {tracks,beat} = require('../soundtrack.js');
const id = process.argv[2];
if (!id) {
  for (const track of tracks) {
    const result=spawnSync(process.execPath,[__filename,path.basename(track.src,'.mp3')],{stdio:'inherit'});
    if (result.status!==0) process.exit(1);
  }
  process.exit(0);
}
const track=tracks.find(t=>path.basename(t.src,'.mp3')===id);
if (!track) throw Error('Unknown score: '+id);
console.log(track.title);
const rate = 44100, frames = Math.round(128 * beat * rate);
const mix = [new Float32Array(frames), new Float32Array(frames)];
const tau = 2 * Math.PI;
const {sin, exp, sqrt, min, max} = Math;
let seed = 217;
function rand() {
  seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const freq = n => 440 * 2 ** ((n-69)/12);
const ease = x => .5 - .5 * Math.cos(Math.PI * min(1,max(0,x)));

function write(at, duration, pan, volume, voice) {
  const start = Math.round((.12 + at * beat) * rate);
  const l = volume * sqrt(.5 - pan/2), r = volume * sqrt(.5 + pan/2);
  for(let k=0; k < duration*rate && k+start < frames; k++) {
    const t = k/rate;
    const sample = voice(t) * min(1,(duration-t)*14);
    mix[0][start+k] += l * sample;
    mix[1][start+k] += r * sample;
  }
}

// Plucking point determines the missing harmonics. The upper modes lose
// energy first. A second, lightly detuned resonance gives the bridge a tail.
function string(at,n,volume,pan,bend=0) {
  const hz = freq(n + (rand()-.5)*.06), pos=.14+rand()*.08;
  const decay = .9 * (300/hz)**.43;
  const modes = Array.from({length:12},(_,i)=>{
    const h=i+1;
    return {
      w:tau*hz*h*sqrt(1+.000075*h*h),
      amp:sin(Math.PI*pos*h)/h**1.32,
      damp:exp(-1/(rate*decay)*(1+.16*i+.036*i*i))
    };
  });
  let time = 0, prev = 0;
  write(at,4.6,pan,volume*(300/hz)**.12,t=>{
    const push = ease((t-.16)/.18) - ease((t-.53)/.3);
    time += (1+.006*exp(-t*42)+bend*push+.0016*sin(30*t)*push)/rate;
    let x=0;
    for(const m of modes) {
      x+=m.amp*sin(m.w*time);
      m.amp*=m.damp;
    }
    const white = rand()-.5;
    const pick = (white-prev)*.24*exp(-t*145);
    prev=white;
    return (x + pick + .125*sin(tau*hz*1.002*time)*exp(-t/decay)) * min(1,t*520);
  });
}

// Breath attack, a short slide into the note and delayed vibrato.
// Two resonators colour the air at the embouchure.
function flute(at,n,length,level,scoop) {
  const duration=length*beat, step=tau*freq(n)/rate;
  const vibrato=4.65+.6*rand(), phase=rand()*tau;
  const a=1.94*Math.cos(step*2), b=1.88*Math.cos(step*5.1);
  let p=0,x=0,y=0,u=0,v=0;
  write(at,duration,.16,level,t=>{
    const env=ease(t/min(.135,duration*.32))*ease((duration-t)/min(.27,duration*.42));
    const vibrate=sin(tau*vibrato*t+phase)*ease((t-.19)/.4);
    const air=rand()-.5;
    [x,y]=[.058*air+a*x-.97**2*y,x];
    [u,v]=[.16*air+b*u-.94**2*v,u];
    p+=step*(1-scoop*exp(-t*25)+.004*vibrate+.001*x-.006*(1-env));
    const reed=sin(p)+.18*sin(2*p+.9)+.085*sin(3*p+.4)+.033*sin(4*p);
    return env*(reed*(.94+.05*vibrate+.03*sin(9*t))+.085*x+.063*u)+
      .14*u*exp(-t*10)*min(1,t*64);
  });
}

function bow(at,n,len,volume,pan) {
  const w = tau*freq(n), duration=len*beat;
  write(at,duration,pan,volume,t=>{
    const p=w*t+.09*sin(26*t);
    return ease(t/1.1)*ease((duration-t)/1.5) *
      (sin(p)+.49*sin(p*1.004)+.32*sin(p*2)+.14*sin(p*3.001)+.08*sin(5*p));
  });
}

// Low strings change every bar. Leave the ends of phrases open for moves.
const harmony = [
  [38,45,54,57],[35,42,50,54],[40,47,52,57],[38,45,50,54],
  [38,45,54,57],[35,42,50,54],[40,47,54,59],[45,52,57,59],
  [35,42,50,54],[42,50,54,57],[40,47,52,59],[38,45,50,57],
  [35,42,50,54],[40,47,52,57],[45,52,54,59],[38,45,50,54],
  [35,42,50,54],[38,45,54,57],[40,47,52,59],[45,52,57,64],
  [35,42,50,54],[42,50,54,57],[40,47,52,57],[45,52,59,64],
  [38,45,54,57],[35,42,50,54],[40,47,52,59],[45,52,57,59],
  [35,42,50,54],[40,47,52,59],[45,52,54,59],[38,45,50,57]
];
// The other movements share the bass changes but have their own eight-bar
// call and answer. Each verse varies register, pacing and orchestration.
function bell(at,n,level,pan) {
  const w=tau*freq(n);
  write(at,4.4,pan,level,t=>min(1,t*240)*(
    (sin(w*t)+.25*sin(1.002*w*t))*exp(-1.2*t)+
    .27*sin(2.71*w*t)*exp(-3*t)+.13*sin(4.12*w*t)*exp(-7*t)));
}

function lute(at,n,level,pan) {
  const w=tau*freq(n);
  write(at,1.4,pan,level,t=>{
    const p=w*t+.23*(1-exp(-t*110));
    return min(1,t*690)*exp(-5.7*t)*(sin(p)+.69*sin(2*p)+
      exp(-8*t)*(.48*sin(3.003*p)+.42*sin(4.01*p)+.22*sin(6*p)));
  });
}

function drum(at,level,high=false) {
  const w=tau*(high?146.83:73.42);
  write(at,.83,0,level,t=>min(1,t*500)*exp(-t*(high?13:7))*
    (sin(w*t+5*(1-exp(-t*70)))+.25*sin(w*t*1.52)+.15*(rand()-.5)*exp(-t*66)));
}

// Tokens are pitches on an eighth-note grid. A dot extends a wind note,
// a dash releases it. The last eight bars return to the opening register.
const tunes = {
  'ting-quan': [
    '74 . 76 81 . 78 76 .','71 . . 74 71 . 66 .',
    '69 71 76 . . 74 71 .','69 . 66 . 62 . - -',
    '66 69 74 . 76 . 81 .','83 . 81 78 74 . . -',
    '76 . 71 . 69 66 64 .','69 . . 71 69 . . -'
  ],
  'guo-jian': [
    '62 . . 66 69 . 71 69','66 . 62 59 . 62 . -',
    '64 . . 69 71 . 76 74','69 . 66 64 . 62 . -',
    '57 62 . 64 66 . 69 .','71 . 69 66 . 62 . -',
    '64 66 . 69 64 . 59 .','57 . 59 62 . 64 . -'
  ],
  'deng-feng': [
    '57 . 62 . 69 . . 66','71 . . . 69 . 66 .',
    '64 . 66 69 71 . . .','74 . . . 69 . . -',
    '62 . 69 . 74 . 76 .','78 . . 76 74 . 71 .',
    '69 . . 66 64 . . 62','64 . 69 . . . - -'
  ],
  'wen-yue': [
    '69 . . . . 66 64 .','62 . . . - - 59 .',
    '64 . . 66 69 . . .','66 . . . . . - -',
    '74 . . . 71 . 69 .','66 . . . - 64 62 .',
    '59 . . . 64 . 66 .','64 . . . . . - -'
  ],
  'wu-jin': [
    '62 . 69 71 74 . 69 .','66 . . 62 59 . . -',
    '64 . 71 74 76 . 71 .','69 . . 66 64 . 62 .',
    '69 . . 71 74 . . 76','78 . 76 . 71 . 66 .',
    '69 . 66 64 59 . 62 .','64 . . 66 69 . . -'
  ]
};

function arrange(id) {
  const water=id==='ting-quan', brook=id==='guo-jian', summit=id==='deng-feng';
  const moon=id==='wen-yue', sea=id==='wu-jin';
  harmony.forEach(([root,fifth,third,top],bar)=>{
    const at=4*bar, verse=Math.floor(bar/8), last=bar===31;
    const lift=verse===2, reply=bar%2, tail=bar%8===7;
    const bass=moon ? .235 : summit ? .34 : .285;
    string(at,root,bass,-.23);
    string(at+(moon || last ? .08 : brook ? .75 : .49),fifth,bass*.68,.08);
    if(last) {
      string(at+.16,62,.3,-.13);
      if(water || moon || sea) bell(at+.2,74,.065,.29);
      return;
    }
    if(water) {
      // Staggered, reflected drops around a higher, descending melody.
      for(const [off,n] of [[1,third],[1.5,top],[2.5,third],[3.25,fifth]]) {
        if(!tail || off<2) string(at+off,n,.144,.26);
      }
      bell(at+(reply?2.75:.75),top+12,.071,.53);
      if(lift || !reply) bell(at+1.68,third+12,.045,-.54);
    } else if(brook) {
      // 3 + 3 + 2, alternating the two sides of the stereo field.
      for(const [off,n] of [[0,third],[1.5,top],[3,fifth+12]]) {
        lute(at+off,n,.111,reply?-.41:.43);
        if(lift && !tail) lute(at+off+.25,n,.052,-.3);
      }
      if(verse===1 || lift) drum(at+1.5,.068,true);
    } else if(summit) {
      bow(at,root+12,5,.071,-.38);
      bow(at+.18,fifth+12,4,.049,.34);
      for(const off of (tail ? [0] : lift ? [0,1.5,2,2.75,3.5] : [0,2,3.5])) {
        drum(at+off,off===0?.24:off===2?.145:.08,off%1!==0);
      }
      string(at+2,third,.215,.27);
      if(!tail) lute(at+3.5,top,.1,.23);
    } else if(moon) {
      bow(at+.2,third,5,.043,.3);
      if(!reply) bell(at+1.5,top+12,.076,.38);
      if(reply && !tail) string(at+2.45,third,.17,-.39,.06);
    } else {
      bow(at,fifth,6,.059,.25);
      for(const [off,n] of [[1,third],[1.5,top],[2.5,third+12],[3,top]]) {
        if(!tail || off<=1.5) string(at+off,n,.151,-.32+off*.21);
      }
      if(verse!==0 && !tail) {
        drum(at,.147);
        drum(at+2.5,.079,true);
      }
      if(reply) bell(at+1.25,top+12,.062,-.41);
    }
    // Reverse each answer in the third verse and change the lead in the
    // second. Keep changes on the D pentatonic scale across all six parts.
    const notes=tunes[id][bar%8].split(' ');
    const pitches=notes.filter(Number).map(Number);
    if(lift && reply) pitches.reverse();
    let index=0;
    notes.forEach((token,i)=>{
      if(!Number(token)) return;
      const next=notes.findIndex((x,j)=>j>i && x!=='.');
      const length=((next<0?8:next)-i)*.5;
      let n=pitches[index++];
      const t=at+i*.5+(i%2?.014:0);
      const accent=(i===0?1:.83)*(tail?.84:1);
      if(verse===3 && reply && i>=4) return;
      if(water) {
        if(verse===1 || (lift && !reply)) flute(t,n-12,length,.112*accent,.048);
        else bell(t,n,.111*accent,-.22);
      } else if(brook) {
        if(verse===1 || (verse===3 && !reply)) flute(t,n,length,.126*accent,.042);
        else {
          lute(t,n,.181*accent,reply?.18:-.22);
          if(length>=1.5) lute(t+.135,n,.075,-.16);
        }
      } else if(summit) {
        if(verse===1) string(t,n,.36*accent,-.2,i===0?.055:0);
        else flute(t,n,length,.162*accent,.068);
        if(lift && i%4===0) lute(t,n-12,.124,-.23);
      } else if(moon) {
        if((verse===1 || verse===3) && !reply) flute(t,n,length,.096*accent,.03);
        else string(t,n,.248*accent,-.18,i===0?.061:0);
        if(lift && i===0) bell(t+.06,n+12,.06,.21);
      } else if(reply!==verse%2) {
        flute(t,n,length,.125*accent,.047);
      } else {
        string(t,n,.29*accent,-.27,i===0?.053:0);
        if(lift && i%4===0) bell(t+.04,n+12,.048,.14);
      }
    });
  });
}

if(id!=='song-jian') arrange(id);
else {
  const patterns=[
    [[0,0,1],[.5,1,.57],[1,2,.62],[2.5,3,.5]],
    [[0,0,.92],[1.5,2,.62],[2,1,.48],[3.25,3,.43]],
    [[0,0,.92],[.73,1,.53],[1,3,.47],[2,2,.58],[3,1,.46]],
    [[0,0,.88],[.07,1,.55],[1.5,2,.39]],
    [[0,0,1],[.5,1,.68],[1,2,.55],[1.5,3,.57],[2,1,.69],[2.75,2,.48],[3.5,3,.55]]
  ];
  harmony.forEach((chord,bar)=>{
    const middle=bar>=16 && bar<24;
    const pattern=bar===31 ? [[0,0,.8],[.065,1,.49],[.115,2,.49]] :
      patterns[middle && bar%2===0 ? 4 : bar%4];
    for(const [offset,i,v] of pattern) {
      string(bar*4+offset+rand()*.018,chord[i],.32*v,-.19+.1*i);
    }
    if(bar>=4 && bar<30 && bar%2===0) {
      bow(bar*4,chord[0]+12,6,.043,-.32);
      bow(bar*4+.4,chord[1]+12,5.4,.025,.34);
    }
    if(middle) {
      // Muted frame drum, only in the eight-bar bridge.
      for(const offset of [0,2.5]) write(bar*4+offset,.64,0,offset ? .043 : .084,t=>
        min(1,t*500)*exp(-t*10)*sin(tau*73.42*t+4*(1-exp(-t*70))));
    }
  });

  // The opening A–B–D cell is answered first on xiao, then in harmonics.
  // Positions are beats within the bar. Small anticipations belong to the score.
  const melody = [
    [[.45,69],[1.42,71],[1.97,74],[3.53,71]],
    [[.04,69],[1.46,66,.055],[3,64]],
    [[.51,62],[1.4,64],[2,66],[2.73,69],[3,66]],
    [[.04,62],[2.5,57],[3.45,62]],
    [[2.5,74],[3,76]], [], [[3.5,69]], [[1.5,71],[2,69,.042],[3.5,64]],
    [], [[2.5,66],[3.25,69],[3.5,71]], [], [[1.5,64],[2,66],[3,62]],
    [[.5,59],[1,62],[1.5,66],[2,69,.058]], [[.5,64],[2.5,71]], [],
    [[.5,69],[.57,74],[2,62],[3,64],[3.5,66]],
    [[0,71],[1,69],[1.5,66],[2.5,62],[3.5,66]],
    [[0,69,.06],[1.5,74],[2.48,76],[3,74],[3.5,71]],
    [[0,69],[.47,66],[1,64,.062],[2.5,59],[3,62],[3.5,64]],
    [[0,69],[1.5,64],[2,62],[2.5,59],[3,57]], [],
    [[2,74],[2.45,71],[3,69]], [[3,64],[3.5,66]],
    [[1.5,69],[2,71],[2.5,74],[3,76],[3.5,81]],
    [[.45,81],[1.42,83],[1.97,86]], [], [[2.5,71],[3,69],[3.5,66]], [],
    [[1.5,66],[2,69,.058],[3.5,64]], [[0,62],[1.5,59],[2,57]],
    [[.5,64],[1,66],[1.5,69],[2.75,66],[3,64]], [[0,62]]
  ];
  melody.forEach((bar,i)=>bar.forEach(([t,n,bend],j)=>{
    string(4*i+t+rand()*.02,n,(n>=81?.135:.32)*(j%2?.82:1),-.31,bend);
  }));
  const phrases = [
    [4,[[0,69,1.38],[1.39,71,.55],[1.93,74,2.52],[4.45,71,.58],[5,69,1.45],[6.43,66,1.08],
        [8,64,1.48],[9.48,66,.5],[9.97,69,1.47],[11.4,66,.49],[11.88,64,1.65]]],
    [8,[[0,62,1.45],[1.44,66,.54],[1.95,71,2.58],[4.48,69,1.8],[7.5,66,.55],
        [8,64,1.1],[9.02,59,.92],[9.94,62,3]]],
    [13,[[.35,64,1.1],[1.42,66,.54],[1.94,69,2.57],[4.45,71,.53],[4.95,69,1.44],
         [6.41,66,.57],[6.96,64,.98],[7.91,62,2.7]]],
    [20,[[0,71,1.46],[1.41,74,.59],[1.98,76,1.45],[3.39,74,.57],[3.94,71,1],[4.88,69,1.78],
         [7.5,66,.54],[8,64,1.47],[9.45,66,.52],[9.94,69,2.7],[12.59,71,1.5]]],
    [24,[[0,69,1.42],[1.37,71,.58],[1.92,74,2.56],[4.44,71,.57],[4.98,69,1.46],[6.4,66,.97],
         [8,64,1.47],[9.4,66,.6],[9.94,69,2.6],[12.5,66,.49],[12.95,64,1.54],[14.46,62,2.8]]]
  ];
  for(const [bar,line] of phrases) for(const [i,[t,n,len]] of line.entries()) {
    flute(bar*4+t,n,len,(len>1?.133:.104)*(n>72?.85:1),i===0?.089:i%3===0?.043:.013);
  }

}

// Diffuse stereo room with unequal delay lines and damped feedback.
const lines=[1559,1747,1867,1999,2137,2333,2647,2791].map(size=>
  ({data:new Float32Array(size),low:0,pos:0}));
let peak=0;
const pcm=new Float32Array(frames*2);
for(let i=0;i<frames;i++) {
  let sum=0,left=0,right=0;
  for(const [j,line] of lines.entries()) {
    line.low+=.41*(line.data[line.pos]-line.low);
    sum+=line.low;
    if(j%2) left+=line.low; else right+=line.low;
  }
  for(const [j,line] of lines.entries()) {
    const input=mix[j%2][i]+(i>16537 ? .27*mix[1-j%2][i-16537] : 0);
    line.data[line.pos]=input*.11+.855*(sum*.25-line.low);
    line.pos=(line.pos+1)%line.data.length;
  }
  const fade=ease((frames-i)/(rate*1.25));
  for(let ch=0;ch<2;ch++) {
    const sample=Math.tanh((mix[ch][i]+(ch?right:left))*1.8)*fade;
    peak=max(peak,Math.abs(sample));
    pcm[i*2+ch]=sample;
  }
}
for(let i=0;i<pcm.length;i++) pcm[i]*=.78/peak;
// Encode both versions from the same stereo master. Match the MP3 playback
// level and keep the MP4 seek table up front for progressive playback.
const metadata=['-metadata','title='+track.title,'-metadata','album=弈境'];
const result=spawnSync('ffmpeg',['-v','error','-y','-f','f32le','-ar',String(rate),'-ac','2','-i','-',
  '-codec:a','libmp3lame','-b:a','128k',...metadata,path.resolve(__dirname,'..',track.src),
  '-codec:a','aac','-profile:a','aac_low','-ar','32000','-b:a','56k','-af','volume=-0.45dB',
  '-movflags','+faststart',...metadata,path.resolve(__dirname,'..',track.compact)],
  {input:pcm,stdio:['pipe','inherit','inherit']});
if(result.error) throw result.error;
process.exitCode=result.status;
