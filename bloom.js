// The score is already settled. The board, counters and audio read a single
// bounded timeline in display time. Nothing here writes to the saved game.
const Bloom = (() => {
  'use strict';
  const fmt = n => n.toLocaleString('en-US');
  const marked = e => ['inscribe','risk','legend'].includes(e.tag);
  function timeline(plan, award, {quick=false,reduce=false,slow=false,record=false}={}) {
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
    const scene={tone,tier,title,motif,items};
    if(school) scene.school=school;
    if(reduce) return {...scene,cues:[{kind:'final',at:0,tone}],duration:520,final:0,still:true};
    const speed=quick ? .53 : slow ? 2.25 : 1;
    let t=0;
    const moves=plan.steps.map((step,k)=>{
      if(k) {
        const delay=step.kind==='stone' ? Math.max(52,118-k*14) :
          step.tag==='trace' ? 348 : step.tag ? 226 : step.kind==='multiply' ? 177 : 136;
        t+=delay;
      }
      return {step,t};
    });
    t+=school?235:tier===1?82:tier<4?110:160;
    // Reserve the payoff, including travel to stock, even for a 4-way cross.
    const final=Math.min(t,epic?1780:1280), scale=final/t;
    const beat=v=>Math.round(v*speed);
    for (const {step,t} of moves) {
      const at=beat(t*scale);
      items.push({...step,at});
      cues.push({kind:step.kind,at,value:step.value,tone,tag:step.tag});
    }
    items.push({kind:'final',at:beat(final)});
    cues.push({kind:'final',at:beat(final),tone:tier===5 || rare?'peak':tone});
    const flight=beat(tier>2?305:245);
    const spread=Math.min(228,Math.max(0,plan.returned-1)*51);
    let index=0;
    for(const group of plan.returns) {
      for(let n=0;n<group.count;n++) {
        const at=beat(final+18+spread*index/Math.max(1,plan.returned-1));
        items.push({kind:'launch',at,group,first:n===0,index});
        items.push({kind:'land',at:at+flight,index});
        cues.push({kind:'return',at:at+flight,tone});
        index++;
      }
    }
    items.sort((a,b)=>a.at-b.at);
    const duration=Math.max(beat(final+(epic?1040:[0,401,455,495,548,596][tier])),items.at(-1).at+beat(65));
    return {...scene,cues,final:beat(final),duration,flight,speed};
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
    text(seal,record?'单手新高':'');
    return {card,name,seal,base:get('base'),mult:get('mult'),extra:get('extra'),gain:get('gain'),foot:get('foot')};
  }

  async function play({host,board,black:b,before,award,plan,xy,score,stock,clears,
      tray,skillCue,quick=false,reduce=false,slow=false,record=false,signal,hold=false}) {
    const clock=timeline(plan,award,{quick,reduce,slow,record}), {tier,tone,title,duration,final,flight,speed=1}=clock;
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
    const {school}=clock;
    if(school) {
      const badge=node(card.name.parentElement,'b','bloom-school');
      text(badge,(title===school.label?'':school.label+' ')+'+'+school.value);
    }
    if(ids.some(i=>Math.abs(xy(i)[1]-top)<12)) {
      card.card.classList.add('edge');
      card.card.style.top=top<50?'12%':'88%';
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
    const tally=e=>{
      if(school && (e.tag==='school' || e===plan)) root.dataset.school=school.school;
      text(card.base,fmt(e.base));
      text(card.mult,'×'+fmt(e.multiplier));
      text(card.extra,e.bonus?'+'+fmt(e.bonus):'');
      text(card.gain,fmt(e.total));
    };
    const gains=()=>[b.spiritHit?.awake && Spirit.forms[b.spiritHit.form].name+'觉醒','回收 '+plan.returned+' 颗',plan.forge && '流金 · 翻倍棋',plan.decay && '衰减 −'+plan.decay,
      plan.reclaimed && '取回押子 +1',plan.greed && '贪狼 −1'].filter(Boolean).join(' · ');
    function light(id) {
      if(!id || lights.has(id)) return;
      lights.add(id);
      const el=tray.querySelector('[data-ability="'+id+'"]');
      if(el) {el.classList.add('triggered');pop(el,1.34,260)}
      if(!reduce) skillCue?.({result:{...b,effects:[id]},boardOnly:true});
    }
    function ping(i,caption,special) {
      const el=stone(i);
      if(!el) return;
      el.classList.add('hit');
      pop(el,special?1.31:1.19,special?220:155);
      const [x,y]=xy(i);
      // Keep the point visible. A new ingredient replaces prior captions
      // where several skills fire on the same crossing.
      if(special) for(const prev of root.querySelectorAll('.bloom-label')) prev.remove();
      const label=node(root,'span','bloom-label'+(special?' accent':''));
      text(label,caption);
      const up=y>17 && !(top<50 && y<43);
      const pad=special?22:7;
      pos(label,[Math.min(100-pad,Math.max(pad,x)),y+(up?-5.4:5.4)]);
      animate(label,[{opacity:0,transform:'translate(-50%,-50%) scale(.55)'},
        {opacity:1,offset:.15,transform:'translate(-50%,-50%) scale(1.1)'},
        {opacity:1,offset:.65},{opacity:0,transform:'translate(-50%,'+(up?'-118%':'18%')+')'}],special?330:242);
    }
    function sweep(line) {
      const path=b.lines[line], [x,y]=xy(path[0]), [u,v]=xy(path.at(-1));
      const beam=node(root,'div','bloom-beam');
      pos(beam,[x,y]);
      beam.style.width=Math.hypot(u-x,v-y)+'%';
      beam.style.rotate=Math.atan2(v-y,u-x)+'rad';
      const steps=clock.items.filter(e=>e.line===line);
      const span=steps.at(-1).at-steps[0].at;
      animate(beam,[{opacity:1,transform:'scaleX(0)'},{opacity:1,offset:.83,transform:'scaleX(1)'},{opacity:.38,transform:'scaleX(1)'}],span/speed*1.2,{easing:'linear',fill:'forwards'});
    }
    function converge(centers,dest,kind) {
      const [x,y]=xy(dest);
      for(const i of centers) {
        const orb=node(root,'i','bloom-orb '+kind);
        const [u,v]=xy(i);
        pos(orb,[u,v]);
        animate(orb,[{opacity:.3,transform:'translate(-50%,-50%) scale(.5)'},
          {opacity:1,offset:.2,transform:'translate(-50%,-50%) scale(1.15)'},
          {opacity:.95,offset:.72,left:x+'%',top:y+'%',transform:'translate(-50%,-50%) scale(.65)'},
          {opacity:0,left:x+'%',top:y+'%',transform:'translate(-50%,-50%) scale(2.3)'}],385);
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
      // Carry the result to the score, then bank the recovered stones in
      // the other counter. Both destinations use actual viewport positions.
      const [x,y]=ends.cells.get(b.i), [tx,ty]=ends.score;
      const gain=node(sky,'strong','bloom-credit');
      text(gain,'+'+fmt(plan.total));
      gain.style.left=x+'px';gain.style.top=y+'px';
      const pose=(dx,dy,size)=>'translate(-50%,-50%) translate('+dx+'px,'+dy+'px) scale('+size+')';
      animate(gain,[{opacity:0,transform:pose(0,0,.5)},
        {offset:.24,opacity:1,transform:pose(0,-12,1.15)},
        {offset:.42,opacity:1,transform:pose(0,-19,1)},
        {offset:.83,opacity:.97,transform:pose(.8*(tx-x),.8*(ty-y)-25,.76)},
        {opacity:0,transform:pose(tx-x,ty-y,.5)}],315,{easing:'ease-in-out'});
      const impact=node(root,'div','bloom-impact');
      pos(impact,xy(b.i));
      for(let k=0;k<(tier>=4?2:1);k++){
        const ring=node(impact,'i','bloom-wave');
        animate(ring,[{opacity:1,transform:'scale(.12)'},{opacity:0,transform:'scale('+(k?1.4:1)+')'}],400+k*110);
      }
      const n=6+tier*4;
      for(let k=0;k<n;k++){
        const spark=node(impact,'i','bloom-spark');
        const a=k*360/n,reach=38+(k*37)%77;
        animate(spark,[{opacity:.1,transform:'rotate('+a+'deg) translateY(-6px) scale(0)'},
          {opacity:1,offset:.23},{opacity:0,transform:'rotate('+a+'deg) translateY(-'+reach+'px) scale(1.25)'}],310+k%4*53);
      }
      if(tier>=3) animate(board.closest('.frame'),[
        {transform:'scale(1)'},{offset:.2,transform:'scale('+(tier>3?1.013:1.006)+')'},{transform:'scale(1)'}],245);
    }
    function launch(e) {
      const {group,index,first}=e;
      if(first && group.skill) light(group.skill);
      if(first && group.label!=='基础回收') {
        text(card.foot,group.label+' +'+group.count+' 颗　·　共回收 '+plan.returned+' 颗');
        pop(card.foot,1.07);
      }
      const src=group.skill && tray.querySelector('[data-ability="'+group.skill+'"]');
      const i=b.removed[Math.floor(index*b.removed.length/plan.returned)]??b.i;
      const [x,y]=src?.getClientRects().length?center(src):ends.cells.get(i);
      const [tx,ty]=ends.stock;
      const orb=node(sky,'i','bloom-orb'+(plan.forge && !index?' gold':''));
      orb.style.left=x+'px';orb.style.top=y+'px';
      const dx=tx-x,dy=ty-y, bend=(index%2?1:-1)*(24+index%4*9);
      const frames=Array.from({length:11},(_,k)=>{
        const t=k/10, arc=Math.sin(t*Math.PI), vertical=Math.abs(dy)>Math.abs(dx);
        const u=dx*t+(vertical?bend*arc:0),v=dy*t-(vertical?0:Math.abs(bend)*arc);
        return {opacity:k===10?0:1,transform:'translate('+u+'px,'+v+'px) scale('+(1.1-.6*t+.35*arc)+')'};
      });
      animate(orb,frames,flight/speed,{easing:'cubic-bezier(.35,0,.6,1)'});
    }
    let line=-1;
    function reveal(e) {
      if(e.kind==='launch') return launch(e);
      if(e.kind==='land') {
        text(stock,String(bank+e.index+1));
        stock.classList.toggle('low',bank+e.index+1<=5);
        pop(stock,1.26,162);
        if(e.index+1===plan.returned) text(card.foot,gains());
        return;
      }
      if(e.kind==='final') {
        root.classList.add('paid');
        if(clock.motif==='harmony' || clock.motif==='legend') stamp(b.i,clock.motif,true);
        if(b.spiritHit?.awake) converge([b.spiritHit.i],b.spiritHit.i,'spirit');
        if(plan.total>=10000) for(let n=0;n<3;n++) {
          const wave=node(root,'i','bloom-wave');
          pos(wave,xy(b.i));
          animate(wave,[{opacity:1,transform:'translate(-50%,-50%) scale(.1)'},
            {opacity:0,transform:'translate(-50%,-50%) scale(8)'}],735,{delay:n*118*speed});
        }
        tally(plan);
        text(card.name,title);
        text(card.foot,gains());
        text(clears,String(before.clears+1));
        pop(clears);
        pop(card.gain,1.12+tier*.035,320);
        for(const id of b.effects) if(!plan.returns.some(g=>g.skill===id)) light(id);
        for(const i of b.removed) animate(stone(i),[{opacity:1},{opacity:0,transform:'scale(.18) translateY(-34%)'}],215,{fill:'forwards'});
        burst();
        return;
      }
      tally(e);
      const mult=e.kind==='multiply';
      const amount=(mult?'×':'+')+e.value;
      if(e.kind==='stone') {
        if(e.line!==line) {line=e.line;sweep(line);text(card.foot,e.label)}
        ping(e.i,amount,false);
      } else {
        if(e.tag==='trace') converge(b.traceHit.line,e.i,'trace');
        if(e.tag==='omen') converge(before.omen.marks.filter(i=>ids.includes(i)),b.i,'omen');
        if(e.tag==='spirit') converge([e.i],b.i,'spirit');
        if(marked(e)) stamp(e.i,e.tag);
        if(e.tag==='school') stamp(e.i,e.tag,e.level===3);
        for(const id of e.skills||[]) {
          lights.delete(id);
          light(id);
        }
        light(e.skill);
        text(card.foot,e.label+' '+amount);
        ping(e.i??b.i,e.label+' '+amount,true);
        pop(mult?card.mult:e.kind==='bonus'?card.extra:card.base,1.24);
      }
      pop(card.gain,e.kind==='stone'?1.085:1.19,e.kind==='stone'?95:165);
    }
    // A hidden tab may not receive a single animation frame. Commit instantly
    // on visibility change and keep an independent deadline for suspended RAF.
    const finish=()=>{
      text(score,fmt(before.score+plan.total));
      const balance=bank+plan.returned+(plan.reclaimed||0);
      text(stock,String(balance));
      stock.classList.toggle('low',balance<=5);
      text(clears,String(before.clears+1));
    };
    const interrupt=()=>done?.(true);
    try {
      if(signal?.aborted || document.hidden) return;
      for(const el of cells.values()) el?.classList.add('in-line');
      board.classList.add('counting');
      if(reduce) {
        tally(plan);text(card.foot,gains());
        root.classList.add('paid');
        for(const i of ids) stone(i)?.classList.add('hit');
        for(const id of b.effects) light(id);
        finish();
      } else {
        ends={stock:center(stock),score:center(score),cells:new Map(ids.map(i=>[i,center(cells.get(i))]))};
        sky=node(document.body,'div','bloom-sky');
        sky.setAttribute('aria-hidden','true');
        animate(card.card,[{opacity:0,transform:'translate(-50%,-42%) scale(.92)'},
          {opacity:1,transform:'translate(-50%,-50%)'}],110);
      }
      stopSound=Sfx.sequence(clock.cues);
      const start=performance.now();
      let cursor=0,banking=false;
      await new Promise((resolve,reject)=>{
        done=cancel=>{if(cancel) stopSound?.();resolve()};
        const frame=()=>{
          try {
            const elapsed=performance.now()-start;
            while(cursor<clock.items.length && clock.items[cursor].at<=elapsed) reveal(clock.items[cursor++]);
            if(elapsed>=final) {
              if(!banking) {banking=true;pop(score,1.115,315)}
              const u=Math.min(1,(elapsed-final)/(285*speed));
              text(score,fmt(before.score+Math.round(plan.total*(1-(1-u)**3))));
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
      sky?.remove();
      board.classList.remove('counting');
      for(const el of cells.values()) {
        el?.classList.remove('in-line');
        el?.querySelector('.stone')?.classList.remove('hit');
      }
      for(const el of tray.querySelectorAll('.triggered')) el.classList.remove('triggered');
      finish();
      if(hold && !signal?.aborted) {
        root.replaceChildren(card.card);
        root.classList.add('paid');
        text(card.name,title);tally(plan);text(card.foot,gains());
      } else root.remove();
    }
  }
  return Object.freeze({timeline,play,side});
})();
if(typeof module!=='undefined' && module.exports) module.exports=Bloom;
