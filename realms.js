/* Stage art and the short handoff after white's reply. No state is advanced
   here. The saved position is already final, even if this whole beat is cut. */
const Realms = (() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const clamp = n => Math.max(0,Math.min(1,n));
  const direction = {E:'向右',W:'向左',S:'向下',N:'向上'};
  const realm = stage => Math.min(5, stage || 0);
  const arrival = (i,n) => 360 + 270*i/Math.max(1,n-1);
  function plan(before,after,manual=false) {
    const {stage=0,revive=0,land=0,edge}=after.event;
    const gift = manual ? land : stage+revive+land+(after.event.reserve||0)+(after.event.advance||0)+Number(!!after.event.anchor);
    // A white clear can spend a stone from the stage gift if the bag
    // would otherwise be empty. Don't display a negative count or a phantom drop.
    const count = Math.min(after.bag.length,gift);
    return {count, ...(after.event.anchor && !manual ? {anchor:true}:{}), start:after.bag.length-count, edge, stage:after.stage,
      last:!manual && !!stage && after.stage>=5 && before.bag.length===1,
      edgeText:edge ? direction[edge]+'扩盘 · '+after.w+' × '+after.h : ''};
  }

  let observer;
  function align() {
    const r=$('frame').getBoundingClientRect(), el=$('landscape');
    el.style.setProperty('--crest',Math.round(r.top+scrollY)+'px');
    el.style.setProperty('--foot',Math.round(r.bottom+scrollY)+'px');
    el.style.setProperty('--rim',Math.round(r.right)+'px');
  }
  function scene(stage,ms=0) {
    const host=$('landscape'),prev=host.lastElementChild;
    if(!observer && typeof ResizeObserver!=='undefined'){
      align();
      observer=new ResizeObserver(align);
      for(const el of [document.body,$('table'),$('frame')]) observer.observe(el);
      window.addEventListener('resize',align);
    }else if(!observer) align();
    const view=String(realm(stage));
    if(prev?.dataset.view===view) return;
    document.body.dataset.realm=view;
    const layer=document.createElement('div');
    layer.className='realm';
    layer.dataset.view=view;
    layer.innerHTML='<div class="realm-ground"></div><div class="realm-sky"><i class="realm-mist"></i></div>';
    host.replaceChildren(layer);
    if(!ms || !prev || !layer.animate) return;
    host.prepend(prev);
    // The wash arrives first, then the foreground drifts across the ridge.
    // All movement ends within the existing stock handoff. No idle loop.
    const sky=layer.lastElementChild, mist=sky.firstElementChild;
    const move=(el,from,to,duration)=>el.animate([from,to],{duration,easing:'cubic-bezier(.2,.55,.28,1)'});
    const motions=[
      move(layer,{opacity:0},{opacity:1},ms),
      move(sky,{transform:'scale(1.055)'},{transform:'none'},ms*1.75),
      move(mist,{transform:'translateX(-12%)',opacity:1},{transform:'none'},ms*2.7)
    ];
    return ()=>{for(const a of motions) a.cancel(); prev.remove()};
  }

  // Inverse of the engine's remap. A single transform moves the new grid,
  // all pieces, board markers and trace together, even on a rectangular board.
  function expansion(from,to,edge,unit) {
    const scale=unit(from)/unit(to), x=edge==='E'?1:edge==='W'?-1:0,
      y=edge==='S'?1:edge==='N'?-1:0;
    return {dx:x*unit(from)/2,dy:y*unit(from)/2,scale,
      inset:50-((x?to.w:to.h)-3)*unit(to)/2};
  }
  function spread(from,to,edge,unit,tween,start,trash) {
    const {dx,dy,scale,inset}=expansion(from,to,edge,unit);
    const vertical=!!dx, side=['N','E','S','W'].indexOf(edge);
    const transform='translate('+dx+'%,'+dy+'%) scale('+scale+')';
    const timing={duration:400,delay:start,easing:'cubic-bezier(.25,.02,.18,1)'};
    for(const el of [$('grain'),$('board'),$('rays')]){
      tween(el,[{transform},{transform:'none'}],timing);
    }
    const crop=[0,0,0,0];
    crop[side]=inset-.12;
    tween($('grain'),[{clipPath:'inset('+crop.join('% ')+'%)'},{clipPath:'inset(0% 0% 0% 0%)'}],timing);
    // Carry a narrow line of gilt with the extending ends of the grid.
    // Its parent shares the inverse transform with the stones.
    const step=unit(to), length=((vertical?to.h:to.w)-1)*step;
    const line=document.createElement('span');
    line.className=vertical?'opening-line opening-column':'opening-line';
    const margin=inset-step;
    line.style.cssText=vertical ?
      'width:1.5px;height:'+length+'%;top:'+(50-length/2)+'%;'+(dx>0?'right:':'left:')+margin+'%' :
      'height:1.5px;width:'+length+'%;left:'+(50-length/2)+'%;'+(dy>0?'bottom:':'top:')+margin+'%';
    // Illuminate the intersections along the opening edge as one strip.
    // The CSS percentage tracks rectangular grids without a per-cell effect.
    line.style.setProperty('--nodes',vertical?to.h:to.w);
    $('board').prepend(line);
    trash.push(()=>line.remove());
    const shift=(dx>0||dy>0?-1:1)*step*$('board').clientWidth/100;
    tween(line,[{transform:'translate'+(vertical?'X':'Y')+'('+shift+'px)'},{transform:'none'}],timing);
    tween(line,[{opacity:0},{opacity:1,offset:.26},{opacity:.9,offset:.8},{opacity:0}],{delay:start,duration:500});
    const axes=$('board').querySelectorAll('.axis');
    const extra={N:to.w,E:to.w-1,S:to.w+to.h-1,W:0}[edge];
    tween(axes[extra],[{opacity:0},{opacity:1}],{delay:start+150,duration:210});
    // Keep the numbering outside the old top/left edge until it opens up.
    if(dx<0 || dy<0){
      const pad=unit(to)*$('board').clientWidth/100;
      for(const el of Array.from(axes).slice(vertical?to.w:0,vertical?undefined:to.w)){
        tween(el,[{transform:'translate(-50%,-50%) translate('+(vertical?pad:0)+'px,'+(vertical?0:pad)+'px)'},
          {transform:'translate(-50%,-50%)'}],timing);
      }
    }
    for(const el of $('board').querySelectorAll('.omen')){
      tween(el,[{opacity:0},{opacity:1}],{delay:start+260,duration:170});
    }
  }
  function overlay(cls,rect,trash) {
    const el=document.createElement('div');
    el.className=cls;
    el.setAttribute('aria-hidden','true');
    Object.assign(el.style,rect);
    document.body.append(el);
    trash.push(()=>el.remove());
    return el;
  }
  function brush(edge,r,tween,trash,start) {
    const side=edge==='W'||edge==='E';
    const x=edge==='E'?r.right-6:r.left+5, y=edge==='S'?r.bottom-6:r.top+5;
    const length=(side?r.height:r.width)-10;
    const rail=overlay('rim-light',{left:x+'px',top:y+'px',width:(side?2:length)+'px',
      height:(side?length:2)+'px',transformOrigin:side?'50% 100%':'100% 50%'},trash);
    const axis=side?'Y':'X';
    tween(rail,[{transform:'scale'+axis+'(.001)',opacity:0},{opacity:1,offset:.09},
      {transform:'scale'+axis+'(1)',opacity:1,offset:.6},{opacity:0}],{delay:start+150,duration:500});
  }

  // Two local surfaces, both discarded on handoff. Gifts fly over the HUD.
  // The last stone breaks inside the painted sky, behind controls and pieces.
  function surface(host,cls,left,top,w,h,trash) {
    if(w<=0 || h<=0) return;
    const ctx=document.createElement('canvas').getContext('2d');
    if(!ctx) return;
    const c=ctx.canvas,d=Math.min(devicePixelRatio,2);
    c.className=cls;
    c.setAttribute('aria-hidden','true');
    c.width=w*d;c.height=h*d;
    c.style.cssText='left:'+left+'px;top:'+top+'px;width:'+w+'px;height:'+h+'px';
    host.append(c);trash.push(()=>c.remove());ctx.scale(d,d);
    ctx.globalCompositeOperation='lighter';
    const tau=Math.PI*2;
    const halo=(a,b,size,color)=>{
      const light=ctx.createRadialGradient(a,b,0,a,b,size);
      light.addColorStop(0,color);light.addColorStop(1,'transparent');
      ctx.fillStyle=light;ctx.fillRect(a-size,b-size,size*2,size*2);
    };
    const star=(a,b,size,alpha)=>{
      ctx.globalAlpha=clamp(alpha);ctx.fillStyle='#fff5ca';
      ctx.beginPath();
      for(let j=0;j<8;j++){
        const angle=tau*j/8,rad=j%2?.18*size:size;
        ctx.lineTo(a+rad*Math.cos(angle),b+rad*Math.sin(angle)*1.34);
      }
      ctx.closePath();ctx.fill();
    };
    return {ctx,halo,star};
  }
  function starfall(trash) {
    const sky=$('landscape').lastElementChild.lastElementChild;
    const w=Math.min(640,sky.offsetWidth),h=Math.min(220,sky.offsetHeight);
    const left=Math.min(sky.offsetWidth-w,sky.offsetWidth*.6-w*.5);
    const paint=surface(sky,'realm-starfall',left,0,w,h,trash);
    if(!paint) return;
    const {ctx,halo,star}=paint;
    return t=>{
      if(t<620) return;
      ctx.clearRect(0,0,w,h);
      // Contact at 950 ms is the existing low drum. The light skims along
      // the mountain silhouettes instead of vanishing above a short screen.
      const p=clamp((t-620)/330),age=clamp((t-950)/200);
      const a=w*(.13+.46*p),b=h*(1-.63*p),fade=1-age*age;
      ctx.globalAlpha=p*fade;
      halo(a,b,18+age*68,'#ffbd56');
      ctx.lineWidth=1.7;ctx.beginPath();ctx.moveTo(w*.11,h);
      ctx.quadraticCurveTo(w*.36,h*.64,a,b);
      ctx.strokeStyle='#ffdc90';ctx.stroke();
      star(a,b,3+8*p+11*age,p*fade);
      if(t<950) return;
      const spread=1-(1-age)**3;
      ctx.lineWidth=1.2;ctx.strokeStyle='#ffebac';ctx.globalAlpha=fade*.83;
      ctx.beginPath();ctx.ellipse(a,b,w*.38*spread,h*.31*spread,-.08,0,Math.PI*2);ctx.stroke();
      for(let i=0;i<48;i++){
        const theta=i*2.4,v=spread*(.21+(i*13%19)/23);
        const dx=Math.cos(theta)*v*w*.41,dy=Math.sin(theta)*v*h*.55;
        const alpha=fade*(.7+.3*Math.cos(i+age*3));
        ctx.globalAlpha=alpha;ctx.lineWidth=i%3?.8:1.6;
        ctx.beginPath();ctx.moveTo(a+dx*.57,b+dy*.57);ctx.lineTo(a+dx,b+dy);
        ctx.strokeStyle=i%3?'#ffdf97':'#c4ffff';ctx.stroke();
        star(a+dx,b+dy,1.2+i%4,alpha);
      }
    };
  }
  function giftBounds(r,stock,viewport) {
    const portrait=stock.bottom<=r.top;
    const x=stock.left+stock.width*.5, y=stock.top+stock.height*.5;
    // On desktops start in the gap beside the frame, clear of its last file.
    const left=portrait?Math.max(0,r.left-16):Math.max(0,r.right,x-200);
    const w=Math.min(viewport-left,portrait?r.width+32:330);
    const top=portrait?Math.max(0,y-44):Math.max(0,y-74);
    const h=portrait?r.top-top:155;
    return {left,top,w,h,X:x-left,Y:y-top};
  }
  function skyEffects(r,stock,info,trash) {
    const {left,top,w,h,X,Y}=giftBounds(r,stock,innerWidth);
    const burst=info.last?starfall(trash):null;
    const paint=surface(document.body,'crossing-sky',left,top,w,h,trash);
    if(!paint) return burst;
    const {ctx,halo,star}=paint,tau=Math.PI*2;
    return t=>{
      ctx.clearRect(0,0,w,h);
      for(let i=0;i<info.count;i++){
        const violet=info.anchor && i===info.count-1;
        const p=(t-arrival(i,info.count)+305)/305;
        if(p<0 || p>1.34) continue;
        if(p>=1){ctx.globalAlpha=(1.34-p)*2;halo(X,Y,24*p,'#72ffc2');continue}
        const a=X-Math.min(X-9,w*(.54-i*.043))*(1-p);
        const b=Y+(h-Y-9)*(1-p)*(1-.18*p)+Math.sin(Math.PI*p)*(i%2?5:1);
        ctx.globalAlpha=clamp(6*p);halo(a,b,violet?23:16,violet?'#cf85ff':'#57ffd4');
        ctx.lineWidth=1.25;ctx.strokeStyle=violet?'#f5ddff':'#a6ffed';
        ctx.beginPath();ctx.arc(a,b,5,0,tau);ctx.stroke();
        ctx.fillStyle='#f6ffec';ctx.beginPath();ctx.arc(a-1,b-1,3,0,tau);ctx.fill();
        for(let j=1;j<6;j++)star(a-j*4,b+j*2,2.9-j*.42,clamp(6*p)*(1-j/6));
      }
      burst?.(t);
    };
  }
  // Carry light only from intersections actually emptied by the clear.
  // Reuse the existing handoff clock. At most five compositor-only sprites
  // cross the board, regardless of the size of the refill or display density.
  function gather(black,stock,info,tween,trash) {
    const ids=black.removed, count=Math.min(5,ids.length);
    const points=Array.from({length:count},(_,i)=>{
      const j=ids[Math.round(i*(ids.length-1)/Math.max(1,count-1))];
      const box=$('board').querySelector('[data-i="'+j+'"]').getBoundingClientRect();
      return [box.left+box.width/2,box.top+box.height/2];
    });
    points.forEach(([x,y],i)=>{
      const dx=stock.left+stock.width/2-x, dy=stock.top+stock.height/2-y;
      const mote=overlay('supply-mote',{left:x+'px',top:y+'px'},trash);
      const end=arrival(Math.round(i*(info.count-1)/Math.max(1,count-1)),info.count);
      tween(mote,[
        {opacity:0,transform:'scale(.45)'},
        {opacity:1,transform:'scale(1.3)',offset:.15},
        {opacity:.95,transform:'translate('+dx*.6+'px,'+(dy*.64-18)+'px) scale(.8)',offset:.68},
        {opacity:0,transform:'translate('+dx+'px,'+dy+'px) scale(.25)'}
      ],{duration:350,delay:end-350});
    });
  }
  async function cross({before,after,manual=false,unit,stockUI,reduced,quick,black}) {
    const info=plan(before,after,manual);
    const stop=black?.refill && !after.event.stage && !manual;
    const rate=quick?650/1150:1, start=manual || stop?0:500;
    const duration=reduced?(manual?0:stop?300:850):(start+650)*rate;
    const notice=$('phase').parentElement, trash=[];
    const tween=(el,frames,opts)=>{
      const a=el.animate(frames,{...opts,duration:opts.duration*rate,delay:(opts.delay||0)*rate,fill:'both'});
      trash.push(()=>a.cancel());
    };
    document.body.classList.add('crossing-active');
    notice.classList.add('crossing-note');
    let cancel,raf;
    try{
      const clear=scene(after.stage,reduced?0:340*rate);
      if(clear) trash.push(clear);
      if(document.hidden) return;
      if(!duration){Sfx.crossing({...info,manual,reduced:true});return}
      const r=$('frame').getBoundingClientRect(),stock=$('stock').getBoundingClientRect();
      const motion=!reduced && !!notice.animate;
      let paint;
      if(motion){
        if(info.edge){
          spread(before,after,info.edge,unit,tween,start,trash);
          brush(info.edge,r,tween,trash,start);
        }
        if(info.count) {
          if(!manual && black?.refill) gather(black,stock,info,tween,trash);
          paint=skyEffects(r,stock,info,trash);
        }
        if(info.last && stock.bottom<=r.top) {
          const pool=overlay('star-reflection',{left:r.left+'px',top:r.bottom+'px',width:r.width+'px',
            height:Math.min(90,innerHeight-r.bottom)+'px'},trash);
          tween(pool,[{opacity:0},{opacity:1,offset:.38},{opacity:0}],{delay:830,duration:320});
        }
        if(info.last || info.stage>=5 && !manual && !after.event.advance) {
          const rim=overlay('star-tide',{left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px'},trash);
          tween(rim,[{opacity:0},{opacity:info.last?1:.55,offset:.5},{opacity:0}],{delay:750,duration:400});
        }
        tween(notice,[{opacity:.35,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:210});
      }
      stockUI(motion?info.start:after.bag.length);
      cancel=Sfx.crossing({...info,manual,quick,reduced:!motion});
      const origin=performance.now();
      await new Promise(resolve=>{
        const stop=()=>{cancel?.();resolve()};
        const hide=()=>{if(document.hidden)stop()};
        document.addEventListener('visibilitychange',hide);
        window.addEventListener('pagehide',stop);
        window.addEventListener('orientationchange',stop);
        trash.push(()=>{
          document.removeEventListener('visibilitychange',hide);
          window.removeEventListener('pagehide',stop);
          window.removeEventListener('orientationchange',stop);
        });
        let received=0;
        function run() {
          try{
            const elapsed=performance.now()-origin;
            if(elapsed>=duration) return resolve();
            const time=elapsed/rate;
            if(motion){
              while(received<info.count && time>=arrival(received,info.count)) stockUI(info.start + ++received);
              paint?.(time);
            }
            raf=requestAnimationFrame(run);
          }catch(err){stop();console.warn('Crossing interrupted',err)}
        }
        run();
      });
    }finally{
      cancelAnimationFrame(raf);
      for(const clean of trash) clean();
      stockUI(after.bag.length);
      notice.classList.remove('crossing-note');
      document.body.classList.remove('crossing-active');
    }
  }
  return Object.freeze({realm,scene,arrival,plan,expansion,giftBounds,cross});
})();
if(typeof module!=='undefined' && module.exports) module.exports=Realms;
