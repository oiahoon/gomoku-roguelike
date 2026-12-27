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
  function edges([x,y],paths){
    return paths.flatMap(path=>{
      const [a,b]=path[0],[u,v]=path.at(-1);
      const d=Math.hypot(u-a,v-b);
      return [-1,1].map(sign=>{
        const dx=sign*(u-a)/d,dy=sign*(v-b)/d;
        const end=min(dx>0?(360-x)/dx:dx<0?-x/dx:Infinity,dy>0?(360-y)/dy:dy<0?-y/dy:Infinity);
        return {dx,dy,end};
      });
    });
  }
  const passage=tail=>min(540,tail*.86);
  // Returned stones open blossoms on actual branch pads
  // of render-elements.py. Sound and petals use the same projection.
  const twigs=[[-119,21],[-103,60],[57,74],[98,48],[-71,97],[65,111],[2,123],[116,12],[-27,82]];
  function branch(x,y,n,i=0){
    const u=min(210,max(150,x)),v=min(314,max(258,y));
    const size=min(350,v*1.16)*(.59+.41*smooth(n/12));
    const rootX=x+(u-x)*smooth(n/4),rootY=y+(v-y)*smooth(n/4);
    const cy=rootY-size*119/360;
    const [dx,dy]=twigs[i%twigs.length],j=floor(i/twigs.length);
    return {rootX,rootY,cy,size,
      bx:rootX+(dx+sin(n*.47+i)*2.9+12*sin(j*3.8))*size/360,
      by:cy-(dy+cos(n*.37+i*2)*1.6-11*j)*size/360};
  }
  // A replay may be rectangular or played in slow motion. Keep the sound
  // positions in board space and the action durations in unscaled time.
  function score(show,clock,black,xy){
    const at=i=>xy(i).map(p=>p/100);
    const {lead,release,tail,frame}=timing(show.id,clock);
    const origin=at(black.i),lines=black.lines.map(line=>line.map(at));
    const px=p=>p.map(value=>value*360);
    const echoes=edges(px(origin),lines.map(line=>line.map(px))).map(({dx,end})=>({
      x:sat(origin[0]+dx*end/360),ms:passage(tail)*(.225+end/535)
    }));
    const buds=show.id==='wood'?clock.items.filter(e=>e.kind==='land').map((e,i)=>{
      const n=frame((e.at-clock.climax)/clock.speed);
      return sat(branch(...px(origin),n,i).bx/360);
    }):[];
    return {...show,climax:clock.climax,speed:clock.speed,lead,release,tail,origin,lines,echoes,buds,
      points:clock.items.filter(e=>e.kind==='stone').map(e=>at(e.i))};
  }
  // The same crest crosses the lacquer, the pieces and the frame. Scale
  // travel to fit the *existing* recovery window, even on short clears.
  function crest(f,tail,distance){
    const age=f/passage(tail)-distance/535;
    if(age<=0 || age>=.45)return 0;
    return sin(PI*age/.45)**2;
  }
  // Bake one curved highlight per settlement. A hard circular stroke on
  // ivory looks like an outline, especially when a piece is only 20 px.
  function glaze(color){
    const tile=document.createElement('canvas'),c=tile.getContext('2d');
    tile.width=tile.height=72;
    const g=c.createRadialGradient(24,36,8,24,36,48);
    g.addColorStop(0,'#01092042');g.addColorStop(.38,'#06091c30');
    g.addColorStop(.57,color+'08');g.addColorStop(.79,color+'76');
    g.addColorStop(.92,color+'ea');g.addColorStop(1,'#fffbd9');
    c.fillStyle=g;c.beginPath();c.arc(36,36,35.7,0,tau);c.fill();
    return tile;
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
    const cell=point(1)[0]-point(0)[0],radius=cell*.397;
    const removed=new Set(black.removed);
    const pieces=[];
    for(const el of wood.querySelectorAll('#board .intersection.occupied')){
      const i=Number(el.dataset.i),stone=el.querySelector('.stone');
      if(!stone)continue;
      const [u,v]=point(i),d=Math.hypot(u-x,v-y);
      pieces.push({stone,u,v,d,gone:removed.has(i),
        white:stone.classList.contains('white'),dx:0,dy:0});
    }
    const stones=pieces.filter(p=>!p.gone).map(p=>[p.u/360,p.v/360]);
    const land=items.filter(e=>e.kind==='land').map(e=>(e.at-climax)/speed);
    const marks=items.filter(e=>e.kind==='stone').map(e=>[...point(e.i),(e.at-climax)/speed]);
    const origin=[x,y],bounds=xy(0).map(p=>p/100);
    const surface=Currents.start(id,origin,paths,stones,cell/360,bounds);
    const extra=full?200:50,span=min(lead+extra,climax/speed);
    const rear=document.createElement('canvas'),under=rear.getContext('2d');
    rear.width=rear.height=540;under.scale(1.5,1.5);
    under.lineCap='round';
    const clearAt=(clock.final-climax)/speed;
    const cast=document.createElement('canvas'),shade=cast.getContext('2d');
    const sheen=glaze(color);
    const sky=document.createElement('canvas'),reflection=sky.getContext('2d');
    sky.width=sky.height=76;
    cast.width=cast.height=76;
    let shadowFrame=-1,reflectionLight=0;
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
      animate(grain,[{opacity:1},{offset:.43,opacity:full?.51:.72},{offset:.76,opacity:full?.42:.63},
        {opacity:1}],span+tail,{delay});
    }
    function dispose(){
      for(const p of pieces)if(p.moved)p.stone.style.removeProperty('translate');
      surface.canvas.remove();rear.remove();delete wood.dataset.element;delete root.dataset.power;
    }
    function ink(c,x,y,r,a,fill){
      c.globalAlpha=sat(a);c.fillStyle=fill;c.beginPath();c.arc(x,y,r,0,tau);c.fill();
    }
    // Cache a tiny silhouette from each Blender pose. It is projected on
    // the wood underneath the stones. The full-resolution actor sits above
    // them, then the foreground stones cut back into its silhouette.
    function pose(n,u,v,size,a,lift){
      if(!image || a<=0)return;
      const w=(image.naturalWidth||image.width)/6,i=Math.round(n);
      const sx=i%6*w,sy=floor(i/6)*w,flip=id==='tide'?mirror:1;
      if(shadowFrame!==i){
        reflection.clearRect(0,0,76,76);
        reflection.drawImage(image,sx,sy,w,w,0,0,76,76);
        shade.clearRect(0,0,76,76);
        shade.drawImage(sky,0,0);
        shade.globalCompositeOperation='source-in';
        shade.fillStyle='#0b101b';shade.fillRect(0,0,76,76);
        shade.globalCompositeOperation='source-over';
        shadowFrame=i;
      }
      reflectionLight=sat(a)*opacity;
      under.save();under.translate(u+lift*.32,v+lift);under.scale(flip,1);
      under.globalAlpha=reflectionLight*(id==='gold'?.27:.6);
      under.drawImage(cast,-size/2,-size/2,size,size);
      under.restore();
      ctx.save();ctx.translate(u,v);ctx.scale(flip,1);
      ctx.globalAlpha=reflectionLight;
      ctx.drawImage(image,sx,sy,w,w,-size/2,-size/2,size,size);
      // Light bleeds out from the actual wings, particularly as they
      // open. A second pass of the small colour proxy keeps the edges soft.
      if(firelight || id==='star'){
        ctx.globalCompositeOperation='lighter';
        ctx.globalAlpha=reflectionLight*(firelight?.29:.095);
        ctx.drawImage(sky,-size*.508,-size*.508,size*1.016,size*1.016);
      }
      ctx.restore();
    }
    const tide=id==='tide',firelight=id==='gold',stonefall=id==='guard';
    // A moving key light follows the dragon's snout, the bird's chest,
    // the descending seal, the canopy or the outer star.
    let lx=x,ly=y;
    function light(u,v,amount,size){
      lx=u;ly=v;
      under.globalAlpha=sat(amount);under.drawImage(glow,u-size,v-size,size*2,size*2);
    }
    function arc(c,u,v,r,angle,range,width,fill,a){
      c.globalAlpha=sat(a);c.strokeStyle=fill;c.lineWidth=width;
      c.beginPath();c.arc(u,v,r,angle-range,angle+range);c.stroke();
    }
    // Thin points of contact run back down the lines of the clear. The
    // frame lights only where the travelling front actually meets an edge.
    const rails=edges(origin,paths);
    function ripple(f,a){
      const k=f/passage(tail);
      if(k<0 || k>1)return;
      for(const {dx,dy,end} of rails){
        const head=min(end,k*535),back=max(0,k*535-106);
        if(back<head){
          under.beginPath();under.moveTo(x+dx*back,y+dy*back);under.lineTo(x+dx*head,y+dy*head);
          under.strokeStyle=color;under.globalAlpha=a*.39;under.lineWidth=4;under.stroke();
          under.strokeStyle='#fff9cf';under.lineWidth=1.1;under.stroke();
          shine(x+head*dx,y+head*dy,22,a*.83,glow);
        }
        const hit=crest(f,tail,end);
        if(hit>0)shine(x+end*dx,y+end*dy,96,a*hit,glow);
      }
    }
    // The DOM keeps the real stones, including their skill inlays. Leave
    // the receipt's transform animation intact, and translate only by a
    // fraction of each stone's own diameter. No layout reads during play.
    function contact(f,n,a,heavy){
      const water=tide && full;
      const size=radius*2;
      const dive=tide?smooth((n-22)/6):0;
      const air=tide?smooth((n-4)/11)*(1-dive):firelight?smooth(n/13):0;
      for(const p of pieces){
        const {u,v,d,gone,white}=p;
        if(gone && f>=clearAt+136)continue;
        const pulse=crest(f,tail,d);
        const lightDistance=Math.hypot(lx-u,ly-v);
        const near=1-smooth(lightDistance/175);
        const local=a*(gone?1-smooth((f-clearAt)/136):1);
        const level=local*(full?1:.62);
        if(!gone){
          const radial=pulse*(stonefall?.145:.092);
          const swell=water?.085*sin(.011*f-d*.046):0;
          const dx=radius*level*((u-x)/(d||1)*radial+swell*.38);
          const dy=radius*level*((v-y)/(d||1)*radial+swell-pulse*(stonefall?.22:.144)-.08*near);
          if(Math.abs(dx-p.dx)+Math.abs(dy-p.dy)>.19){
            p.dx=dx;p.dy=dy;p.moved=true;
            p.stone.style.translate=(100*dx/size).toFixed(1)+'% '+(100*dy/size).toFixed(1)+'%';
          }
        }
        if(local<.018)continue;
        const sx=u+p.dx,sy=v+p.dy,r=radius;
        // Nearer pieces occlude low-flying tails, branch roots, the
        // mountain's lower slopes and the far half of the revolving dial.
        const edge=tide?smooth((v-ly+65)/86)*(1-air):
          firelight?smooth((v-ly-21)/84)*(1-air):
          id==='wood'?smooth((v-ly-57)/53):stonefall?smooth((v-ly+56)/73):
          smooth((v-center[1]+40)/73);
        if(edge>.03){
          ctx.globalCompositeOperation='destination-out';
          ink(ctx,sx,sy,r+.4,local*edge,'#fff');
          ctx.globalCompositeOperation='source-over';
        }
        const angle=Math.atan2(ly-sy,lx-sx);
        const reflect=level*(.57+.43*near+.34*pulse);
        const lit=reflect*(.47+.53*edge);
        const px=sx+cos(angle)*r*.76,py=sy+sin(angle)*r*.76;
        ctx.save();ctx.translate(sx,sy);ctx.rotate(angle);
        ctx.globalAlpha=sat(lit);ctx.drawImage(sheen,-r,-r,size,size);
        ctx.restore();
        if(!heavy && !white && !gone && reflectionLight>0 && lit>.26){
          ctx.save();ctx.translate(sx+(px-sx)*.37,sy+(py-sy)*.37);
          ctx.scale(tide?mirror:1,-1);
          ctx.globalAlpha=reflectionLight*lit*.42;
          ctx.drawImage(sky,-r*.68,-r*.5,r*1.36,r);
          ctx.restore();
        }
        if(!heavy||pulse>.2)shine(px,py,r*.78,lit*.8,glow);
        if(pulse>.05||near>.44)ink(ctx,px,py,r*.072,lit*(pulse+near),'#ffffeb');
        if(gone)continue;
        const shadow=level*(.42+.2*pulse);
        under.beginPath();under.ellipse(u+1,v+r*.43,r*1.12,r*.79,0,0,tau);
        under.fillStyle='#080d1a';under.globalAlpha=shadow;under.fill();
        if(water){
          const z=sin(f*.009-d*.04);
          const h=v+r*(.28+z*.16),width=r*(1.12+.19*pulse);
          under.beginPath();under.ellipse(u,h,width*1.18,r*.52,0,0,tau);
          under.strokeStyle='#82efea';under.lineWidth=1+1.8*pulse;under.globalAlpha=reflect;under.stroke();
          // A curved waterline wraps over the lower part of this stone.
          ctx.beginPath();ctx.ellipse(sx,h,width,r*.42,0,.05,PI-.05);
          ctx.bezierCurveTo(sx-r,h+r*.94,sx+r,h+r*.94,sx+width,h);
          ctx.fillStyle='#166280';ctx.globalAlpha=local*edge*.37;ctx.fill();
          ctx.beginPath();ctx.ellipse(sx,h,width,r*.42,0,.16,PI-.18);
          ctx.strokeStyle='#d2fffb';ctx.lineWidth=.95+1.05*pulse;ctx.globalAlpha=reflect*(.32+.68*edge);ctx.stroke();
        }else if(firelight && pulse>.04){
          for(let j=-1;j<=1;j+=2){
            const k=sin(v+j*1.4+f*.022)*.22;
            arc(ctx,sx,sy,r*1.04,j*1.05+.3+k,.7,1.7,'#ffe394',pulse*level);
            shine(sx+j*r,sy-(1-pulse+k)*29,12,pulse*level,glow);
          }
        }
      }
    }
    // Crests curl at the tips. The secondary wave travels back from the
    // frame instead of passing straight through it.
    function breaker(c,u,v,size,dir,alpha,phase){
      if(alpha<=0)return;
      c.save();c.translate(u,v);c.scale(dir*size,size);
      c.rotate(.14*sin(phase+dir*1.6));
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
      // Foam peels off in the direction of travel instead of forming
      // a fixed outline that translates with the crest.
      for(let i=0;i<47;i++){
        const p=(i*.619+phase*.19)%1,a=(i/47-.58)*2.76;
        const drift=sin(i*12.37)*13;
        ink(c,-3+39*sin(a)+(28+drift)*p,-10-34*cos(a)+drift*.46-86*p*(1-p)+27*p*p,
          (.6+i%4)*(1-p*.68),alpha*(1-p*p),i%5?'#edfff6':'#61e9e5');
      }
      c.restore();
    }
    // UV coordinates of the snout at the main keys of render-dragon.py.
    // The bow spray, shadow and light move together even on a mirrored run.
    const snout=[[0,.17,.79],[4,.31,.63],[9,.55,.39],[14,.74,.26],
      [17,.85,.22],[19,.874,.217],[21,.852,.262],[23,.79,.34],[25,.67,.39],[28,.5,.5]];
    function sea(f,n,alpha,heavy){
      const dive=smooth((n-22)/6),size=328+16*sin(n*.115);
      const u=180+(x-180)*dive;
      // On the top row the incoming head must stay inside the frame
      // until the snout has actually reached the winning point.
      const v=193+(y-193)*dive+max(0,136-y)*sin(PI*dive)*.59;
      const a=alpha*smooth((n+.6)/4)*(1-smooth((n-30)/5));
      const i=snout.findIndex(([key])=>n<key);
      const [t,sx,sy]=snout[i<0?snout.length-2:i-1],[end,ex,ey]=snout[i<0?snout.length-1:i];
      const part=sat((n-t)/(end-t));
      const headX=u+mirror*size*(sx+(ex-sx)*part-.5),headY=v+size*(sy+(ey-sy)*part-.5);
      light(headX,headY,alpha*.92,111);
      const breach=smooth(n/10)*(1-dive);
      pose(n,u,v,size,a,6+breach*24);
      const haze=a*(1-smooth(n/16));
      if(haze>0){
        // Tail fades into the same sea it just came through.
        const veil=ctx.createLinearGradient(0,headY,0,headY+85);
        veil.addColorStop(0,'#06465600');veil.addColorStop(1,'#064656');
        ctx.globalAlpha=haze;ctx.fillStyle=veil;ctx.globalCompositeOperation='source-atop';
        ctx.fillRect(0,0,360,360);ctx.globalCompositeOperation='source-over';
      }
      const wake=alpha*smooth(n/4)*(1-smooth((n-15)/9));
      if(wake>0){
        const origin=u-mirror*size*.33,entry=v+size*.29;
        breaker(ctx,origin+(headX-origin)*.13,entry-13*sin(n*.28),.61+breach*.35,
          mirror,wake*.86,n*.4);
        breaker(under,origin+mirror*26,entry+12,.63,-mirror,wake*.78,n*.26);
      }
      if(f<-118)return;
      const k=sat((f+118)/(tail*.96+28)),rush=1-(1-k)**3;
      const bank=min(295,max(135,y)),flow=y+(bank-y)*smooth(k*3.4);
      const surf=alpha*sin(PI*k);
      for(const dir of [-1,1]){
        const wall=dir===1?360:0;
        const front=x+(wall-x)*rush;
        const height=flow+26-49*sin(PI*k)+dir*(11+24*sin(k*5));
        const roll=.32+min(1.21,Math.abs(wall-x)/115)*sin(PI*k)*(.94+dir*.1);
        breaker(ctx,front-dir*15,height,roll,dir,surf*(1-smooth((k-.39)/.23)),9*k);
        breaker(under,front*.79+x*.21,height+54,roll*.7,dir,surf*.65,8*k);
        if(k>.39)breaker(under,wall-dir*(15+96*smooth((k-.42)/.58)),height+12,roll,-dir,
          surf*smooth((k-.39)/.23),9*k);
      }
      for(let j=0;j<(heavy?43:104);j++){
        const t=sat((k-.003*(j%27))*(1.12+.2*sin(j))),angle=j*2.399;
        const r=(62+j*83%243)*t;
        const px=x+r*cos(angle),py=y+r*sin(angle)+(y<90?105:-125)*4*t*(1-t);
        const radius=(j%4+.5)*(1-t*t);
        if(t>0&&radius>0)ink(ctx,px,py,radius,alpha*(1-t*t),j%3?'#f6fff6':'#69dae5');
      }
    }
    function fire(f,n,alpha,heavy){
      const heat=alpha*(.44+.56*smooth((f+lead)/lead));
      const takeoff=smooth((n-25)/10),rise=smooth(n/13);
      const cx=x+(180-x)*rise*.78,cy=y+(167-y)*rise*.82-272*takeoff+7*sin(n*.31);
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
      light(cx,cy+width*.07,heat,width*.58);
      shine(cx,cy,width*.53,heat*.67,glow);
      pose(n,cx,cy,width,alpha*smooth(n/4)*(1-takeoff*takeoff),5+19*rise+37*takeoff);
      // The updraft draws embers off the line before the wings carry
      // them sideways. Falling sparks leave from the tips of the feathers.
      for(let i=0;i<(heavy?33:73);i++){
        const s=(i*.817+f*.0014+3)%1;
        const [u,v]=marks[i%marks.length],wing=i%2?1:-1;
        const spread=rise*(i%3===1?1:.14);
        const px=u+(cx+wing*width*.39-u)*spread+wing*(i*97%113)*s+9*sin(i*9+s*5);
        const py=v+(cy-width*.14-v)*spread-s*(98+i%6*20)+21*cos(i),r=(.76+i%3)*sin(PI*s);
        ctx.globalAlpha=heat*sin(PI*s);ctx.fillStyle=i%4?'#fff491':'#ff8720';
        ctx.beginPath();ctx.moveTo(px-r,py);ctx.lineTo(px+sin(i)*8,py-4*r);
        ctx.lineTo(px+r*.6,py);ctx.lineTo(px,py+r);ctx.fill();
      }
      for(const dir of [-1,1])for(let k=0;k<4;k++){
        const t=(f+400-k*73)/675;
        trail(x,y,cx+dir*(210-k*17),cy+104,cx+dir*142,cy-134+k*14,t,.43,alpha,glow);
      }
    }
    function spring(f,n,alpha,heavy){
      const growth=smooth(n/12);
      const {rootX,rootY,cy,size}=branch(x,y,n);
      light(rootX,rootY-growth*size*.58,alpha,123);
      // A seed travelling in from an edge leaves a living root back to
      // the actual move, including when the rescue starts on the top row.
      const edgeRoot=y<174 || x<66 || x>294;
      for(const [i,[px,py]] of marks.entries()){
        const t=smooth(n/8-i*.041),sx=edgeRoot?x:rootX,sy=edgeRoot?y:rootY;
        const dx=px-sx,dy=py-sy;
        under.beginPath();under.moveTo(sx,sy);
        under.bezierCurveTo(sx+dx*t*.38,sy+17*t,sx+dx*t*.71,sy+dy*t-16*t,
          sx+dx*t,sy+dy*t);
        under.strokeStyle='#4a3022';under.lineWidth=5;under.globalAlpha=alpha*.8;under.stroke();
        under.strokeStyle='#cadf83';under.lineWidth=1.3;under.stroke();
        if(t<1)shine(sx+dx*t,sy+dy*t,13,alpha*t,glow);
      }
      if(edgeRoot){
        const k=alpha*(1-smooth((n-7)/4));
        under.beginPath();under.moveTo(x,y);
        under.bezierCurveTo(x-52,y+(rootY-y)*.45,rootX+65,rootY-55,rootX,rootY);
        under.strokeStyle='#c5f786';under.lineWidth=2.3;under.globalAlpha=k;under.stroke();
        trail(x,y,x-64,rootY-52,rootX,rootY,n/6,.62,k,glow);
      }
      shine(x,y,42,alpha*(1-smooth((f-61)/383)),glow);
      pose(n,rootX,cy,size,alpha,9);
      for(const [i,at] of land.entries()){
        if(f<at)break;
        const age=f-at,k=smooth(age/159);
        const {bx,by}=branch(x,y,n,i);
        const r=4.1*k+3.9*sin(PI*k);
        shine(bx,by,13+33*(1-k),alpha,glow);
        for(let p=0;p<5;p++){
          ctx.save();ctx.translate(bx,by);ctx.rotate(tau*p/5+i);
          ctx.globalAlpha=alpha;ctx.fillStyle=p%2?'#fff6c7':'#ffb497';
          ctx.beginPath();ctx.ellipse(0,-r*.94,.6*r,r,0,0,tau);ctx.fill();ctx.restore();
        }
        ink(ctx,bx,by,r*.48,alpha,'#fb8b2a');
      }
      for(let i=0;i<(heavy?20:42);i++){
        const t=(i*.731+f*.00061+3)%1;
        const [dx,dy]=twigs[i%twigs.length];
        const a=alpha*t*(1-t)*4*smooth((n-6)/5);
        ctx.save();ctx.globalAlpha=a;ctx.translate(rootX+dx*size/360+42*t*sin(t*6+i)+32*t,
          cy-dy*size/360+t*t*302);
        ctx.rotate(i+t*6);ctx.fillStyle=i%3?'#ffdfb7':'#a7f090';
        ctx.beginPath();ctx.ellipse(0,0,1.7,3.9,0,0,tau);ctx.fill();ctx.restore();
      }
    }
    function mountain(f,n,alpha,heavy){
      const k=smooth(n/10);
      const drop=sat((n-7)/8)**2,hammer=sat(f/release);
      const jolt=f>0?sin(f*.075)*5*(1-hammer)**4:0;
      // The print meets the winning point. At an extreme edge let the
      // near lip of the seal touch it so the carving stays legible.
      const u=min(254,max(106,x)),v=min(309,max(142,y));
      const size=318+16*drop-41*smooth((162-y)/96);
      const floorY=v-size*.164+jolt;
      light(u,v-size*.4*(1-drop),alpha,84+64*drop);
      if(u!==x || v!==y)trail(u,v,u,(v+y)*.5,x,y,(n-11)/4,.43,alpha,glow);
      for(let i=0;i<10;i++){
        const a=i*2.4,r=217*k+142*smooth(hammer*2.4);
        under.beginPath();under.moveTo(x,y);
        for(let j=1;j<=11;j++){
          const len=r*j/11,angle=a+.106*sin(i*j*25);
          under.lineTo(x+cos(angle)*len,y+sin(angle)*len);
        }
        under.strokeStyle='#291119';under.globalAlpha=alpha;under.lineWidth=3;under.stroke();
        under.lineWidth=1.1;under.strokeStyle='#ffc16d';under.stroke();
      }
      pose(n,u,floorY,size,alpha,3+25*(1-drop));
      if(f>=0)for(let j=0;j<(heavy?28:61);j++){
        const p=sat(hammer*(.93+.028*(j%12)));
        const px=x+cos(j*2.4)*247*p,py=y-(52+j*87%128)*p*4*(1-p)+p*p*160;
        ctx.save();ctx.translate(px,py);ctx.rotate(j+p*8);ctx.globalAlpha=alpha*(1-p);
        ctx.fillStyle=j%3?'#693931':'#ffb448';ctx.fillRect(-2,-3,4,3+j%7);
        ctx.fillStyle='#ffeda7';ctx.fillRect(-2,-3,1.3,3+j%5);ctx.restore();
      }
    }
    function stars(f,n,alpha,heavy){
      const orbit=smooth(n/11);
      // The dial unfolds from the winning stone. Use the centroid of
      // scored intersections, including off-centre diagonal lines.
      const [cx,cy]=center;
      const px=x+(cx-x)*orbit,py=y+(cy-y)*orbit;
      const angle=n*.26;
      light(px+112*orbit*cos(angle),py+98*orbit*sin(angle),alpha,103);
      for(let i=0;i<(heavy?25:66);i++){
        const x=i*113%360,y=(i*167+11*sin(i*31))%360;
        const k=.55+.43*sin(i+f*.006);
        ink(under,x,y,.62+k*.42,k*alpha,'#ded9ff');
      }
      for(const [i,[u,v]] of marks.entries()){
        const a=i*tau/marks.length+n*.093;
        trail(u,v,u+(x-u)*.65,v+(y-v)*.65,px+127*cos(a),py+127*sin(a),n/17,.74,alpha);
      }
      pose(n,px,py,323+22*orbit,alpha,10+sin(angle)*4);
      for(const path of paths){
        ctx.strokeStyle='#ffe6a6';ctx.lineWidth=1.35;ctx.globalAlpha=alpha*.9;
        ctx.beginPath();for(const [u,v] of path)ctx.lineTo(u,v);ctx.stroke();
        for(const [u,v] of path)shine(u,v,21+sin(n+u)*4,alpha);
      }
    }
    const center=[0,1].map(k=>min(223,max(137,marks.reduce((s,p)=>s+p[k],0)/marks.length)));
    const motion={tide:sea,gold:fire,wood:spring,guard:mountain,star:stars}[id];
    const reach=Math.hypot(max(x,360-x),max(y,360-y));
    // When the grain reappears at the edges, let the last colour and its
    // shadow drain into the move. A straight cross-fade leaves a floating
    // tree or dial over bare wood. The phoenix already exits in flight.
    function settle(c,ebb){
      const size=reach*(1-ebb);
      const mask=c.createRadialGradient(x,y,size*.42,x,y,size*1.28+14);
      mask.addColorStop(0,'#000');mask.addColorStop(.48,'#000e');mask.addColorStop(1,'#0000');
      c.globalAlpha=1;c.globalCompositeOperation='destination-in';c.fillStyle=mask;
      c.fillRect(0,0,360,360);c.globalCompositeOperation='source-over';
    }
    function draw(f,heavy){
      if(f < -span)return;
      const t=(f+span)/span,grow=smooth(t*1.54),ebb=smooth((f/tail-.39)/.58);
      const alpha=smooth(t*3.7)*(1-ebb);
      if(!active){active=true;wood.classList.add('element-lit')}
      if(f-last>=(heavy?46:30) || f>=0 && last<0 || ebb===1){
        surface.draw(f/1000,grow,ebb,full?.99:.6,f/passage(tail));
        last=f;
      }
      if(f>tail*.83 && active)wood.classList.remove('element-lit');
      under.clearRect(0,0,360,360);
      if(alpha<=0)return;
      const n=frame(f);
      if(full){
        // Never pop a late atlas into the impact or switch textures mid-dive.
        if(!image && f<-.40*lead){
          image=cache.get(id)?.image;
          if(image)appear=f;
        }
        opacity=smooth((f-appear)/min(118,lead*.31));
        motion(f,n,alpha,heavy);
        if(!firelight && ebb>0){settle(ctx,ebb);settle(under,ebb)}
      }else{
        light(x,y,alpha*.8,125);
      }
      ripple(f,alpha);
      contact(f,n,alpha,heavy);
      if(f>=0){
        const power=alpha*(1-sat(f/min(353,tail*.65)))**2;
        shine(x,y,158,power,glow);
        shine(x,y,51,power,glow);
      }
    }
    return {start,draw,dispose(){
      wood.classList.remove('element-lit');
      dispose();
    }};
  }
  return Object.freeze({select,prepare,bind,colors,glint,timing,score,crest});
})();
if(typeof module!=='undefined' && module.exports)module.exports=Pageant;
