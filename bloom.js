// The score is already settled. The board, counters and audio read a single
// bounded timeline in display time. Nothing here writes to the saved game.
const Bloom = (() => {
  'use strict';
  const fmt = n => n.toLocaleString('en-US');
  const marked = e => ['inscribe','risk','legend'].includes(e.tag);
  // Compare the actual jumps on the running counter. A ×3 can be worth
  // more than a +400, and a line-only clear has no separate highlight.
  function focusStep(plan) {
    let focus=null, previous=0, largest=0;
    for(const step of plan.steps) {
      const gain=step.total-previous;
      if(step.kind!=='stone' && (gain>largest || (gain===largest && step.tag && !focus?.tag))) {
        largest=gain;
        focus=step;
      }
      previous=step.total;
    }
    return focus;
  }
  // Every doubling above 250 adds the same amount of heat. Use the
  // running subtotal, never the player's bank or a future multiplier.
  const scoreHeat = points => Math.min(1,Math.log2(Math.max(250,points)/250)/6);
  // One finale per move. A school or a legend can replace the banner title,
  // so choose from the receipt, never from a translated string or scene id.
  function finale(plan,award) {
    if(plan.total>=10000) return 'epic';
    if(award.rescued && plan.returned) return 'rescue';
    if(plan.steps.some(e=>e.tag==='duet')) return 'duet';
    if(plan.total>=1000) return 'epic';
    if(plan.skills.length>=3) return 'duet';
  }
  // Milliseconds *after* each skill appears. Keep both opening beats
  // available even when terrain or a borrowed multiplier pays first.
  function skillHolds(steps,skills) {
    const beats=[500,400,295,210,155,120,100];
    const anchors=[];
    for(const [i,e] of steps.entries()) {
      if(skills.includes(e.skill) || e.tag==='duet') anchors.push(i);
    }
    const holds=[];
    for(const [n,i] of anchors.entries()) {
      const end=anchors[n+1] ?? steps.length;
      const hold=beats[n] ?? 90;
      const next=beats[n+1] ?? 90;
      for(let j=i;j<end;j++) {
        // Interpolate intervening pieces. After the last skill let every
        // remaining bonus take one faster beat, down to a 90ms floor.
        holds.push(n===anchors.length-1 ? beats[n+j-i] ?? 90 :
          hold+(next-hold)*(j-i)/(end-i));
      }
    }
    return holds;
  }

  function timeline(plan, award, {quick=false,reduce=false,slow=false,record=false,peak=0,repeat=false}={}) {
    const tone=award.tone || 'clear';
    const marks=plan.steps.filter(marked);
    const school=plan.steps.find(e=>e.tag==='school');
    const motif=marks.length>1?'harmony':marks[0]?.tag || school?.tag;
    const rare=motif==='harmony' || motif==='legend' || school?.level===3;
    const stones=plan.steps.filter(e=>e.kind==='stone').length;
    const tier=record || plan.total>=2000 ? 5 : plan.total>=1000 ? 4 :
      rare || school || award.tone || plan.multiplier>=4 ? 3 : plan.steps.length>stones || plan.forge ||
      plan.returns.some(g=>g.skill) ? 2 : 1;
    const title=award.title, epic=plan.total>=10000;
    const items=[], cues=[];
    const stacked=plan.skills.length>=2;
    const best=peak>0 && plan.total>peak;
    const accent=epic?3:plan.total>=1000 || record || best?2:stacked?1:0;
    const scene={tone,tier,title,motif,items,accent,stacked,best};
    if(school) scene.school=school;
    if(reduce) return {...scene,cues:[{kind:'final',at:0,tone}],duration:520,final:0,still:true};
    const route=quick?undefined:finale(plan,award);
    const rescue=route==='rescue';
    scene.route=route;
    const speed=quick ? .53 : slow ? 2.25 : 1;
    const beat=v=>Math.round(v*speed);
    // Give recovery-only skills their own beat without adding phantom
    // points or paying twice for a skill already used in a scoring link.
    const steps=plan.steps.slice();
    for(const skill of plan.skills) {
      if(!steps.some(e=>e.skill===skill || e.skills?.includes(skill)))
        steps.push({kind:'skill',skill});
    }

    // Three accelerating phrases. Reserve the flight and the last bounce
    // first so the tail of a long return never gets cut off.
    const travel=rescue?325:185,launchDelay=18,settle=82;
    const flight=beat(travel);
    let spread=0,ordinarySpread=0;
    const offsets=Array.from({length:plan.returned},(_,k)=>{
      if(k) {
        ordinarySpread+=23+68*.73**(k-1);
        spread=rescue?spread+38+133*.77**(k-1):ordinarySpread;
      }
      return spread;
    });
    // Extra time for the jade stream belongs after the score. Don't borrow
    // it from the separation between the first stones of the clear.
    const tail=Math.max(epic?1040:accent?630:tier===1?408:510,launchDelay+185+ordinarySpread+settle);
    let hold=tail;
    if(rescue) hold=launchDelay+travel+spread+1020;
    else if(route==='duet') hold=stacked?1160:800;
    else if(route && epic) hold=1225;
    else if(route && stacked) hold=plan.total>=2000?1000:710;
    const pause=school?235:accent?160+accent*25:tier===1?82:110;
    const gaps=steps.map((e,k)=>!k?0:e.kind==='stone'?
      30+80*.82**(k-1):85+140*.81**(k-stones));
    const span=gaps.reduce((a,v)=>a+v,0);
    const reserve=stacked || rescue?tail:Math.max(hold,tail);
    const budget=(epic?2820:1895)-reserve-pause;
    // Compress the slow opening first. Keep a distinct transient per
    // event even on a many-line clear with a large recovery.
    const floor=Math.min(28,budget/steps.length);
    const scale=Math.min(1,(budget-floor*(steps.length-1))/(span-floor*(steps.length-1)));
    // Preserve the ordinary stone sweep and recovery. Extend only the
    // chain, including a short wind-up before the common downbeat.
    const holds=stacked?skillHolds(steps,plan.skills):[];
    // On a familiar chain, trim only the long waits between early skills.
    // Keep all score and sound cues, the wind-up and the entire payoff.
    if(repeat && !quick && !slow && !best && !record && !rare && !rescue && !epic &&
       !steps.some(e=>e.tag==='trace' || e.tag==='relay')) {
      for(let i=0;i<holds.length;i++) holds[i]=90+(holds[i]-90)*.65;
    }
    const first=steps.length-holds.length;
    const gather=holds.length?165:0;
    let t=0,rank=0,duets=0,heat=0;
    for(const [k,step] of steps.entries()) {
      if(k>first) t+=holds[k-first-1];
      else if(k) t+=floor+(gaps[k]-floor)*scale;
      if(k===first) {
        const room=(epic?4350:rescue?4900:3950)-t-Math.max(hold,tail)-gather;
        const total=holds.reduce((a,b)=>a+b,0);
        let chainScale=Math.max(.25,Math.min(1,room/total));
        // A long run of bonuses can squeeze out the first skill's reading
        // time. Take that time from the remaining beats, keeping the finale fixed.
        if(holds.length>1 && room>350 && holds[0]*chainScale<350) {
          chainScale=(total*chainScale-350)/(total-holds[0]);
          holds[0]=350;
        } else holds[0]*=chainScale;
        for(let j=1;j<holds.length;j++) holds[j]*=chainScale;
      }
      const at=beat(t);
      items.push({...step,at});
      if(step.total!=null) heat=scoreHeat(step.total);
      const cue={kind:step.kind,at,value:step.value,tone,tag:step.tag,paced:true,heat};
      if(route && step.skill) cue.skill=step.skill;
      if(k>=first) cue.chain=k-first;
      if(accent && step.kind==='multiply') cue.rank=++rank;
      if(step.tag==='duet') cue.pair=++duets;
      if(best && step.total>peak && scene.ignite==null) {
        scene.ignite=at;
        cue.ignite=true;
      }
      cue.best=scene.ignite!=null;
      cues.push(cue);
    }
    const final=t+(gather?holds.at(-1)+gather:pause);
    if(gather) scene.gather=beat(final-gather);
    items.push({kind:'final',at:beat(final)});
    cues.push({kind:'final',at:beat(final),tone:tier===5 || rare || best?'peak':tone,accent,speed,best,heat,gather:scene.gather});
    if(route) cues.at(-1).route=route;
    let index=0;
    for(const group of plan.returns) {
      for(let n=0;n<group.count;n++) {
        const at=beat(final+launchDelay+offsets[index]);
        items.push({kind:'launch',at,group,first:n===0,index});
        items.push({kind:'land',at:at+flight,index});
        cues.push({kind:'return',at:at+flight,tone,index,paced:true});
        index++;
      }
    }
    items.sort((a,b)=>a.at-b.at);
    const climax=rescue?items.at(-1).at:beat(final);
    const duration=beat(final+Math.max(hold,tail));
    const kicks=offsets.map((at,i)=>i+1<offsets.length ? offsets[i+1]-at : settle);
    return {...scene,cues,final:beat(final),climax,duration,flight,speed,kicks};
  }

  // Place the ribbon in the less crowded half, favouring the winning point.
  function side(b,xy) {
    const ys=[...new Set(b.lines.flat())].map(i=>xy(i)[1]);
    const cost=y=>ys.reduce((n,k)=>n+Math.max(0,19-Math.abs(y-k)),0)+
      3*Math.max(0,23-Math.abs(y-xy(b.i)[1]));
    return cost(16)<cost(84)?16:84;
  }
  const text=(el,value)=>{if(el.textContent!==value) el.textContent=value};
  const pos=(el,[x,y])=>{el.style.left=x+'%';el.style.top=y+'%'};
  function node(parent,tag,cls) {
    const el=document.createElement(tag);
    el.className=cls;
    parent.append(el);
    return el;
  }
  function center(el) {
    const {x,y,width,height}=el.getBoundingClientRect();
    return [x+width/2,y+height/2];
  }
  function ribbon(root,top,title,record) {
    const card=node(root,'div','bloom-card');
    card.style.top=top+'%';
    card.innerHTML='<svg viewBox="0 0 400 100" preserveAspectRatio="none" class="bloom-shan">'+
      '<path d="M0 52L28 34 43 38 62 20 77 47 89 41 140 100H0Z M400 18L375 38 362 27 338 65 320 53 286 100H400Z"/>'+
      '<path d="M0 27L41 59 54 49 116 100H0Z M400 41L372 68 354 55 302 100H400Z"/>'+
      '<path d="M9 81Q50 68 104 86T200 80T288 81T393 76 M6 85Q55 73 101 90T202 84T284 87T400 80"/></svg>'+
      '<div class="bloom-kicker"><span></span><small></small></div>'+
      '<div class="bloom-sum"><b class="bloom-base"></b><b class="bloom-mult"></b><b class="bloom-extra"></b>'+
      '<span class="bloom-equal">=</span><b class="bloom-gain"></b></div>'+
      '<div class="bloom-foot"></div>';
    const get=cls=>card.querySelector('.bloom-'+cls);
    const name=get('kicker').firstElementChild, seal=name.nextElementSibling;
    text(name,title);
    text(seal,record?'生涯新高':'');
    return {card,name,seal,base:get('base'),mult:get('mult'),extra:get('extra'),gain:get('gain'),foot:get('foot')};
  }

  // Draw the fire behind the dial in board coordinates. Its tongues lean
  // upwards even on the sides. No independent timers or particle nodes.
  function fire(root,top,quick) {
    const canvas=node(root,'canvas','bloom-fire');
    canvas.setAttribute('aria-hidden','true');
    pos(canvas,[50,top<50?59:41]);
    // The fire sits behind the vector dial. At quick speed the whole
    // impulse lasts a few frames, so avoid a full 3x backing surface.
    const size=Math.min(quick?480:900,Math.ceil(root.clientWidth*devicePixelRatio));
    canvas.width=canvas.height=size;
    const ctx=canvas.getContext('2d');
    if(!ctx) {canvas.remove();return ()=>{}}
    ctx.setTransform(size/100,0,0,size/100,size/2,size/2);
    const glow=ctx.createRadialGradient(0,0,10,0,0,42);
    glow.addColorStop(0,'#fff880');
    glow.addColorStop(.48,'#ff7100bd');
    glow.addColorStop(1,'#ff370000');
    // Nested brush strokes share a root but not a tip.
    function tongue(width,height,bend,curl,color) {
      ctx.fillStyle=color;
      ctx.beginPath();
      ctx.moveTo(-width,0);
      ctx.bezierCurveTo(-width*1.65,-height*.48,bend+curl-width*.4,-height*.56,bend,-height);
      ctx.bezierCurveTo(bend+curl+width*1.3,-height*.69,-curl*.5+width*1.6,-height*.29,width,0);
      ctx.closePath();
      ctx.fill();
    }
    return (ms,radius,power,kick)=>{
      ctx.clearRect(-50,-50,100,100);
      const t=ms*.011;
      const strength=power*(1+.35*kick);
      ctx.globalAlpha=Math.min(1,strength);
      ctx.fillStyle=glow;
      ctx.fillRect(-42,-42,84,84);
      ctx.globalAlpha=Math.min(1,power*2.8);
      for(let i=-8;i<=8;i++) {
        const phase=i*8.32+t;
        const a=i*.26+.045*Math.sin(phase*.67);
        const drift=Math.sin(a);
        const wave=.72+.18*Math.sin(phase)+.1*Math.sin(phase*1.63);
        const w=radius*.17;
        const reach=Math.min(22,38-radius+9*drift*drift);
        const h=3+reach*wave*Math.min(1.08,strength)*(1-.5*(i/8)**4);
        const curl=h*.47*Math.sin(phase*.76);
        const bend=h*(-.48*drift+.28*Math.cos(phase*.8));
        ctx.save();
        ctx.rotate(a);
        ctx.translate(0,-radius+2);
        tongue(w*1.25,h,bend,curl,'#ed350bc9');
        tongue(w,h*.88,bend*.82,curl*.83,'#ff8311');
        tongue(w*.76,h*.69,bend*.58,curl*.65,'#ffdb43');
        tongue(w*.61,h*.46,bend*.35,curl*.3,'#fff9ca');
        ctx.restore();
      }
      for(let i=0;i<28*power;i++) {
        const u=(i*.618+ms*(.0014+i%5*.00018))%1;
        const a=i*2.4, r=radius+u*(8+power*13);
        ctx.globalAlpha=Math.sin(Math.PI*u);
        ctx.fillStyle=i%3?'#ffda55':'#fffde2';
        ctx.beginPath();
        ctx.ellipse(Math.sin(a)*r+Math.sin(t+i)*u,Math.cos(a)*r-9*u,.32,1.2,a,0,Math.PI*2);
        ctx.fill();
      }
    };
  }

  // The dial holds one focus at a time. Keep its centre away from the
  // ribbon even when the winning move was on an outside intersection.
  function dial(root,top,animate,speed) {
    const el=node(root,'div','bloom-dial');
    pos(el,[50,top<50?59:41]);
    const rays=Array.from({length:12},(_,i)=>
      '<g transform="rotate('+i*30+')"><path d="M0 -50 1.5 -43 0 -39 -1.5 -43Z"/>'+
      '<path fill="none" d="M3 -42Q11 -41 18 -38M5 -44Q12 -43 17 -41"/></g>').join('');
    el.innerHTML='<svg viewBox="-50 -50 100 100" fill="currentColor" stroke="currentColor" stroke-width=".45">'+
      '<circle r="37" fill="none"/><circle r="35" fill="none" stroke-dasharray=".6 2.15"/>'+rays+'</svg>'+
      '<strong></strong><span></span>';
    const wheel=el.firstElementChild, number=wheel.nextElementSibling;
    let turn=0;
    return (value,caption,{paid=false,hold=Infinity,power=0}={})=>{
      el.classList.toggle('closing',paid);
      el.classList.toggle('wide',!paid && value.length>=5);
      text(number,value);
      text(el.lastElementChild,caption);
      const size=paid?1:.76;
      const pose=k=>'translate(-50%,-50%) scale('+(k*size)+')';
      animate(el,[{opacity:turn?1:0,transform:pose(turn && Number.isFinite(hold) ? .88 : .67)},
        {opacity:1,offset:.32,transform:pose(1.09+power*.07)},{opacity:1,transform:pose(1)}],
        paid?245:Math.min(130,hold),{fill:'forwards'});
      animate(wheel,[{transform:'rotate('+turn+'deg)'},{transform:'rotate('+(turn+=paid?75:25)+'deg)'}],
        paid?550:Math.min(180,hold),{fill:'forwards'});
      if(paid && power>0) {
        // Leave the value readable as a whole while a wave travels
        // across the digits. The last one lands before the shortest tail.
        number.replaceChildren();
        const jump=power*.18;
        for(const [index,ch] of [...value].entries()) {
          const glyph=node(number,'i','');
          text(glyph,ch);
          animate(glyph,[{transform:'scaleY(.72)'},
            {offset:.24,transform:'translateY(-'+jump+'em) scale(1.06,'+(1.1+jump)+')'},
            {offset:.55,transform:'translateY(.025em) scaleY(.92)'},
            {offset:.74,transform:'translateY(-'+jump*.32+'em)'},
            {transform:'none'}],285+power*120,{delay:index*17*speed,easing:'linear'});
        }
      } else if(paid) animate(number,[{transform:'scale(1.32)'},{transform:'scale(1)'}],270);
    };
  }

  async function play({host,board,black:b,before,award,plan,xy,score,stock,clears,
      tray,hand,paid,skillCue,quick=false,reduce=false,slow=false,record=false,signal,hold=false}) {
    const repeat=!hold && b.streakBonus>0 && !b.forcedStreak && plan.skills.every(id=>before.triggers?.[id]);
    const clock=timeline(plan,award,{quick,reduce,slow,record,peak:before.peak,repeat}), {tier,tone,title,duration,final,flight,speed=1}=clock;
    const ids=[...new Set(b.lines.flat())];
    const cells=new Map(ids.map(i=>[i,board.querySelector('[data-i="'+i+'"]')]));
    const stone=i=>cells.get(i)?.querySelector('.stone');
    const bank=before.bag.length-1;
    const root=node(host,'div','bloom');
    if(plan.total>=10000) root.classList.add('epic');
    if(clock.motif) root.dataset.motif=clock.motif;
    root.dataset.tier=tier;
    root.dataset.tone=tone;
    root.style.setProperty('--rate',speed);
    const top=side(b,xy);
    const card=ribbon(root,top,reduce?title:'连五计分',record);
    // Preserve the school's own payout even when a path title takes the
    // headline or reduced motion skips every intermediate step.
    const {school,accent,stacked,best}=clock;
    const chain=stacked && node(card.card,'div','bloom-chain');
    if(chain) {
      card.foot.before(chain);
      root.classList.add('stacked');
      if(plan.skills.length>5) chain.classList.add('compact');
    }
    if(school) {
      if(!reduce && typeof Radiance!=='undefined') Radiance.prepareSchools?.();
      const badge=node(card.name.parentElement,'b','bloom-school');
      text(badge,(title===school.label?'':school.label+' ')+'+'+school.value);
    }
    if(stacked) card.card.style.top=top<50?'18%':'82%';
    else if(ids.some(i=>Math.abs(xy(i)[1]-top)<12)) {
      card.card.classList.add('edge');
      card.card.style.top=top<50?'14%':'86%';
    }
    const animations=new Set(), lights=new Set();
    let stopSound, sky, ends, done, raf, endTimer;
    const animate=(el,frames,ms,options={})=>{
      if(!el?.animate || reduce) return;
      const a=el.animate(frames,{duration:ms*speed,easing:'ease-out',...options});
      animations.add(a);
      a.onfinish=()=>{if(options.fill!=='forwards') animations.delete(a)};
    };
    const pop=(el,factor=1.16,ms=170)=>animate(el,
      [{transform:'scale(1)'},{offset:.3,transform:'scale('+factor+')'},{transform:'scale(1)'}],ms);
    // Fit each counter kick inside its own beat. The next digit should
    // start from rest, even at the end of a seven-stone recovery.
    const bounce=(el,ms,tilt=0,lift=.24)=>animate(el,[
      {transform:'translateY(0) scale(1.14,.81)'},
      {offset:.34,transform:'translateY(-'+lift+'em) rotate('+tilt+'deg) scale(1.22,1.32)'},
      {offset:.8,transform:'translateY(.03em) scale(1.06,.93)'},
      {transform:'none'}],ms,{easing:'linear'});
    let power=0,drawFire,lastHit=0;
    // Grow mostly upwards so the running total never covers the equals
    // sign or pushes the skill row around when a fifth digit appears.
    function kickGain(ms,closing=false) {
      if(!power) {
        if(closing) pop(card.gain,1.12+tier*.035,320);
        else bounce(card.gain,Math.min(ms,170),0,.1);
        return;
      }
      const height=1.12+.18*power;
      animate(card.gain,[{transform:'scaleY(.79)'},
        {offset:.28,transform:'translateY(-.05em) scale('+(1.05+.07*power)+','+height+')'},
        {offset:.7,transform:'scaleY(.96)'},{transform:'none'}],
        Math.min(ms,175+power*60),{easing:'linear'});
    }
    const show=!quick && !reduce && typeof Pageant!=='undefined' && Pageant.select(plan,award,before,b);
    const art=(clock.route || show?.grade>=3) && typeof Radiance!=='undefined' ?
      Radiance.create({root,clock,show,plan,xy,black:b,top,tray,hand,record,animate}) : null;
    const showDial=!art && accent && !reduce && dial(root,top,animate,speed);
    const strike=art?.strike || (showDial && ((value,caption,options)=>{
      if(power>.15 && !drawFire) drawFire=fire(root,top,quick);
      showDial(value,caption,{power,...options});
    }));
    function burn(elapsed) {
      const since=(elapsed-lastHit)/speed;
      const hit=Math.max(0,1-since/260);
      const swell=lastHit===clock.ignite || lastHit===final?1:.45;
      const radius=elapsed>=final ? (plan.total>=10000?24:21.5)*(1-.32*Math.max(0,1-since/90)):
        (stacked?14.6:13)*(elapsed>=clock.gather?1-.25*((elapsed-clock.gather)/(final-clock.gather))**2:1);
      drawFire(elapsed/speed,radius,power,hit*swell);
    }
    const pairs=plan.steps.filter(e=>e.tag==='duet').map(e=>e.label);
    const headline=best?'本局新高':pairs.length>2 ? pairs.length+' 组合鸣' : pairs.length ? pairs.join(' · ') : stacked ? plan.skills.length+' 诀齐发' :
      plan.total>=10000?'单手破万':plan.total>=1000?'单手千分':'单手新高';
    function ignite() {
      root.classList.add('burning');
      text(card.seal,record?'生涯新高':'本局新高');
      if(reduce) return;
      bounce(card.seal,245,-8);
      if(art) return;
      const halo=node(root,'div','bloom-halo');
      pos(halo,[50,top<50?59:41]);
      animate(halo,[{opacity:1,transform:'scale(.32)'},{opacity:0,transform:'scale(1.25)'}],395);
      const mark=node(root,'div','bloom-break');
      text(mark,'突破 '+fmt(before.peak));
      pos(mark,[50,top<50?39:61]);
      animate(mark,[{opacity:0,transform:'scale(1.65) rotate(-10deg)'},
        {offset:.13,opacity:1,transform:'scale(1) rotate(-4deg)'},
        {offset:.8,opacity:1,transform:'translateY(-.25em) rotate(-4deg)'},
        {opacity:0,transform:'translateY(-.85em) rotate(-4deg)'}],760);
      const embers=node(root,'div','bloom-embers');
      for(let k=0;k<20;k++) {
        const ember=node(embers,'i','');
        pos(ember,[k%2?95-k*1.5:5+k*1.5,100]);
        const rise=(k*23)%45+46;
        animate(ember,[{opacity:0,transform:'translateY(0)'},
          {opacity:1,offset:.22},{opacity:0,transform:'translate('+((k%5-2)*6)+'cqi,-'+rise+'cqi) rotate(40deg)'}],
          490+k%5*85,{delay:k%7*35*speed,iterations:2});
      }
    }
    const tally=e=>{
      if(school && (e.tag==='school' || e===plan)) root.dataset.school=school.school;
      text(card.base,fmt(e.base));
      text(card.mult,'×'+fmt(e.multiplier));
      card.mult.classList.toggle('unit',e.multiplier===1);
      text(card.extra,e.bonus?'+'+fmt(e.bonus):'');
      text(card.gain,fmt(e.total));
    };
    // Keep the new payoff readable after the last, fastest beat. A converted
    // stone belongs to the return count, never a separate credit.
    const trace=(b.secondHit || b.starfall || b.traceHit?.anchor) && plan.steps.find(e=>e.tag==='trace');
    const growth=[b.refill && '补给 +'+b.gift,b.schoolFirst && '首发绝学',b.lightsRelay && '下次 +400',b.relayBonus===400 && '传势 +400',trace && trace.label+' +'+trace.value,b.forcedStreak && '镇岳二连',
      b.wave && b.linkBonus && '逐浪回春',b.goldFactor===3 && '双金 ×3',b.greedFactor===4 && '贪狼 ×4',
      b.refundType==='temp' && '转留场',b.refundType==='lock' && '转封锁',
      Number.isInteger(b.wood) && '青木续留',b.recovered && '春回多收1颗'].filter(Boolean);
    const gains=()=>growth.length ? ['回收 '+plan.returned+' 颗',...growth,plan.forge && '转金'].filter(Boolean).slice(0,trace?3:4).join(' · ') :
      [b.spiritHit?.awake && Spirit.forms[b.spiritHit.form].name+'觉醒','回收 '+plan.returned+' 颗',plan.forge && '流金 · 翻倍棋',plan.decay && '衰减 −'+plan.decay,
      plan.reclaimed && '取回押子 +1',plan.greed && '贪狼 −1'].filter(Boolean).join(' · ');
    // Preserve the full strip on paused/hidden replays even if the last
    // animation frame was skipped by the browser.
    const badges=new Map();
    function benefit(id) {
      const step=plan.steps.find(e=>e.skill===id);
      if(step) return (step.kind==='multiply'?'×':'+')+step.value;
      if(id==='heal' && b.healGain===0) return '未多收';
      const group=plan.returns.find(g=>g.skill===id);
      return group?'+'+group.count+'颗':id==='forge'?'转金':'发动';
    }
    function badgeFor(id) {
      if(!chain || !plan.skills.includes(id)) return;
      if(!badges.has(id)) {
        const badge=tray.querySelector('[data-ability="'+id+'"]')?.cloneNode(true);
        if(!badge) return;
        badge.className='bloom-art';
        badge.dataset.gain=benefit(id);
        chain.append(badge);
        badges.set(id,badge);
      }
      return badges.get(id);
    }
    // When the phone moves the skill strip below the board, the glow
    // should still start at the lit slots. Use the unclipped flight layer.
    function gather(ms) {
      const target=root.querySelector('.bloom-dial');
      const [x,y]=art && show?.grade>=3 ? ends.cells.get(b.i) : ends.local(art?root:target);
      const slots=hand?.parentElement?.querySelectorAll('.ink-slot.on');
      const strip=!!slots?.length;
      const sources=(strip?[...slots]:Array.from(badges.values(),badge=>badge.querySelector('.sigil')))
        .filter(el=>el?.getClientRects().length);
      const starts=sources.map(ends.local);
      const size=art?1:.76;
      animate(target,[{transform:'translate(-50%,-50%) scale('+size+')'},
        {transform:'translate(-50%,-50%) scale('+(size*.72)+')'}],ms,{easing:'ease-in'});
      for(const [i,source] of sources.entries()) {
        const [u,v]=starts[i];
        const icon=strip?node(sky,'i','bloom-gather'):source.cloneNode(true);
        if(!strip) {
          icon.classList.add('bloom-rush');
          root.append(icon);
        }
        icon.style.left=u+'px';icon.style.top=v+'px';
        const bend=(u-x)*.17;
        const pose=(p,s)=>'translate(-50%,-50%) translate('+((x-u)*p+bend*Math.sin(p*Math.PI))+'px,'+((y-v)*p)+'px) rotate('+
          (strip?Math.atan2(y-v,x-u)+Math.PI/2:0)+'rad) scale('+s+')';
        animate(icon,[{opacity:.4,transform:pose(0,.66)},
          {opacity:1,offset:.42,transform:pose(.31,1.16)},
          {opacity:.95,offset:.82,transform:pose(.79,.9)},
          {opacity:0,transform:pose(1,.25)}],ms,{easing:'ease-in'});
      }
    }
    function light(id,again=false) {
      if(!id || (lights.has(id) && !again)) return;
      lights.add(id);
      const el=tray.querySelector('[data-ability="'+id+'"]');
      if(el) {
        const badge=badgeFor(id);
        bounce(badge,190,badges.size%2?5:-5);
        const sigil=badge?.querySelector('.sigil');
        if(sigil) animate(sigil,[{transform:'rotate(-28deg) scale(.7)'},
          {offset:.38,transform:'rotate(7deg) scale(1.26)'},{transform:'none'}],230);
        el.classList.add('triggered');bounce(el,215,lights.size%2?6:-6,.38);
      }
      if(!reduce && !art) skillCue?.({host:root,result:{...b,effects:[id]},boardOnly:true});
    }
    function ping(i,caption,special,vertical=false) {
      const el=stone(i);
      if(!el) return;
      el.classList.add('hit');
      bounce(el,special?185:140,i%2?6:-6,.18);
      const [x,y]=xy(i);
      if(!art && !special) {
        const star=node(root,'i','bloom-glint');
        pos(star,[x,y]);
        animate(star,[{opacity:0,transform:'scale(.3) rotate(-25deg)'},
          {offset:.3,opacity:1,transform:'scale(1.1) rotate(0deg)'},
          {opacity:0,transform:'scale(.55) rotate(32deg)'}],170);
      }
      // Keep the point visible. A new ingredient replaces prior captions
      // where several skills fire on the same crossing.
      if(special) for(const prev of root.querySelectorAll('.bloom-label')) prev.remove();
      if(!caption) return;
      const label=node(root,'span','bloom-label'+(special?' accent':''));
      text(label,caption);
      const up=y>17 && !(top<50 && y<43);
      const pad=special?22:7;
      // A vertical sweep used to cover the next stone with the previous +20.
      pos(label,vertical?[x+(x>50?-10:10),y]:
        [Math.min(100-pad,Math.max(pad,x)),y+(up?-6.8:6.8)]);
      animate(label,[{opacity:0,transform:'translate(-50%,-50%) scale(.5)'},
        {opacity:1,offset:.22,transform:'translate(-50%,'+(up?'-86%':'-14%')+') scale(1.26)'},
        {opacity:1,offset:.62,transform:'translate(-50%,-50%) scale(1)'},
        {opacity:0,transform:'translate(-50%,'+(up?'-138%':'38%')+')'}],special?330:260);
    }
    const beams=[];
    function sweep(line) {
      const path=b.lines[line], [x,y]=xy(path[0]), [u,v]=xy(path.at(-1));
      const beam=node(root,'div','bloom-beam');
      pos(beam,[x,y]);
      beam.style.width=Math.hypot(u-x,v-y)+'%';
      beam.style.rotate=Math.atan2(v-y,u-x)+'rad';
      const steps=clock.items.filter(e=>e.line===line);
      const span=steps.at(-1).at-steps[0].at;
      // The audio accelerates. Pass each intersection on its own exact cue.
      const frames=steps.map((s,i)=>({opacity:1,offset:(s.at-steps[0].at)/(span+78*speed),
        transform:'scaleX('+i/(steps.length-1)+')'}));
      frames.push({opacity:.32,offset:1,transform:'scaleX(1)'});
      animate(beam,frames,span/speed+78,{easing:'linear',fill:'forwards'});
      if(!art) beams.push({beam,pivot:path.indexOf(b.i)/(path.length-1)});
      return x===u;
    }
    function converge(centers,dest,kind) {
      const [x,y]=xy(dest);
      for(const i of centers) {
        const orb=node(root,'i','bloom-orb '+kind);
        const [u,v]=xy(i);
        pos(orb,[u,v]);
        const end='translate(-50%,-50%) translate('+(x-u)+'cqi,'+(y-v)+'cqi)';
        animate(orb,[{opacity:.3,transform:'translate(-50%,-50%) scale(.5)'},
          {opacity:1,offset:.2,transform:'translate(-50%,-50%) scale(1.15)'},
          {opacity:.95,offset:.72,transform:end+' scale(.65)'},
          {opacity:0,transform:end+' scale(2.3)'}],385);
      }
    }
    // Stamp each contributing stone in place. The final nested seals turn
    // in opposite directions around the winning point on a stacked payout.
    function stamp(i,kind,closing=false) {
      const seal=node(root,'i','bloom-seal '+kind);
      pos(seal,xy(i));
      const turn=closing?-1:1;
      const pose=(size,angle)=>'translate(-50%,-50%) rotate('+(turn*angle)+'deg) scale('+size+')';
      animate(seal,[{opacity:0,transform:pose(.36,0)},
        {opacity:1,offset:.27,transform:pose(.86,38)},
        {opacity:.9,offset:.52,transform:pose(1,45)},
        {opacity:0,transform:pose(closing?2.2:1.45,69)}],closing?415:310);
    }
    function burst() {
      if(art) {
        if(clock.route!=='rescue') art.impact(board.closest('.frame'));
        return;
      }
      // The line folds back into the winning intersection at the downbeat.
      for(const {beam,pivot} of beams) {
        beam.style.transformOrigin=100*pivot+'% center';
        animate(beam,[{opacity:.75,transform:'scale(1,.75)'},
          {offset:.36,opacity:1,transform:'scale(.72,1.65)'},
          {opacity:0,transform:'scale(.02,.5)'}],148,{fill:'forwards'});
      }
      for(const badge of badges.values()) pop(badge,1.13,210);
      if(best) {
        // Two brush flames unfold from the seal on the closing downbeat.
        const wings=node(root,'div','bloom-wings');
        pos(wings,[50,top<50?59:41]);
        const flame='<path fill="#fa5215" d="M36 46Q10 42 6 23L16 29Q7 20 2 2Q12 15 25 18L19 9Q38 19 39 34Z"/>'+
          '<path fill="#ffb22e" d="M36 42Q18 39 10 29L25 34Q11 24 8 13Q21 25 30 26L25 18Q35 24 36 42Z"/>'+
          '<path fill="#fff5a4" d="M35 39Q20 31 15 23L27 30L25 25Z"/>';
        wings.innerHTML='<svg viewBox="0 0 100 50"><g>'+flame+'</g><g transform="translate(100 0) scale(-1 1)">'+flame+'</g></svg>';
        animate(wings,[{opacity:0,scale:'.42 .12'},{opacity:1,offset:.32,scale:'1 1'},
          {opacity:.8,offset:.6,scale:'.97 .86'},{opacity:0,scale:'1.12 1.15'}],590);
      }
      // Carry the result to the score, then bank the recovered stones in
      // the other counter. Both destinations use actual viewport positions.
      const [x,y]=ends.cells.get(b.i), [tx,ty]=ends.score;
      const gain=node(sky,'strong',accent?'bloom-comet':'bloom-credit');
      if(!accent) text(gain,'+'+fmt(plan.total));
      gain.style.left=x+'px';gain.style.top=y+'px';
      const pose=(dx,dy,size)=>'translate(-50%,-50%) translate('+dx+'px,'+dy+'px) scale('+size+')';
      animate(gain,[{opacity:0,transform:pose(0,0,.4)},
        {offset:.18,opacity:1,transform:pose(0,-8,1.18)},
        {offset:.36,opacity:1,transform:pose(0,-10,.99)},
        {offset:.53,opacity:1,transform:pose(0,-15,1.04)},
        {offset:.79,opacity:.98,transform:pose(.52*(tx-x),.52*(ty-y)-19,.86)},
        {opacity:0,transform:pose(tx-x,ty-y,.41)}],300,{easing:'linear'});
      const impact=node(root,'div','bloom-impact');
      pos(impact,accent?[50,top<50?59:41]:xy(b.i));
      const flare=node(impact,'i','bloom-flare');
      animate(flare,[{opacity:.8,transform:'scale(.1,1.6)'},
        {offset:.31,opacity:1,transform:'scale(1.03,.87)'},
        {opacity:0,transform:'scale(1.32,.05)'}],265);
      for(let k=0;k<(tier>=3?2:1);k++){
        const ring=node(impact,'i','bloom-wave');
        animate(ring,[{opacity:1,transform:'scale(.14)'},
          {offset:.27,opacity:.85,transform:'scale('+(k?1.05:.72)+')'},
          {opacity:0,transform:'scale('+(k?1.64:1.24)+')'}],365+k*110);
      }
      const n=Math.min(quick?14:40,6+tier*4+Math.round(10*power));
      for(let k=0;k<n;k++){
        const spark=node(impact,'i','bloom-spark');
        const a=k*360/n,reach=accent?(41+(k*37)%21)+'cqi':(38+(k*37)%77)+'px';
        const ray=(r,s)=>'rotate('+a+'deg) translateY(-'+r+') scale('+s+')';
        animate(spark,[{opacity:.1,transform:ray('6px',0)},
          {opacity:1,offset:.27,transform:ray(accent?'32cqi':'26px',k%3?1.22:1.72)},
          {opacity:0,transform:ray(reach,.4)}],310+k%4*53);
      }
      if(tier>=3) animate(board.closest('.frame'),[
        {transform:'scale(1)'},{offset:.2,transform:'scale('+(tier>3?1.013:1.006)+')'},{transform:'scale(1)'}],245);
    }
    function launch(e) {
      const {group,index,first}=e;
      if(first && group.label!=='基础回收') {
        text(card.foot,group.label+' +'+group.count+' 颗　·　共回收 '+plan.returned+' 颗');
        pop(card.foot,1.07);
      }
      const jade=art && clock.route==='rescue';
      const src=!jade && group.skill ? tray.querySelector('[data-ability="'+group.skill+'"]') : null;
      const i=b.removed[Math.floor(index*b.removed.length/plan.returned)]??b.i;
      const [x,y]=src?.getClientRects().length?ends.local(src):ends.cells.get(i);
      const [tx,ty]=ends.stock;
      const converted=index===Number(plan.forge) && (b.refundType==='temp' || b.refundType==='lock');
      const type=converted?b.refundType:plan.forge && !index?'gold':'normal';
      const orb=node(sky,'i','bloom-orb bloom-return'+(jade?' jade':'')+(type==='normal'?'':' '+type));
      // The returning stone is the actual refund, including forged pieces.
      // Reuse the in-game Blender material. The tail points along the tangent.
      node(orb,'i','stone '+type);
      orb.style.left=x+'px';orb.style.top=y+'px';
      const dx=tx-x,dy=ty-y, bend=jade?-Math.min(62,Math.max(8,x*.21)):(index%2?1:-1)*(24+index%4*9);
      const frames=Array.from({length:11},(_,k)=>{
        const t=k/10, arc=Math.sin(t*Math.PI), vertical=Math.abs(dy)>Math.abs(dx);
        const u=dx*t+(vertical?bend*arc:0),v=dy*t-(vertical?0:Math.abs(bend)*arc);
        const tangent=Math.PI*Math.cos(t*Math.PI);
        // Relative to the chord, the tangent never crosses the ±π seam.
        const du=vertical?dx+bend*tangent:dx, dv=vertical?dy:dy-Math.abs(bend)*tangent;
        const angle=Math.atan2(dy,dx)+Math.atan2(dx*dv-dy*du,dx*du+dy*dv)+Math.PI/2;
        return {opacity:k===10?0:1,transform:'translate('+u+'px,'+v+'px) rotate('+angle+'rad) scale('+(1.1-.62*t+.36*arc)+')'};
      });
      animate(orb,frames,flight/speed,{easing:'cubic-bezier(.35,0,.6,1)'});
    }
    let line=-1,vertical=false;
    function reveal(e,next) {
      const ms=next ? (next.at-e.at)/speed : 82;
      art?.trigger(e);
      if(e.total!=null) {
        if(art) text(score,fmt(before.score+e.total));
        power=scoreHeat(e.total)+(e.at>=clock.ignite ? .32 : 0);
        root.style.setProperty('--heat',power);
      }
      if(e.at<=final) lastHit=e.at;
      if(e.at===clock.ignite) ignite();
      if(e.kind==='launch') return launch(e);
      if(e.kind==='land') {
        text(stock,String(bank+e.index+1));
        stock.classList.toggle('low',bank+e.index+1<=5);
        stock.classList.toggle('last',bank+e.index+1<=1);
        // Later launches can fall between these two landings.
        const kick=clock.kicks[e.index];
        bounce(stock,kick,e.index%2?7:-7);
        const tick=node(sky,'b','bloom-plus');
        text(tick,'+1');
        tick.style.left=ends.stock[0]+'px';tick.style.top=ends.stock[1]+'px';
        const dx=e.index%2?1:-1;
        // The short portrait theatre has a single counter just below
        // the back button. Use its empty right gutter for both lanes.
        const hop=(x,y,k)=>'translate(-50%,-50%) translate('+x+'px,'+y+'px) scale('+k+')';
        animate(tick,[{opacity:0,transform:hop(0,0,.6)},
          {opacity:1,offset:.28,transform:ends.sideTicks?hop(23,dx*5,1):hop(dx*26,-12,1.12)},
          {opacity:0,transform:ends.sideTicks?hop(30,dx*10,.8):hop(dx*28,-44,1)}],Math.min(225,kick*2.4));
        if(e.index+1===plan.returned) {
          const spark=node(sky,'i','bloom-bank');
          spark.style.left=ends.stock[0]+'px';spark.style.top=ends.stock[1]+'px';
          animate(spark,[{opacity:1,transform:'scale(.36)'},{opacity:0,transform:'scale(1.44)'}],
            Math.min(232,(duration-e.at)/speed));
          text(card.foot,gains());
          if(art && clock.route==='rescue') art.impact(board.closest('.frame'));
        }
        return;
      }
      if(e.kind==='skill') {
        light(e.skill);
        const label=tray.querySelector('[data-ability="'+e.skill+'"]')?.textContent || '棋诀';
        const value=benefit(e.skill);
        text(card.name,label+' '+value);
        if(strike) strike(value,label,{hold:stacked?ms:Infinity});
        else ping(b.i,label+' '+value,true);
        return;
      }
      if(e.kind==='final') {
        root.classList.add('paid');
        if(art && paid) {
          const echoes=plan.steps.filter(e=>e.tag==='duet' || e.tag==='school');
          const detail=!growth.length && echoes.length && echoes.length<=2 ?
            echoes.map(e=>e.label+' +'+e.value).join(' · ') : gains();
          paid(title+' · +'+fmt(plan.total),detail);
        }
        if(art && clock.route==='rescue') strike('+'+fmt(plan.total),'得分');
        if(!art && strike) strike('+'+fmt(plan.total),headline,{paid:true});
        for(const prev of root.querySelectorAll('.bloom-label')) prev.remove();
        if(clock.motif==='harmony' || clock.motif==='legend') stamp(b.i,clock.motif,true);
        if(b.spiritHit?.awake) converge([b.spiritHit.i],b.spiritHit.i,'spirit');
        if(!art && plan.total>=10000) for(let n=0;n<(quick?1:3);n++) {
          const wave=node(root,'i','bloom-wave');
          pos(wave,xy(b.i));
          // Stop at the far corner. Larger composited rings are clipped
          // away but still consume texture memory on high-density screens.
          const [x,y]=xy(b.i);
          const reach=Math.hypot(Math.max(x,100-x),Math.max(y,100-y))/20.5;
          animate(wave,[{opacity:1,transform:'translate(-50%,-50%) scale(.1)'},
            {opacity:0,transform:'translate(-50%,-50%) scale('+reach+')'}],quick?390:735,{delay:n*118*speed});
        }
        tally(plan);
        text(card.name,title);
        text(card.foot,gains());
        text(clears,String(before.clears+1));
        pop(clears);
        kickGain(320,true);
        // In a dense fast-forward clear, separate recoil layers for up to
        // 25 stones can stall WebKit right on the downbeat. Lift the group
        // at once and keep the line contraction and every return in flight.
        const liftTogether=quick && b.removed.length>12;
        for(const i of ids) {
          if(!b.removed.includes(i)) pop(stone(i),1.19,265);
          else if(liftTogether) stone(i)?.classList.add('banked');
          else animate(stone(i),[
            {opacity:1,transform:'scale(1)'},{offset:.21,opacity:1,transform:'scale(1.12)'},
            {opacity:0,transform:'translateY(-22%) scale(.15)'}],194,{fill:'forwards'});
        }
        burst();
        return;
      }
      tally(e);
      const mult=e.kind==='multiply';
      const amount=(mult?'×':'+')+e.value;
      if(e.kind==='stone') {
        if(e.line!==line) {line=e.line;vertical=sweep(line);text(card.foot,e.label)}
        ping(e.i,amount,false,vertical);
      } else {
        if(e.tag==='trace') {
          for(const hit of [b.traceHit,b.secondHit]) if(hit) {
            converge(hit.line,hit.i,hit.anchor?'eternal':'trace');
            if(hit.anchor) stamp(hit.i,'eternal',true);
          }
        }
        if(e.tag==='relay' && e.value===400) stamp(b.i,'cascade',true);
        if(e.goldCells) for(const i of e.goldCells) if(i!==e.i) ping(i,'',false);
        if(e.tag==='omen') converge(before.omen.marks.filter(i=>ids.includes(i)),b.i,'omen');
        if(e.tag==='spirit') converge([e.i],b.i,'spirit');
        if(marked(e)) stamp(e.i,e.tag);
        if(e.tag==='school') stamp(e.i,e.tag,e.level===3);
        for(const id of e.skills||[]) light(id,true);
        light(e.skill);
        const focus=art || (strike && (mult || e.kind==='bonus' || (stacked && plan.skills.includes(e.skill)) || e.at===clock.ignite));
        if(focus && (stacked || art)) strike(amount,e.label,{hold:ms});
        else if(focus) strike(mult?'×'+e.multiplier:'+'+fmt(e.value),mult?e.label+' '+amount:e.label);
        const heading=mult?'累计倍率':e.tag==='duet'?'棋诀合鸣':e.kind==='bonus'?'额外得分':'基础加分';
        if(accent) text(card.name,focus?heading:e.label+' '+amount);
        else text(card.foot,e.label+' '+amount);
        if(accent && !stacked) text(card.foot,e.label+' '+amount);
        const ornament=e.tag==='school' && show?.grade!==4 && typeof Radiance!=='undefined' &&
          Radiance.charm?.({root,clock,top,art,animate,step:e,focus});
        ping(e.i??b.i,focus || ornament?'':e.label+' '+amount,true);
        pop(mult?card.mult:e.kind==='bonus'?card.extra:card.base,1.24);
      }
      kickGain(ms);
    }
    // A hidden tab may not receive a single animation frame. Commit instantly
    // on visibility change and keep an independent deadline for suspended RAF.
    const finish=()=>{
      text(score,fmt(before.score+plan.total));
      const balance=bank+plan.returned+(plan.reclaimed||0);
      text(stock,String(balance));
      stock.classList.toggle('low',balance<=5);
      stock.classList.toggle('last',balance<=1);
      text(clears,String(before.clears+1));
    };
    const interrupt=()=>done?.(true);
    try {
      if(signal?.aborted || document.hidden) return;
      for(const el of cells.values()) el?.classList.add('in-line');
      board.classList.add('counting');
      if(reduce) {
        if(best) ignite();
        tally(plan);text(card.foot,gains());
        root.classList.add('paid');
        for(const i of ids) stone(i)?.classList.add('hit');
        for(const id of b.effects) light(id);
        finish();
      } else {
        // Fly under the dial, above the wood. Keep viewport coordinates
        // for ordinary clears whose credit can travel outside the frame.
        const localFlight=art || accent;
        const origin=localFlight?host.getBoundingClientRect():{x:0,y:0};
        const local=el=>{const [x,y]=center(el);return [x-origin.x,y-origin.y]};
        const sideTicks=hold && matchMedia('(orientation:portrait) and (max-height:820px)').matches;
        ends={stock:local(stock),score:local(score),local,sideTicks,cells:new Map(ids.map(i=>[i,local(cells.get(i))]))};
        sky=node(localFlight?host:document.body,'div',localFlight?'bloom-flight':'bloom-sky');
        if(localFlight) root.before(sky);
        sky.setAttribute('aria-hidden','true');
        animate(card.card,[{opacity:0,transform:'translate(-50%,-42%) scale(.92)'},
          {opacity:1,transform:'translate(-50%,-50%)'}],110);
      }
      art?.start();
      if(show?.grade===2)Pageant.glint({root,clock,black:b,xy,animate});
      stopSound=Sfx.sequence(clock.cues,show && Pageant.score(show,clock,b,xy));
      const start=performance.now();
      let cursor=0,banking=false,gathered=false;
      await new Promise((resolve,reject)=>{
        done=cancel=>{if(cancel) stopSound?.();resolve()};
        const frame=()=>{
          try {
            const elapsed=performance.now()-start;
            while(cursor<clock.items.length && clock.items[cursor].at<=elapsed) {
              reveal(clock.items[cursor],clock.items[cursor+1]);
              cursor++;
            }
            if(!gathered && elapsed>=clock.gather && elapsed<final) {
              gathered=true;
              gather((final-elapsed)/speed);
            }
            if(art) art.draw(elapsed);
            else if(drawFire) burn(elapsed);
            if(elapsed>=final) {
              if(!banking) {
                banking=true;
                pop(score,1.115+.08*power,315);
                if(power) animate(score,[{color:'#fff7bf',textShadow:'0 0 .45em #ff7615'},
                  {color:'#ffad5b',offset:.48},{textShadow:'none'}],480);
              }
              if(!art) {
                const u=Math.min(1,(elapsed-final)/(285*speed));
                text(score,fmt(before.score+Math.round(plan.total*(1-(1-u)**3))));
              }
            }
            if(elapsed<duration) raf=requestAnimationFrame(frame);
            else done(false);
          } catch(err) {reject(err)}
        };
        signal?.addEventListener('abort',interrupt,{once:true});
        document.addEventListener('visibilitychange',interrupt,{once:true});
        endTimer=setTimeout(()=>done(!reduce),duration+(reduce?0:100));
        if(!reduce) frame();
      });
    } catch(err) {
      stopSound?.();
      throw err;
    } finally {
      clearTimeout(endTimer);cancelAnimationFrame(raf);
      signal?.removeEventListener('abort',interrupt);
      document.removeEventListener('visibilitychange',interrupt);
      for(const a of animations) a.cancel();
      art?.dispose();
      sky?.remove();
      board.classList.remove('counting');
      for(const el of cells.values()) {
        el?.classList.remove('in-line');
        el?.querySelector('.stone')?.classList.remove('hit','banked');
      }
      for(const el of tray.querySelectorAll('.triggered')) el.classList.remove('triggered');
      finish();
      if(hold && !signal?.aborted) {
        delete root.dataset.finale;
        root.classList.remove('ink-hit');
        for(const id of plan.skills) badgeFor(id);
        if(best) text(card.seal,record?'生涯新高':'本局新高');
        root.replaceChildren(card.card);
        root.classList.remove('burning');
        // The replay HUD already shows the total and receipt. Leave the
        // board visible with just the largest contribution and record seal.
        root.classList.add('paid','held');
        const focus=focusStep(plan);
        card.card.style.top='var(--replay-top,'+(top<50?'9%':'91%')+')';
        text(card.name,focus?.label || title);
        if(focus) {
          const value=node(card.name.parentElement,'b','bloom-focus');
          text(value,(focus.kind==='multiply'?'×':'+')+fmt(focus.value));
        }
        tally(plan);text(card.foot,gains());
      } else root.remove();
    }
  }
  return Object.freeze({timeline,play,side,focusStep,finale});
})();
if(typeof module!=='undefined' && module.exports) module.exports=Bloom;
