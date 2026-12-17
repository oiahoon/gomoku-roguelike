// Visual coordinates are in the board's 0–100 space. No rule or RNG reads.
const Impact = (() => {
  function svg(parent, tag, attrs) {
    const el = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
    parent.append(el);
    return el;
  }

  // Reconstruct the forecast dashes, then scatter them away from the break.
  function fracture(canvas, [[x,y],[endX,endY]], [tx,ty], ms) {
    const len = Math.hypot(endX-x,endY-y);
    if (!len) return;
    const dx=(endX-x)/len, dy=(endY-y)/len;
    for (let n=0; n*2.7<len; n++) {
      const a=x+dx*n*2.7, b=y+dy*n*2.7;
      const dist=Math.hypot(a-tx,b-ty);
      const spread=(n%2 ? 1 : -1)*(2+(n*7)%5);
      const ink = svg(canvas,'path',{
        class:'break-ink', d:`M${a} ${b} l${dx*1.4} ${dy*1.4}`
      });
      ink.style.setProperty('--drift',`translate(${(a-tx)*.08-dy*spread}px,${(b-ty)*.08+dx*spread}px) rotate(${spread*11}deg)`);
      ink.style.animationDelay = ms*Math.min(.27,dist*.004)+'ms';
    }
  }

  function interrupt(root,canvas,{from,to,lines=[],chain},ms,still) {
    const [x,y]=to;
    if (!still) {
      for (const line of lines) fracture(canvas,line,from,ms);
      for (const r of [22,14]) svg(canvas,'circle',{cx:x,cy:y,r,class:'ward-wave'});
    }
    // Echo the four arms of the lock stone. Leave its actual glyph visible.
    const seal=svg(canvas,'g',{transform:`translate(${x} ${y})`});
    if (chain>1) {
      // A second, gilded outline links the four tips of the jade seal.
      svg(seal,'path',{class:'ward-knot',pathLength:1,d:'M0 -10 10 0 0 10 -10 0 Z'});
    }
    svg(seal,'circle',{r:5.6,class:'ward-ring'});
    for (const a of [0,90,180,270]) {
      const arm=svg(seal,'g',{transform:`rotate(${a})`});
      svg(arm,'path',{class:'ward-ray',d:'M0 -5.1 L1.1 -7 0 -10 -1.1 -7 Z'});
    }
    const banner=document.createElement('div');
    banner.className='ward-banner'+(chain>1?' ward-chain':'');
    banner.style.top=y<50?'76%':'24%';
    const title=chain>1 ? `连续阻断 <b>×${chain}</b>` : '成功阻断';
    banner.innerHTML=`<strong>${title}</strong><i></i><span>再落一子</span>`;
    root.append(banner);
  }

  function redirect(canvas,[x,y],[u,v],still) {
    const dx=u-x,dy=v-y;
    if (!still) {
      // Curve inward from the board edge. A narrow glint follows the response.
      const bend=((50-x)*dy-(50-y)*dx>0?1:-1)*.20;
      const d=`M${x} ${y} Q${(x+u)*.5+bend*dy} ${(y+v)*.5-bend*dx} ${u} ${v}`;
      svg(canvas,'path',{d,pathLength:1,class:'reply-trail'});
      svg(canvas,'path',{d,pathLength:1,class:'reply-spark'});
    }
    svg(canvas,'circle',{class:'reply-ring',cx:u,cy:v,r:5.8});
  }

  function show({kind,from,to,lines,quick=false,reduce=false,chain=1}) {
    const host=document.getElementById('effects');
    const lock=kind==='interrupted';
    if (!host || (!lock && kind!=='redirected') || !from || !to) return 0;
    if (!Number.isSafeInteger(chain) || chain<1) chain=1;
    const ms=reduce ? (lock?440:185) : lock ? (quick?530:850) : (quick?270:450);
    const root=document.createElement('div');
    root.className='reply-effect'+(reduce?' still':'');
    root.setAttribute('aria-hidden','true');
    root.style.setProperty('--cue',ms+'ms');
    const canvas=svg(root,'svg',{viewBox:'0 0 100 100',width:'100%',height:'100%'});
    if (lock) interrupt(root,canvas,{from,to,lines,chain},ms,reduce);
    else redirect(canvas,from,to,reduce);
    host.append(root);
    setTimeout(()=>root.remove(),ms);
    Sfx.play(!lock?'reroute':chain>1?'chain':'interrupt',quick || reduce);
    return ms;
  }
  return Object.freeze({show});
})();
