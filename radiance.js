// The same board-relative layer runs in a live game, a saved highlight and
// the theatre. Bloom owns the clock, cancellation and every counter update.
const Radiance = (() => {
  'use strict';
  const {cos,sin,PI,min,max}=Math, tau=2*PI;
  const unit=t=>min(1,max(0,t)), ease=t=>1-(1-unit(t))**3;
  // The decorative ink is not needed to open a board or draw an actor.
  let ready=false,art,retryAt=0;
  function prepareArt(){
    if(art || Date.now()<retryAt)return;
    const net=typeof navigator!=='undefined' && navigator.connection;
    if(net?.saveData || /^(slow-)?2g$/.test(net?.effectiveType))return;
    art=new Image();
    art.decoding='async';
    art.fetchPriority='low';
    const fail=()=>{art=null;retryAt=Date.now()+5000};
    art.onerror=fail;
    art.onload=async()=>{
      try {await art.decode?.();ready=true} catch {fail()}
    };
    art.src='auras.webp';
  }

  // A run can finish before it ever earns a flourish. Decode only the
  // matching 4 × 3 sheet, and never wait on a network response to pay out.
  const sheets=new Map([
    ['epic',{src:'finish-epic.webp'}],
    ['rescue',{src:'finish-rescue.webp'}],
    ['duet',{src:'finish-duet.webp'}]
  ]);
  function prepareFinish(route) {
    const sheet=sheets.get(route);
    if(!sheet)return;
    if(!sheet.pending) sheet.pending=new Promise(resolve=>{
      const image=new Image();
      image.decoding='async';
      image.onload=async()=>{
        try {
          await image.decode?.();
          const cell=image.naturalWidth/4;
          if(cell>0 && Number.isInteger(cell) && cell*3===image.naturalHeight)sheet.image=image;
        } catch { /* The ink painting and live particles still play. */ }
        resolve(!!sheet.image);
      };
      image.onerror=()=>resolve(false);
      image.src=sheet.src;
    });
    return sheet.pending;
  }

  // Most first moves cannot earn a school. Defer the sheet until a school
  // exists, or the opening beats of a replay if it starts on a paid move.
  let charms,schoolReady=false;
  function prepareSchools() {
    if(charms)return;
    charms=new Image();
    charms.decoding='async';
    charms.fetchPriority='low';
    charms.onload=async()=>{
      try {await charms.decode?.();schoolReady=true} catch { /* keep the cell seal */ }
    };
    charms.src='school-charms.webp';
  }

  function add(parent,tag,cls,content) {
    const el=document.createElement(tag);
    el.className=cls;
    if(content!=null) el.textContent=content;
    parent.append(el);
    return el;
  }
  // The school is a real contribution, independent of the move's finale.
  // Unfold the ornament around the active amount, even for an ordinary clear.
  // Use Bloom's animations so speed, skipping and replay share one lifecycle.
  const gestures={
    gold:['scale(.19,.32) rotate(42deg)','scale(1.08) rotate(-7deg)','rotate(2deg)','translate(22%,-24%) rotate(-18deg)'],
    wood:['translate(-36%,29%) rotate(41deg) scale(.16)','rotate(-8deg) scale(1.05)','rotate(2deg)','translate(-4%,-27%) rotate(-18deg)'],
    tide:['translate(-80%,45%) rotate(-59deg) scale(.52)','rotate(8deg) scale(1.04)','rotate(-6deg)','translate(-54%,28%) rotate(-40deg) scale(.6)'],
    guard:['translateY(-54%) rotate(-14deg) scale(1.6)','rotate(-5deg) scale(.9)','rotate(-7deg)','translateY(5%) rotate(-7deg) scale(1.23)'],
    star:['rotate(-120deg) scale(.16)','rotate(-23deg) scale(1.09)','rotate(12deg)','rotate(95deg) scale(.38)']
  };
  // Shapes underneath the brush extend the motif without repeating the
  // ornament. All paths and pigments are fixed here, never taken from a save.
  const wakes={
    gold:['#ffa52a','M8 9Q22 29 42 29Q24 28 8 9M92 9Q78 29 58 29Q76 28 92 9M43 12A10 10 0 0 1 57 12A8 8 0 0 0 43 12',
      'M23 8Q34 30 51 29T77 8M40 15A11 11 0 0 1 60 15M39 28Q29 28 19 33M61 28Q71 28 81 33'],
    wood:['#42d792','M12 22Q4 21 4 14Q11 14 12 22M21 26Q13 18 20 10Q24 17 21 26M19 26Q10 25 7 31Q12 33 19 26M28 28Q30 23 35 23Q34 27 28 28',
      'M5 15Q16 33 46 27T82 20M21 26Q14 21 20 10M20 26Q10 26 8 30M15 23Q14 17 9 11M12 12h.2M26 12h.3M29 9h.5M25 31h.6'],
    tide:['#3abfea','M2 25Q10 15 16 23Q9 15 5 21Q13 8 27 21T58 26Q38 34 19 23Q10 18 2 25',
      'M3 21Q10 10 20 18T47 28T86 20M11 25Q14 20 20 26T49 30T87 25M6 15h.5M14 12h.8M21 15h.3M24 24h.2'],
    guard:['#ae491b','M31 27L56 19L63 23L73 14L78 17L85 9L97 27L81 24L67 29L57 26Z',
      'M34 27L57 20L63 23L73 14L77 18L85 9L97 27M74 23L85 9L83 18L86 16L89 23M55 29Q70 24 82 27T98 26M29 31Q56 27 86 30'],
    star:['#cda7ff','M6 22Q15 21 15 12Q16 21 24 22Q16 22 15 31Q15 22 6 22M22 11L23 8L24 11L27 12L24 13L23 16L22 13L19 12Z',
      'M5 27C1 11 91 5 94 15C99 31 6 37 5 27M8 14L15 22L23 12L37 18M6 14h2M14 22h2M22 12h2M27 30h1']
  };
  function charm({root,clock,top,art,animate,step,focus}) {
    if(!schoolReady || !Object.hasOwn(gestures,step.school))return;
    const {school,level,label,value}=step;
    const y=art?.focusY ?? (top<50?59:41);
    const layer=add(root,'div','school-charm');
    layer.style.top=y+'%';
    layer.setAttribute('aria-hidden','true');
    const master=level===3;
    if(master) layer.classList.add('master');
    const span=art?Math.min(670,(clock.climax-step.at)/clock.speed):master?640:540;
    // Duet medallions sit at upper right and lower left. Let the ornament
    // unfold at the opposite end of the same brush on a crowded board.
    const left=clock.route==='duet'?y<50:school==='guard';
    if(left!==(school==='guard'))layer.classList.add('reflect');
    const [ink,body,line]=wakes[school];
    const wake=add(layer,'div','charm-wake');
    wake.innerHTML='<svg viewBox="0 0 100 40" fill="'+ink+'" stroke-linecap="round" stroke-linejoin="round">'+
      '<path d="'+body+'" stroke="'+ink+'" stroke-width=".45"/>'+
      '<path d="'+line+'" fill="none" stroke="#fff6bd" stroke-width=".46"/></svg>';
    animate(wake,[{opacity:0,transform:'scale(.28,.06)'},
      {offset:.37,opacity:1,transform:'scale(.98,1.08)'},
      {offset:.71,opacity:.94,transform:'scale(1)'},{opacity:0,transform:'scale(1.1,.48)'}],span);
    // Without a dial this replaces the small floating caption, keeping it
    // clear of the credit flying from the winning point to the score.
    if(!focus) {
      const brush=add(layer,'span','charm-brush'+(ready?' inked':''),label);
      if(school!=='gold')brush.style.left=left?'53%':'47%';
      add(brush,'b','', '+'+value);
      animate(brush,[{opacity:0,scale:'.7'},{opacity:1,offset:.18,scale:'1.06'},
        {opacity:1,offset:.8,scale:'1'},{opacity:0,scale:'.92'}],span);
    }
    const [from,hit,rest,to]=gestures[school];
    for(const side of school==='gold'?['left','right']:[left?'left':'right']) {
      const figure=add(layer,'i','charm-icon '+side);
      animate(figure,[{opacity:0,transform:from},{opacity:1,offset:.23,transform:hit},
        {opacity:1,offset:.68,transform:rest},{opacity:0,transform:to}],span);
    }
    return true;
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

  function create({root,clock,show,plan,xy,black,top,tray,hand,record,animate}) {
    const elemental=show?.grade>=3, full=show?.grade===4;
    if(full)Pageant.prepare(show);
    else prepareFinish(clock.route);
    if(!ready && !elemental) return;
    if(!ready)root.classList.add('dry-ink');
    const {route='epic',items,speed,final,climax,duration}=clock;
    const jade=route==='rescue',blue=route==='duet',gold=route==='epic';
    const big=plan.total>=10000,lasting=(duration-climax)/speed;
    const color=elemental?Pageant.colors[show.id]:jade?'#6affc1':blue?'#8acfff':'#ffc24f';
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
    if(blue && !(full && clock.school)) {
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
    const focusY=full?(top<50?90:10):options.reduce((best,y)=>cost(y)<cost(best)?y:best);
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
    const seal=(clock.best || record) && add(finale,'b','ink-record',record?'生涯新高':'本局新高');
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
      if(clock.school && item.at<=final) focus.classList.toggle('school-ink',item.tag==='school');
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
    if(blue && !full) {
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
    function trail(x,y,cx,cy,u,v,k,len,alpha=1,tip=spark) {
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
      shine(a,b,10,alpha*unit((1+len-k)/len),tip);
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
        ring(px,py,r,.86,1.2);
        for(let i=0;i<32;i++){
          const d=flecks[i];shine(px+r*d.x,py+r*d.y,2+4*d.speed,k*.8);
        }
        shine(px,py,8+34*k);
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
    // Frame 3 is the downbeat. The last recovered stone, not the initial
    // score, opens the lotus. Read one cell at most per draw, even in slow
    // motion or if several beats fall into a single animation frame.
    const sheet=sheets.get(route);
    let last=-100,heavy=false,late=0,locked=false,sequence;
    function unfold(f) {
      if(f<-135)return;
      if(!locked) {
        locked=true;
        sequence=sheet?.image;
      }
      if(!sequence)return;
      const span=min(440,lasting*.62);
      const index=f<0?Math.floor((f+135)/45):min(11,3+Math.floor(f*9/span));
      const cell=sequence.naturalWidth/4;
      const opening=unit((f+135)/135), rise=unit(f/span);
      const settle=unit((f-span)/(lasting-span));
      const scale=.83+.17*ease(opening)+.06*sin(rise*PI)-.025*settle;
      const size=360*scale;
      ctx.globalAlpha=(big?.98:.91)*ease(opening)*(1-.34*settle*settle);
      ctx.drawImage(sequence,index%4*cell,Math.floor(index/4)*cell,cell,cell,
        (360-size)/2,(360-size)/2,size,size);
    }
    // A short inward stroke gives each payoff a direction before impact.
    // Keep the centre quiet during the held number and limit extra work on
    // slower phones. The trails use the same real-time clock as the score.
    function pull(f) {
      const k=unit((f+164)/164);
      if(!k || k>=1)return;
      for(const dir of [-1,1]) {
        if(blue)trail(180+dir*118,180-dir*98,180+dir*89,180+dir*35,180,180,k,.55);
        else if(jade)trail(180+dir*112,304,180+dir*26,332,180,192,k,.43);
        else trail(180+dir*164,77,180+dir*135,177,180,188,k,.56);
      }
    }
    function halo(f) {
      // The two seals send a travelling pulse around the astrolabe.
      const k=unit(f/540);
      if(k>=1)return;
      for(const dir of [-1,1]) {
        const a=PI*(.76+k*1.2),r=116+21*sin(k*PI);
        const x=180+dir*cos(a)*r,y=180+dir*sin(a)*r;
        shine(x,y,27,1-k*k,glow);
        shine(x,y,15,1-k*k);
      }
    }
    const scene=elemental && Pageant.bind({root,show,clock,black,xy,ctx,shine,glow,trail,animate});
    function draw(t) {
      const gap=t-last;
      if(last>=0 && gap>27 && ++late===3)heavy=true;
      const f=(t-climax)/speed;
      if(heavy && gap<29 && (f<0||f>300))return;
      last=t;
      ctx.clearRect(0,0,360,360);
      // Intermediate finishes share the same contact pass as the large
      // scenes. Occlude their ornaments *after* the actor has been drawn.
      if(!full && clock.route)ornaments(t,f);
      if(scene){ctx.save();scene.draw(f,heavy);ctx.restore()}
    }
    function ornaments(t,f) {
      if(t<final)sweep(t);
      if(blue)stars(t,f);
      if(!heavy && f<0)pull(f);
      unfold(f);
      if(f<0)return;
      if(blue)halo(f);
      if(gold && (!sequence || !heavy))wings(f);
      if(jade) {
        spring(f);
        if(f>110 && f<645){
          const u=(f-110)/535;
          ctx.save();ctx.translate(180,293);ctx.scale(1,.26);
          ring(0,0,148*ease(u),1-u,3.2);ctx.restore();
        }
      }
      const k=unit(f/420);
      // The pressure wave, a slower second rim, and fast radial streaks
      // share one canvas. Reduce particles, never the score or flight count.
      if(!scene)ring(180,180,194*ease(k),1-k,5-4*k);
      if(big && f>154)ring(180,180,185*ease((f-154)/580),1-(f-154)/580,2.4);
      const n=heavy?22:sequence?Math.floor(flecks.length*.72):flecks.length;
      ctx.strokeStyle=jade?'#d6ffec':'#fff0af';
      for(let i=0;i<n;i++){
        const p=flecks[i],q=unit(f/p.life);
        if(q===1)continue;
        const R=p.speed*181*ease(q*1.5);
        const x=px+R*p.x,y=py+R*p.y+(jade?-52:49)*q*q;
        if(i%5===0)shine(x,y,8*(1-q)+2,1-q*q);
        else {
          const len=1.5+(big?45:25)*(1-unit(q*2.3))**2;
          ctx.globalAlpha=1-q*q;ctx.lineWidth=.6+p.speed;
          ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+p.x*len,y+p.y*len);ctx.stroke();
        }
      }
      if(!scene && f<170) {
        const a=1-unit(f/170);
        shine(180,180,162,a*.72,glow);shine(180,180,big?130:88,a*.78);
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
      scene?.start();
      for(const {el,at} of seals)animate(el,[{opacity:0,scale:'.46'},
        {opacity:1,offset:.53,scale:'1.13'},{opacity:1,scale:'1'}],228,{delay:at,fill:'forwards'});
      // Delays are in display milliseconds. The same speed scaling is
      // applied once by Bloom.animate to the duration of each motion.
      const compact=lasting<800;
      const pose=k=>'scale('+k+')';
      const at=(offset=0)=>({fill:'forwards',delay:climax+offset*speed});
      animate(wash,[{opacity:0},{opacity:1}],compact?72:105,at());
      const edge=jade?'50% 78%':blue?'22% 74%':'50% 51%';
      animate(picture,[{clipPath:'circle(0% at '+edge+')'},{clipPath:'circle(108% at '+edge+')'}],
        compact?176:blue?296:244,at());
      // Leave the splash visible before the total settles over the water.
      const plunge=full && show.id==='tide';
      if(plunge)animate(words,[{opacity:0},{opacity:1}],104,{...at(61),fill:'both'});
      const impactSize=jade?1.24:big?1.68:1.43;
      animate(count,[{opacity:0,transform:pose(impactSize)},
        {opacity:1,offset:.19,transform:pose(1.1)},{opacity:1,offset:.32,transform:'scale(1.04,.86)'},
        {opacity:1,offset:.53,transform:pose(1.09)},{opacity:1,transform:pose(1)}],
        compact?218:big?380:318,at(big?44:20));
      animate(name,[{opacity:0,transform:'translateY(38%)'},
        {opacity:1,transform:'none'}],compact?105:168,at(compact?78:116));
      if(seal)animate(seal,[{opacity:0,scale:'1.65'}, {opacity:1,scale:'.89',offset:.49},
        {opacity:1,scale:'1'}],154,{...at(compact?148:238),fill:'both'});
      for(const {el} of seals)animate(el,[{opacity:1,scale:'1'},{opacity:0,scale:'.54'}],137,at(-70));
      const outro=compact?73:131;
      animate(root,[{opacity:1},{opacity:0}],outro,{delay:duration-outro*speed,fill:'forwards'});
    }
    function impact(frame) {
      root.classList.add('ink-hit');
      const power=big?.036:full?.031:gold?.021:.015;
      animate(frame,[{transform:'scale(1)'},{offset:.12,transform:'scale('+(1+power)+')'},
        {offset:.29,transform:'scale(.994)'},{offset:.49,transform:'scale('+(1+power*.4)+')'},
        {transform:'scale(1)'}],big?410:292,{easing:'linear'});
    }
    return {draw,strike,start,impact,trigger,focusY,dispose:()=>{scene?.dispose();strip?.remove()}};
  }
  return Object.freeze({create,charm,prepareArt,prepareSchools,prepareFinish});
})();
