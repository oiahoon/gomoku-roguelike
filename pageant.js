// Each settlement has one lead element. The receipt decides it even when
// the headline is replaced by a personal best, or a replay has no run UI.
const Pageant=(()=>{
  'use strict';
  const sheets={tide:'sea-dragon',gold:'fire-phoenix',wood:'spring-tree',guard:'mountain-seal',star:'celestial-dial'};
  const frames=id=>id==='tide'||id==='gold'?36:24;
  const cache=new Map();
  function select(plan,award,before,black) {
    const school=plan.steps.find(e=>e.tag==='school');
    const pair=plan.steps.find(e=>e.tag==='duet');
    const epic=plan.total>=10000;
    const rescue=award.rescued && plan.returned>0;
    const firstPair=pair && black.duets?.some(id=>!before.triggers?.[id]);
    const cross=black.lines.length>1 && plan.skills.length>=3;
    const master=school?.level===3;
    const legend=plan.steps.some(e=>e.tag==='legend');
    // A first school hit and a new four-digit personal best are visible
    // milestones even in runs that never assemble a three-skill mastery.
    const opening=school && !before.school?.hits && !(school.school==='tide' && before.tidePaid);
    const peak=plan.total>=1000 && plan.total>(before.peak||0);
    const grade=epic || rescue || cross || firstPair || opening || peak || master ? 4 :
      pair || school || legend || plan.skills.length>=3 || plan.total>=1000 ? 3 :
      plan.skills.length || plan.multiplier>1 || black.lines.length>1 ? 2 : 1;
    const duet={starfall:'star',wager:'gold',evergreen:'wood',reversal:'guard'}[black.duets?.[0]];
    const id=epic?'gold':rescue?'wood':school?.school ||
      (cross?'tide':duet || (black.omenBonus?'star':plan.total>=1000?'gold':before.school?.id || 'tide'));
    return {id,grade};
  }
  // Keep at most two decoded sheets. A late response never interrupts a
  // running pose. Back off briefly after a failed load so preparing, starting
  // and replaying a scene don't all retry the same offline request.
  function prepare(show) {
    if(!show || show.grade<4 || !Object.hasOwn(sheets,show.id))return;
    const {id}=show;
    const found=cache.get(id);
    if(found && (!found.retryAt || Date.now()<found.retryAt)){
      cache.delete(id);cache.set(id,found);return found.promise;
    }
    if(found)cache.delete(id);
    if(cache.size>=2)cache.delete(cache.keys().next().value);
    const entry={};
    cache.set(id,entry);
    entry.promise=new Promise(resolve=>{
      const img=new Image();
      img.decoding='async';
      const fail=()=>{entry.retryAt=Date.now()+3000;resolve(false)};
      img.onerror=fail;
      img.onload=async()=>{
        try {
          await img.decode?.();
          const cell=img.naturalWidth/6;
          if(!Number.isInteger(cell)||!cell||cell*(frames(id)/6)!==img.naturalHeight)return fail();
          // Keep a decoded surface ready before a tiny first pose is scaled.
          // Decoding a whole WebP on its first draw can consume several frames.
          try {entry.image=await createImageBitmap(img)}
          catch {entry.image=img}
          resolve(true);
        } catch {fail()}
      };
      img.src=sheets[id]+'.webp';
    });
    return entry.promise;
  }
  const {PI,cos,sin,min,max,floor}=Math, tau=2*PI;
  const sat=v=>min(1,max(0,v)), smooth=v=>sat(v)**2*(3-2*sat(v));
  const colors={tide:'#7ceaff',gold:'#ff932b',wood:'#70ffae',guard:'#ffc064',star:'#c3aaff'};
  // Index of the actual downbeat in each Blender action and the amount of
  // the board clock it can occupy. Never extend a turn for an animation.
  const beats={tide:[28,1430,385],gold:[14,800,924],wood:[16,1270,726],
    guard:[15,990,623],star:[16,1070,660]};
  function timing(id,clock){
    const [peak,rise,fall]=beats[id], {climax,duration,speed}=clock;
    const lead=min(rise,climax/speed*.94),tail=(duration-climax)/speed;
    const release=min(fall,tail*.91),end=frames(id)-1;
    return {lead,tail,release,frame:f=>f<0?peak*sat(1+f/lead):peak+(end-peak)*sat(f/release)};
  }
  function glint({root,clock,black,xy,animate}){
    const [x,y]=xy(black.i);
    const glint=document.createElement('i');
    glint.className='element-glint';
    glint.style.left=x+'%';glint.style.top=y+'%';root.append(glint);
    animate(glint,[{opacity:0,scale:'.34'},{offset:.25,opacity:.9,scale:'.85'},{opacity:0,scale:'2'}],
      375,{delay:clock.final-100*clock.speed});
  }
  function bind({root,show,clock,black,xy,ctx,shine,glow,trail,animate}){
    const {id,grade}=show, full=grade===4, color=colors[id];
    const {climax,speed,items}=clock;
    const {lead,tail,release,frame}=timing(id,clock);
    const point=i=>xy(i).map(n=>n*3.6);
    const paths=black.lines.map(line=>line.map(point));
    const [x,y]=point(black.i);
    const wood=root.closest('#wood');
    const stones=[...wood.querySelectorAll('.intersection.occupied')].map(el=>point(Number(el.dataset.i)));
    const land=items.filter(e=>e.kind==='land').map(e=>(e.at-climax)/speed);
    const marks=items.filter(e=>e.kind==='stone').map(e=>[...point(e.i),(e.at-climax)/speed]);
    const origin=[x,y],surface=Currents.start(id,origin,paths);
    const extra=full?200:50,span=min(lead+extra,climax/speed);
    const rear=document.createElement('canvas'),under=rear.getContext('2d');
    rear.width=rear.height=540;under.scale(1.5,1.5);
    const mirror=paths[0][0][0]>paths[0].at(-1)[0] || x>244?-1:1;
    let image,appear=-Infinity,opacity=0,last=-Infinity,active=false;
    function start(){
      const grain=wood.querySelector('#grain');
      for(const canvas of [surface.canvas,rear]){
        canvas.className='element-surface';
        canvas.setAttribute('aria-hidden','true');
      }
      grain.before(surface.canvas);grain.after(rear);
      wood.dataset.element=id;
      root.dataset.power=grade;
      const delay=climax-span*speed;
      animate(grain,[{opacity:1},{offset:.43,opacity:full?.2:.6},{offset:.76,opacity:full?.16:.55},
        {opacity:1}],span+tail,{delay});
      const rim=document.createElement('i');
      rim.className='element-rim';root.append(rim);
      rim.style.color=color;
      animate(rim,[{opacity:0},{offset:.76,opacity:.38},{offset:.88,opacity:.18},{opacity:1}],span,
        {delay,easing:'linear'});
      animate(rim,[{opacity:1},{opacity:0}],tail*.88,{delay:climax});
    }
    function dispose(){
      surface.canvas.remove();rear.remove();delete wood.dataset.element;delete root.dataset.power;
    }
    function ink(c,x,y,r,a,fill){
      c.globalAlpha=sat(a);c.fillStyle=fill;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
    }
    function pose(c,n,u,v,size,a){
      if(!image || a<=0)return;
      const w=(image.naturalWidth||image.width)/6,i=Math.round(n);
      c.save();c.translate(u,v);
      if(id==='tide')c.scale(mirror,1);
      c.globalAlpha=sat(a)*opacity;
      c.drawImage(image,i%6*w,floor(i/6)*w,w,w,-size/2,-size/2,size,size);
      c.restore();
    }
    // Crests curl at the tips. The secondary wave travels back from the
    // frame instead of passing straight through it.
    function breaker(c,u,v,size,dir,alpha,phase){
      if(alpha<=0)return;
      c.save();c.translate(u,v);c.scale(dir*size,size);
      c.globalAlpha=alpha;c.beginPath();
      c.moveTo(-121,36);c.bezierCurveTo(-57,31,-77,-29,-25,-44);
      c.bezierCurveTo(5,-53,39,-39,34,-12);c.bezierCurveTo(21,-34,-10,-20,1,5);
      c.bezierCurveTo(9,25,46,22,63,35);
      const shade=c.createLinearGradient(0,-45,0,42);
      shade.addColorStop(0,'#fcffe7');shade.addColorStop(.14,'#67ece6');
      shade.addColorStop(.47,'#087994');shade.addColorStop(.76,'#053765e0');shade.addColorStop(1,'#02497800');
      c.fillStyle=shade;c.fill();
      for(let k=0;k<7;k++){
        c.globalAlpha=alpha*(k===0?.94:.57);c.strokeStyle=k%2?'#064568':'#cdfff6';c.lineWidth=k?1:2.4;
        c.beginPath();c.moveTo(-124+k*5,31+4*sin(k));
        c.bezierCurveTo(-58+k*4,26,-67+k*2,-35+k*4,-15,-44+k*3);
        c.quadraticCurveTo(23-k*3,-50+k*2,33-k*6,-17+k*4);c.stroke();
      }
      for(let i=0;i<43;i++){
        const p=i/43,d=sin(i*12.37+phase),a=(p-.58)*3.02;
        ink(c,-3+39*sin(a)+7*d,-10-34*cos(a)+5*sin(i*24+phase)-d*d*12,1+i%4,alpha*(.65+.3*d),'#edfff6');
      }
      c.restore();
    }
    function sea(f,n,alpha,heavy){
      const dive=smooth((n-22)/6),size=328+16*sin(n*.115);
      const u=180+(x-180)*dive,v=193+(y-193)*dive;
      const a=alpha*smooth((n+.6)/4)*(1-smooth((n-30)/5));
      const rise=smooth((n-3)/12);
      if(n<10)pose(under,n,u,v,size,a);
      else pose(ctx,n,u,v,size,a);
      for(const dir of [-1,1]){
        const swell=dir===mirror?smooth(n/6):rise;
        const crest=alpha*swell*(1-smooth((n-23)/6));
        breaker(ctx,180-dir*(117+15*sin(n*.24)),306-dir*19-23*swell,1.17,dir,crest,n*.4);
      }
      // Wakes wrap the stones that survived the clear.
      for(const [sx,sy] of stones){
        const elapsed=f-Math.hypot(x-sx,y-sy)*1.37;
        const p=(elapsed/600+4)%1;
        under.globalAlpha=alpha*(1-p)*.79;under.strokeStyle='#abfffb';under.lineWidth=1.6-p;
        under.beginPath();under.ellipse(sx,sy+7,14+25*p,7+13*p,0,.2,PI*1.62);under.stroke();
      }
      if(f<-90)return;
      const k=sat((f+90)/(tail*.96)),rush=1-(1-k)**3;
      for(const dir of [-1,1]){
        const wall=dir===1?360:0;
        const front=x+(wall-x)*rush;
        const height=min(334,max(105,y+38))-47*sin(PI*k);
        const roll=.55+1.32*sin(PI*k);
        breaker(ctx,front-dir*15,height,roll,dir,alpha*sin(PI*k)*(1-smooth((k-.39)/.23)),9*k);
        if(k>.39)breaker(ctx,wall-dir*(15+86*smooth((k-.42)/.58)),height,roll,-dir,
          alpha*sin(PI*k)*smooth((k-.39)/.23),9*k);
      }
      for(let j=0;j<(heavy?47:116);j++){
        const t=sat((k-.003*(j%27))*(1.12+.2*sin(j))),angle=j*2.399;
        const r=(62+j*83%243)*t;
        const px=x+r*cos(angle),py=y+r*sin(angle)-125*4*t*(1-t);
        const radius=(j%4+.5)*(1-t*t);
        if(t>0&&radius>0)ink(ctx,px,py,radius,alpha*(1-t*t),j%3?'#f6fff6':'#69dae5');
      }
    }
    function fire(f,n,alpha,heavy){
      const heat=alpha*(.44+.56*smooth((f+lead)/lead));
      const takeoff=smooth((n-25)/10),rise=smooth(n/13);
      const cx=x+(180-x)*rise,cy=y+(174-y)*rise-272*takeoff+10*sin(n*.31);
      const width=90+252*rise;
      // Ignition starts at every paid intersection. Individual tongues
      // converge on the bird, leaving gaps for the real black and white.
      for(const [px,py,at] of marks){
        const h=smooth((f-at)/240)*heat*(1-smooth((n-8)/6));
        if(h<.03)continue;
        for(let i=0;i<3;i++){
          const a=f*.016+i*2.1+px*.19,dx=sin(a)*11;
          const size=(49+i*15+13*cos(a))*h,base=px+(i-1)*9;
          const g=under.createLinearGradient(0,py-size,0,py+8);
          g.addColorStop(0,'#fc510400');g.addColorStop(.57,['#e62c06','#ff7806','#ffed81'][i]);
          g.addColorStop(1,'#ff5e0300');under.fillStyle=g;under.globalAlpha=h*(.66+.07*i);
          under.beginPath();under.moveTo(base-12,py+6);
          under.bezierCurveTo(base-19,py-size*.47,base+dx*2,py-size*.66,base-dx,py-size);
          under.quadraticCurveTo(base+dx,py-size*.57,base+13,py+3);under.fill();
        }
      }
      shine(cx,cy,width*.57,heat*.81,glow);
      pose(ctx,n,cx,cy,width,smooth(n/4)*(1-takeoff*takeoff));
      for(let i=0;i<(heavy?39:87);i++){
        const s=(i*.817+f*.00095+3)%1;
        const px=180+(i*97%389-195)*(.7+.68*s)+12*sin(i*9+s*5);
        const py=363-s*387+24*cos(i),r=(1+i%4)*sin(PI*s);
        ctx.globalAlpha=heat*sin(PI*s);ctx.fillStyle=i%4?'#fff491':'#ff8720';
        ctx.beginPath();ctx.moveTo(px-r,py);ctx.lineTo(px+sin(i)*8,py-4*r);
        ctx.lineTo(px+r*.6,py);ctx.lineTo(px,py+r);ctx.fill();
      }
      for(const dir of [-1,1])for(let k=0;k<4;k++){
        const t=(f+400-k*73)/675;
        trail(180,298,180+dir*(221-k*17),266,180+dir*142,37+k*14,t,.43,alpha);
      }
    }
    function spring(f,n,alpha,heavy){
      const growth=smooth(n/14),u=x+(180-x)*growth,v=y+(304-y)*growth;
      const size=66+286*growth;
      // Root the trunk at the move, then unfurl toward the centre so a
      // corner rescue has as much room to flower as a central one.
      trail(x,y,x,326,180,304,n/10,.64,alpha);
      pose(ctx,n,u,v-.34*size,size,alpha);
      for(const [i,at] of land.entries()){
        if(f<at)break;
        const age=f-at,k=smooth(age/183);
        const bx=180+sin(i*2.39)*min(131,62+i*18),by=89+sin(i*4.7)*37;
        const r=6*k+4*sin(PI*k);
        shine(bx,by,18+24*(1-k),alpha,glow);
        for(let j=0;j<5;j++){
          ctx.save();ctx.translate(bx,by);ctx.rotate(tau*j/5+i);
          ctx.globalAlpha=alpha;ctx.fillStyle=j%2?'#fff7c5':'#ffccae';
          ctx.beginPath();ctx.ellipse(0,-r*.94,.49*r,r,0,0,tau);ctx.fill();ctx.restore();
        }
        ink(ctx,bx,by,r*.55,alpha,'#ffac39');
      }
      for(let i=0;i<(heavy?24:53);i++){
        const t=(i*.731+f*.00061+3)%1;
        const a=alpha*t*(1-t)*4;
        ctx.save();ctx.globalAlpha=a;ctx.translate(i*129%360+31*sin(t*8+i),-26+t*415);
        ctx.rotate(i+t*6);ctx.fillStyle=i%3?'#ffdfb7':'#a7f090';
        ctx.beginPath();ctx.ellipse(0,0,2.3,5.6,0,0,tau);ctx.fill();ctx.restore();
      }
    }
    function mountain(f,n,alpha,heavy){
      const k=smooth(n/10);
      for(let i=0;i<10;i++){
        const a=i*2.4,r=300*k;
        under.beginPath();under.moveTo(x,y);
        for(let j=1;j<=11;j++){
          const len=r*j/11,angle=a+.106*sin(i*j*25);
          under.lineTo(x+cos(angle)*len,y+sin(angle)*len);
        }
        under.strokeStyle='#291119';under.globalAlpha=alpha;under.lineWidth=4;under.stroke();
        under.lineWidth=1.4;under.strokeStyle='#ffc16d';under.stroke();
      }
      const hammer=sat(f/release);
      const jolt=f>0?sin(f*.075)*6*(1-hammer)**4:0;
      pose(ctx,n,180,152+jolt,354,alpha);
      if(f>=0)for(let j=0;j<(heavy?30:69);j++){
        const p=sat(hammer*(.93+.028*(j%12)));
        const u=180+cos(j*2.4)*269*p,v=203-(82+j*87%145)*p*4*(1-p)+p*p*160;
        ctx.save();ctx.translate(u,v);ctx.rotate(j+p*8);ctx.globalAlpha=alpha*(1-p);
        ctx.fillStyle=j%3?'#693931':'#ffb448';ctx.fillRect(-3,-4,6,3+j%9);
        ctx.fillStyle='#ffeda7';ctx.fillRect(-3,-4,2,4+j%6);ctx.restore();
      }
    }
    function stars(f,n,alpha,heavy){
      for(let i=0;i<(heavy?48:112);i++){
        const x=i*113%360,y=(i*167+11*sin(i*31))%360;
        const k=.55+.43*sin(i+f*.006);
        if(i%5===0)shine(x,y,4+6*k,k*alpha);
        else ink(under,x,y,.62+k*.42,k*alpha,'#ded9ff');
      }
      const orbit=smooth(n/11);
      for(const [i,[u,v]] of marks.entries()){
        const a=i*tau/marks.length+n*.093;
        trail(u,v,u+(x-u)*.65,v+(y-v)*.65,180+127*cos(a),171+127*sin(a),n/17,.74,alpha);
      }
      pose(ctx,n,180,166,340+22*orbit,alpha);
      for(const path of paths){
        ctx.strokeStyle='#ffe6a6';ctx.lineWidth=1.15;ctx.globalAlpha=alpha*.9;
        ctx.beginPath();for(const [u,v] of path)ctx.lineTo(u,v);ctx.stroke();
        for(const [u,v] of path)shine(u,v,23+sin(n+u)*4,alpha);
      }
      for(const [u,v] of stones)shine(u,v,13,alpha*.87);
    }
    const motion={tide:sea,gold:fire,wood:spring,guard:mountain,star:stars}[id];
    function draw(f,heavy){
      if(f < -span)return;
      const t=(f+span)/span,grow=smooth(t*1.54),ebb=smooth((f/tail-.39)/.58);
      const alpha=smooth(t*3.7)*(1-ebb);
      if(!active){active=true;wood.classList.add('element-lit')}
      if(f-last>=(heavy?46:30) || f>=0 && last<0 || ebb===1){
        surface.draw(f/1000,grow,ebb,full?.99:.6);
        last=f;
      }
      if(f>tail*.78 && active)wood.classList.remove('element-lit');
      if(!full && clock.route)return;
      // Allow a late first decode to ease in during the approach. Never
      // pop a stationary hero into the impact or change textures mid-dive.
      if(full && !image && f<-.40*lead){
        image=cache.get(id)?.image;
        if(image)appear=f;
      }
      opacity=smooth((f-appear)/min(118,lead*.31));
      under.clearRect(0,0,360,360);
      motion(f,frame(f),alpha,heavy);
      if(f<0)return;
      const wave=sat(f/min(524,tail*.85)),power=(1-wave)*alpha;
      const r=306*(1-(1-wave)**2);
      if(power>0){
        const u=id==='guard'?180:x,v=id==='guard'?199:y;
        shine(u,v,150,power*power,glow);
        ctx.globalAlpha=power;ctx.lineWidth=1+4*power;ctx.strokeStyle=color;
        ctx.beginPath();ctx.arc(u,v,r,0,tau);ctx.stroke();
        for(let i=0;i<(heavy?16:36);i++){
          const a=i*2.4,reach=r*(.79+.26*sin(i*3.8));
          shine(u+reach*cos(a),v+reach*sin(a),3+(i%4)*3*power,power*sat(wave*7));
        }
      }
    }
    return {start,draw,dispose(){
      wood.classList.remove('element-lit');
      dispose();
    }};
  }
  return Object.freeze({select,prepare,bind,colors,glint,timing});
})();
if(typeof module!=='undefined' && module.exports)module.exports=Pageant;
