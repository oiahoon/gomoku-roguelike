// The same board-relative layer runs in a live game, a saved highlight and
// the theatre. Bloom owns the clock, cancellation and every counter update.
const Radiance = (() => {
  'use strict';
  const {cos,sin,PI,min,max}=Math, tau=2*PI;
  const unit=t=>min(1,max(0,t)), ease=t=>1-(1-unit(t))**3;
  const art=new Image();
  art.decoding='async';
  art.fetchPriority='low';
  // Loading never gates input, a move, or the paid score. A cold or missing
  // texture leaves the ordinary settlement available on that turn.
  let ready=false;
  art.onload=async()=>{
    try {await art.decode?.();ready=true} catch { /* use the dial */ }
  };
  art.src='auras.webp';

  function add(parent,tag,cls,content) {
    const el=document.createElement(tag);
    el.className=cls;
    if(content!=null) el.textContent=content;
    parent.append(el);
    return el;
  }
  // Prepaint gradients once. Reusing these tiny textures also avoids a
  // blur, a filter or an extra compositor layer for each flying spark.
  const stamps=new Map();
  function stamp(color,pointed) {
    const key=color+pointed;
    if(stamps.has(key)) return stamps.get(key);
    const tile=document.createElement('canvas');
    tile.width=tile.height=96;
    const c=tile.getContext('2d');
    c.translate(48,48);
    const g=c.createRadialGradient(0,0,0,0,0,48);
    g.addColorStop(0,'#fffce2');g.addColorStop(.12,color+'df');
    g.addColorStop(.42,color+'56');g.addColorStop(1,color+'00');
    c.fillStyle=g;c.fillRect(-48,-48,96,96);
    if(pointed) {
      c.beginPath();c.moveTo(0,-48);
      for(let i=0;i<4;i++) {
        c.quadraticCurveTo(2,-2,48,0);
        c.rotate(PI/2);
      }
      c.fillStyle='#fffde1';c.fill();
    }
    stamps.set(key,tile);
    return tile;
  }
  function medallion(parent,path) {
    const seal=add(parent,'i','ink-seal');
    // Paths here are either game sigils or the landscape and meteor
    // drawings for Starfall. No free text from a replay is interpreted.
    const ns='http://www.w3.org/2000/svg';
    const svg=document.createElementNS(ns,'svg'),icon=document.createElementNS(ns,'path');
    svg.setAttribute('viewBox','0 0 32 32');
    icon.setAttribute('d',path);svg.append(icon);seal.append(svg);
    return seal;
  }

  function create({root,clock,plan,xy,black,top,tray,hand,record,animate}) {
    if(!ready) return;
    const {route,items,speed,final,climax,duration}=clock;
    const jade=route==='rescue',blue=route==='duet',gold=route==='epic';
    const big=plan.total>=10000,lasting=(duration-climax)/speed;
    const color=jade?'#6affc1':'#ffc24f';
    const spark=stamp(color,true),glow=stamp(color,false);
    const fx=document.createElement('canvas'),ctx=fx.getContext('2d');
    if(!ctx) return;
    const width=root.clientWidth;
    // Limit fill rate even on 3x/4x phones. All text and the painted
    // illustration stay at the display's native resolution.
    const pixels=min(760,Math.ceil(width*min(2,window.devicePixelRatio||1)));
    fx.width=fx.height=pixels;
    fx.className='ink-particles';fx.setAttribute('aria-hidden','true');
    ctx.setTransform(pixels/360,0,0,pixels/360,0,0);
    ctx.lineCap='round';
    const pairs=items.filter(e=>e.tag==='duet');
    let title=clock.title;
    if(jade) title='绝境续局';
    if(blue) {
      title=pairs.length?pairs.length>1?'棋诀合鸣':pairs[0].label:plan.skills.length+' 诀齐发';
    }
    const amount=jade?'+'+plan.returned:'+'+plan.total.toLocaleString('en-US');
    const focus=add(root,'div','bloom-dial ink-focus');
    const label=add(focus,'span','ink-trigger'),value=add(focus,'strong','ink-delta');
    // Anchor the brush on the unoccupied side of the line. Keep a gap
    // between the ingredients strip and the active trigger.
    const rows=[...new Set(black.lines.flat())].map(i=>xy(i)[1]);
    const cost=y=>rows.reduce((v,r)=>v+max(0,15-Math.abs(y-r)),0)+
      2*max(0,20-Math.abs(y-xy(black.i)[1]));
    const options=top<50?[58,44,73,84]:[43,57,27,16];
    const focusY=options.reduce((best,y)=>cost(y)<cost(best)?y:best);
    focus.style.top=focusY+'%';
    const finale=add(root,'div','ink-finale');
    const wash=add(finale,'div','ink-wash');
    const picture=add(wash,'div','ink-art');
    const words=add(finale,'div','ink-words');
    const count=add(words,'strong','ink-count',amount);
    if(jade) add(count,'span','ink-unit','颗');
    count.style.fontSize=min(jade?18:19,105/amount.length)+'cqi';
    const name=add(words,'span','ink-title',title);
    if(title.length>5) name.style.fontSize=min(6,49/title.length)+'cqi';
    if(clock.best || record) add(finale,'b','ink-record',record?'生涯新高':'本局新高');
    root.append(fx);
    root.dataset.finale=route;
    const [px,py]=xy(black.i).map(n=>n*3.6);
    const first=items.find(e=>e.kind!=='stone').at;
    const tilts=items.filter(e=>e.kind==='multiply');
    const duet=pairs[0];
    // On phones the full build is hidden. Borrow only the inactive hand
    // while scoring and keep the last four boosts readable after the hit.
    const slots=new Map();
    let strip;
    if(hand && matchMedia('(max-width:860px),(max-height:610px)').matches) {
      const triggers=items.filter(e=>e.skill || e.tag==='duet' || e.kind==='multiply');
      const group=gold && tilts.length>=3?tilts:triggers.slice(-4);
      if(group.length>=2) {
        strip=document.createElement('div');
        strip.className='ink-strip';
        strip.dataset.route=route;
        for(const e of group) {
          const skill=tray.querySelector('[data-ability="'+e.skill+'"]');
          const recover=plan.returns.find(g=>g.skill===e.skill);
          const gain=e.kind==='skill'?recover?'+'+recover.count+'颗':'发动':
            (e.kind==='multiply'?'×':'+')+e.value;
          const slot=add(strip,'div','ink-slot');
          const title=(e.label||skill?.textContent||'棋诀').replace(/联动$/,'');
          add(slot,'span','',title);
          add(slot,'b','',gain);
          slots.set(e,slot);
        }
      }
    }
    function trigger(item) {
      const slot=slots.get(item);
      if(!slot)return;
      if(!strip.isConnected) {
        hand.after(strip);
        root.classList.add('has-strip');
      }
      slot.classList.add('on');
      animate(slot,[{transform:'scale(.86)'},{offset:.27,transform:'scale(1.13)'},{transform:'none'}],170);
    }
    let seals=[];
    if(blue) {
      const starfall=duet?.skills.includes('slant') && duet.skills.includes('edgewise');
      const icons=[
        'M1 24 9 14 11 16 16 5 23 17 25 15 31 23 M6 24 16 5 14 16 18 13 22 21 M12 24 17 17 21 22M2 26Q9 23 12 26T24 25L30 26',
        'M11 10Q11 20 2 20Q11 20 11 30Q11 20 20 20Q11 20 11 10M13 17Q20 7 30 6M14 19Q23 12 31 11M3 6H11M7 2V10'
      ];
      const ends=duet?[...duet.skills].reverse():[plan.skills[0],plan.skills.at(-1)];
      seals=ends.map((id,i)=>{
        const d=tray.querySelector('[data-ability="'+id+'"] path')?.getAttribute('d');
        const el=medallion(root,starfall?icons[i]:d||icons[i]);
        el.style.left=(i?81:16)+'%';el.style.top=(i?22:77)+'%';
        return {el,at:items.find(e=>e.skill===id)?.at??first};
      }).sort((a,b)=>a.at-b.at);
    }
    const origin=([x,y])=>[x*3.6,y*3.6];
    const marks=items.filter(e=>e.kind==='stone').map(e=>({at:e.at,p:origin(xy(e.i))}));
    const flecks=Array.from({length:big?94:56},(_,i)=>{
      const a=i*2.39996;
      return {x:cos(a),y:sin(a),speed:.44+((i*41)%71)/89,life:530+i*89%676};
    });
    const shine=(x,y,r,alpha=1,tile=spark)=>{
      if(r<=0 || alpha<=0)return;
      ctx.globalAlpha=unit(alpha);
      ctx.drawImage(tile,x-r,y-r,r*2,r*2);
    };
    function ring(x,y,r,a,w) {
      if(a<=0||r<=0)return;
      ctx.globalAlpha=unit(a);ctx.lineWidth=w;ctx.strokeStyle=color;
      ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.stroke();
      ctx.globalAlpha*=.9;ctx.lineWidth=.85;ctx.strokeStyle='#fffeed';ctx.stroke();
    }
    // Taper each trail with three short quadratic segments. There is
    // no per-frame layout, gradient generation or image scaling pass.
    function trail(x,y,cx,cy,u,v,k,len,alpha=1) {
      if(k<=0 || k>=1+len)return;
      const tail=max(0,k-len),head=min(k,1);
      let a=x,b=y;
      ctx.strokeStyle=color;
      for(let j=0;j<4;j++) {
        const t=tail+(head-tail)*j/3,s=1-t;
        const nx=s*s*x+2*s*t*cx+t*t*u,ny=s*s*y+2*s*t*cy+t*t*v;
        if(j) {
          ctx.globalAlpha=alpha*j*.28;ctx.lineWidth=.25+j*.34;
          ctx.beginPath();ctx.moveTo(a,b);ctx.lineTo(nx,ny);ctx.stroke();
        }
        a=nx;b=ny;
      }
      shine(a,b,10,alpha*unit((1+len-k)/len));
    }
    function sweep(t) {
      for(const {p,at} of marks) {
        const age=(t-at)/speed;
        if(age<0)break;
        if(age<260)shine(p[0],p[1],17*(1-age/260)+4);
      }
      if(t<first)return;
      if(gold) {
        for(const [j,e] of tilts.entries()){
          const u=(t-e.at)/(speed*500);
          if(u<=0||u>1.55) continue;
          ring(px,py,78*ease(u),1-unit(u*1.3),1.7);
          for(const side of [-1,1])trail(px,py,px+side*105,py+side*18,px+side*(47+j*23),py-side*130,u,.55);
        }
      }
      if(clock.gather!=null && t>=clock.gather){
        const k=(t-clock.gather)/(final-clock.gather),r=132*(1-k*k);
        ring(180,180,r,.86,1.2);
        for(let i=0;i<32;i++){
          const d=flecks[i];shine(180+r*d.x,180+r*d.y,2+4*d.speed,k*.8);
        }
        shine(180,180,8+34*k);
      }
    }
    function stars(t,f) {
      const k=unit((t-seals[1].at)/(speed*440));
      if(k<=0)return;
      const dx=232,dy=-197;
      ctx.beginPath();ctx.moveTo(58,277);ctx.lineTo(58+dx*k,277+dy*k);
      ctx.globalAlpha=.95;ctx.strokeStyle='#ffda74';ctx.lineWidth=2;ctx.stroke();
      ctx.strokeStyle='#fff9c9';ctx.lineWidth=.95;ctx.stroke();
      for(let j=1;j<10*k;j++){
        const a=j/10;
        shine(58+a*dx,277+a*dy,(j===2||j===8?20:9)+4*sin(f*.011+j*2));
      }
      if(k<1)shine(58+k*dx,277+k*dy,19);
      if(f>=0)trail(58,277,151,187,290,80,f/445,.35);
    }
    function spring(f) {
      for(let j=0;j<7;j++){
        const k=(j/7+f/3800)%1,r=4.5+j%3*2;
        const s=1-k;
        const x=40*s**3+3*48*k*s*s+3*285*k*k*s+301*k**3;
        const y=321*s**3+3*80*k*s*s+3*142*k*k*s+37*k**3;
        shine(x,y,r*2.4,.75,glow);
        ctx.globalAlpha=unit(min(k,1-k)*12);
        ctx.fillStyle='#66efb7';ctx.strokeStyle='#e2ffeb';ctx.lineWidth=1.2;
        ctx.beginPath();ctx.arc(x,y,r,0,tau);ctx.fill();ctx.stroke();
        shine(x-r*.4,y-r*.4,r*.88);
      }
      shine(40,325,24+5*sin(f*.012));
    }
    function wings(f) {
      // First sweep outward along the wings, then kick up from the tail.
      for(const side of [-1,1]) {
        for(let j=0;j<6;j++){
          const u=(f-25*j)/435;
          trail(180,210,180+side*(117+j*6),217-j*9,180+side*(136+7*j),173-j*26,u,.49);
        }
        for(let j=0;j<3;j++)trail(180,246,180+side*26,295+j*10,180+side*(81+j*28),310-j*20,(f-150-j*48)/510,.46);
      }
      shine(193,123,17+6*cos(f*.011));
      shine(180,250,21+8*sin(f*.008));
    }
    let last=-100,heavy=false,late=0;
    function draw(t) {
      const gap=t-last;
      if(last>=0 && gap>27 && ++late===3)heavy=true;
      const f=(t-climax)/speed;
      if(heavy && gap<29 && (f<0||f>300))return;
      last=t;
      ctx.clearRect(0,0,360,360);
      if(t<final)sweep(t);
      if(blue)stars(t,f);
      if(f<0)return;
      if(gold)wings(f);
      if(jade)spring(f);
      const k=unit(f/420);
      // The pressure wave, a slower second rim, and fast radial streaks
      // share one canvas. Reduce particles, never the score or flight count.
      ring(180,180,194*ease(k),1-k,5-4*k);
      if(big && f>154)ring(180,180,185*ease((f-154)/580),1-(f-154)/580,2.4);
      const n=heavy?28:flecks.length;
      ctx.strokeStyle=jade?'#d6ffec':'#fff0af';
      for(let i=0;i<n;i++){
        const p=flecks[i],q=unit(f/p.life);
        if(q===1)continue;
        const R=p.speed*181*ease(q*1.5);
        const x=180+R*p.x,y=180+R*p.y+(jade?-52:49)*q*q;
        if(i%5===0)shine(x,y,8*(1-q)+2,1-q*q);
        else {
          const len=1.5+(big?45:25)*(1-unit(q*2.3))**2;
          ctx.globalAlpha=1-q*q;ctx.lineWidth=.6+p.speed;
          ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+p.x*len,y+p.y*len);ctx.stroke();
        }
      }
      if(f<170) {
        const a=1-unit(f/170);
        shine(180,180,187,a*.94,glow);shine(180,180,big?159:100,a);
      }
    }
    function strike(delta,caption,{hold=160}={}) {
      const name=caption.replace(/联动$/,'');
      label.textContent=name;value.textContent=delta;
      focus.classList.toggle('long',name.length+delta.length>9);
      const pose=k=>'translate(-50%,-50%) scale('+k+')';
      animate(focus,[{opacity:0,transform:pose(.74)},
        {opacity:1,offset:.28,transform:pose(delta.startsWith('×')?1.19:1.08)},
        {opacity:1,transform:pose(1)}],min(hold,158),{fill:'forwards'});
    }
    function start() {
      for(const {el,at} of seals)animate(el,[{opacity:0,scale:'.46'},
        {opacity:1,offset:.53,scale:'1.13'},{opacity:1,scale:'1'}],228,{delay:at,fill:'forwards'});
      // Delays are in display milliseconds. The same speed scaling is
      // applied once by Bloom.animate to the duration of each motion.
      const compact=lasting<800;
      const pose=k=>'scale('+k+')';
      const at=(offset=0)=>({fill:'forwards',delay:climax+offset*speed});
      animate(wash,[{opacity:0},{opacity:1}],compact?78:119,at());
      animate(picture,[{clipPath:'circle(0%)'},{clipPath:'circle(76%)'}],compact?150:267,at());
      animate(count,[{opacity:0,transform:pose(big?2.08:1.54)},
        {opacity:1,offset:.28,transform:pose(.91)},{opacity:1,offset:.48,transform:pose(1.10)},
        {opacity:1,transform:pose(1)}],compact?193:340,at(big?58:29));
      animate(name,[{opacity:0,transform:'translateY(38%)'},
        {opacity:1,transform:'none'}],compact?100:205,at(compact?92:157));
      const outro=compact?73:131;
      animate(root,[{opacity:1},{opacity:0}],outro,{delay:duration-outro*speed,fill:'forwards'});
    }
    function impact(frame) {
      root.classList.add('ink-hit');
      const power=big?.036:gold?.021:.015;
      animate(frame,[{transform:'scale(1)'},{offset:.12,transform:'scale('+(1+power)+')'},
        {offset:.29,transform:'scale(.994)'},{offset:.49,transform:'scale('+(1+power*.4)+')'},
        {transform:'scale(1)'}],big?410:292,{easing:'linear'});
    }
    return {draw,strike,start,impact,trigger,dispose:()=>strip?.remove()};
  }
  return Object.freeze({create});
})();
