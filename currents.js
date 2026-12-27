// The wood is never replaced. A low-resolution, transparent material lives
// between it and the real grid. One WebGL context is reused across moves.
const Currents=(()=>{
  'use strict';
  const vertex=`
    attribute vec2 pos;
    varying vec2 uv;
    void main(){
      uv=vec2(pos.x,-pos.y)*0.5+0.5;
      gl_Position=vec4(pos,0.,1.);
    }`;
  const fragment=`
    precision highp float;
    varying vec2 uv;
    uniform sampler2D field,relief;
    uniform vec4 phase; // seconds relative to the hit, spread, retreat, strength
    uniform vec2 hit,margin,texel;
    uniform float cell,wake;
    uniform vec4 lines,diagonals;
    uniform int kind;
    float n(vec2 p){return texture2D(field,p/128.).r;}
    float band(float x,float size){return 1.-smoothstep(0.,size,abs(x));}
    float cloud(vec2 p){
      return .56*n(p)+.27*n(p*2.17)+.12*n(p*4.32)+.05*n(p*9.18);
    }
    void main(){
      float t=phase.x, grow=phase.y, ebb=phase.z;
      vec2 v=uv-hit;
      float rad=length(v);
      vec2 outward=v/(rad+.001);
      float path=min(abs(dot(v,lines.xy)),abs(dot(v,lines.zw)));
      path=min(path,min(abs(dot(v,diagonals.xy)),abs(dot(v,diagonals.zw))));
      float edge=min(.5-abs(uv.x-.5),.5-abs(uv.y-.5));

      // The same two bytes per intersection describe contact at a stone
      // and flow between neighbours. Keep them in board space on expansion.
      vec2 grid=(uv-margin)/cell;
      vec2 local=fract(grid+.5)-.5;
      vec2 node=texture2D(relief,(grid+1.5-local)*texel).ra;
      vec2 flux=texture2D(relief,(grid+1.5)*texel).ra;
      float r=length(local);
      float channel=band(path,.77*cell)*smoothstep(.01,.43,flux.y);
      float seat=node.x*band(r-.37,.14);
      vec2 bend=cell*node.x*local*(1.-smoothstep(.22,.52,r));
      vec2 p=uv-bend*.76;
      float grain=cloud(p*8.+vec2(t*.9,t*.44));
      float fibre=n(uv*vec2(15.,292.)+grain*.28)-.5;

      // Light follows the paid stones first, pools against obstructions,
      // then recedes along the horizontal grain towards the winning move.
      float dist=.46*rad+.42*path-.13*channel+.05*flux.x+(grain-.5)*.29+fibre*.025;
      float front=dist-grow*1.13+.115;
      float retreat=ebb*(.82+.74*rad+.19*grain-.15*channel);
      float mask=(1.-smoothstep(-.1,.12,front))*smoothstep(0.,.18,grow);
      mask*=(1.-smoothstep(.08,.97,retreat))*(1.-smoothstep(.82,.99,ebb));
      float reach=length(p-hit)+(grain-.5)*.082-.033*channel;
      float pulse=band(reach-wake,.184);
      float seam=.58*band(front,.055)+.44*band(retreat-.64,.17)+pulse;
      vec3 col,light;
      vec2 drift=vec2(0.);
      if(kind==0){
        // Mirror the impact in all four rails and keep the first
        // reflection. This also works for an oblique hit near a corner.
        vec2 walls=min(uv*hit,(1.-uv)*(1.-hit));
        float reflected=sqrt(rad*rad+4.*min(walls.x,walls.y));
        float back=band(reflected-wake+(reach-rad),.105);
        float wave=sin(32.*reach-8.3*t+grain*1.3);
        vec2 q=p*vec2(5.,15.)+vec2(t*.82,t*3.1);
        q+=vec2(grain*1.66,.76*pulse+.43*wave-.38*back);
        float h=mix(cloud(q)+.15*(n(q*3.5-vec2(t*3.,t*9.))-.5),.44,ebb*.84);
        float crest=smoothstep(.53,.9,h);
        float rim=band(h-.69,.044)+.46*band(h-.6,.019);
        float foam=smoothstep(.39,.78,grain+.22*pulse+.12*crest);
        light=vec3(.53,.91,.9);
        col=mix(vec3(.009,.054,.163),vec3(.032,.55,.65),smoothstep(.21,.84,h));
        col+=light*(.54*rim+.56*crest+foam*(.56*pulse+.42*back+.54*band(edge,.08)));
        col+=vec3(.12,.42,.42)*(.68*channel+band(reach-1.38*wake,.038)*step(.02,t));
        drift=outward*(wave*.003+pulse*.009-back*.008)+bend*.38;
      }else if(kind==1){
        // Fuel stays on the grid. The plume divides around the colder
        // stones while the heart of the flame runs up the actual clear.
        vec2 q=p*vec2(8.,3.6)+vec2(0.,t*4.8);
        q.x+=(grain-.5)*2.4+.54*sin(p.y*9.+t*5.)+bend.x*18.;
        float plume=cloud(q+vec2(n(q*.8),0.));
        float fuel=channel*.16+.17*flux.y-.15*flux.x+.053*band(edge,.12);
        float heat=plume*.81+.37*p.y+fuel+.23*pulse-.44*ebb+.058*band(t,.45);
        light=vec3(1.,.59,.12);
        col=mix(vec3(.055,.012,.036),vec3(.46,.023,.008),smoothstep(.24,.65,heat));
        col+=vec3(.88,.18,.004)*smoothstep(.62,.83,heat);
        col+=vec3(.64,.75,.14)*smoothstep(.8,1.,heat);
        col+=vec3(.42,.72,.69)*smoothstep(.96,1.14,heat);
        col+=vec3(.88,.25,.03)*band(front,.045);
        drift=vec2((plume-.5)*.012,-.013*plume)*heat;
      }else if(kind==2){
        // A still pond forms below the branches. Its reflected light
        // follows the capillaries between the returning seeds.
        vec2 q=p*vec2(6.,10.)+vec2(0.,t*.52);
        float moss=cloud(q+vec2(grain*1.5,grain*.4));
        float pond=sin(32.*reach-t*5.6+grain);
        float vein=band(moss-.54,.039)*(.19+.47*channel+.25*pulse);
        light=vec3(.71,.94,.46);
        col=mix(vec3(.009,.068,.097),vec3(.04,.52,.36),moss*moss*1.8);
        col+=vec3(.31,.48,.11)*(max(0.,.9-uv.y)*grain+.34*band(pond,.36)*moss+.41*pulse);
        col+=light*(vein+.23*channel*grain);
        drift=outward*(pond*.0026+pulse*.006);
      }else if(kind==3){
        // Continuous strata follow the mountain silhouette. The seam
        // remains fixed while the moving light strikes its raised lip.
        vec2 q=uv*vec2(5.,3.);
        float rock=cloud(q+vec2(.16*(n(q*2.1)-.5),0.));
        float gap=abs(rock-.49);
        float magma=band(gap,.021)*(.17+channel+.67*pulse);
        light=vec3(1.,.71,.27);
        col=mix(vec3(.038,.067,.094),vec3(.55,.3,.14),rock+.12*smoothstep(.475,.505,rock)-.13*grain);
        col+=light*magma+vec3(.3,.21,.16)*pulse;
        drift=outward*pulse*(.004+.005*step(.49,rock));
      }else{
        vec2 q=p*4.+vec2(.17*t,-.21*t);
        float star=cloud(q+vec2(grain*.54,0.));
        float arm=band(v.x+v.y*.71+.3*(star-.5),.29);
        light=vec3(.78,.74,1.);
        col=vec3(.017,.024,.11)+vec3(.22,.11,.41)*star*star*1.57;
        col+=vec3(.36,.37,.76)*arm*grain*grain+vec3(.2,.64,.76)*channel*star;
        col+=vec3(.38,.28,.68)*pulse+light*node.y*band(r,.19);
        drift=vec2(-outward.y,outward.x)*pulse*.007;
      }
      // The incised grid catches light on its near edge. Keep the actual
      // contact points pinned, even when the crest refracts the lines.
      vec2 d=abs(local*cell-drift*smoothstep(.06,.38,r));
      vec2 inside=min(uv,1.-uv)-margin;
      float gridMask=smoothstep(-.012,0.,min(inside.x,inside.y));
      float glint=band(min(d.x,d.y),.0049)*gridMask*(1.-ebb);
      vec2 dir=kind==1?vec2(0.,-1.):outward;
      float facing=max(0.,.38-dot(local,dir));
      col*=1.-.29*flux.x+.072*fibre;
      col+=light*(glint*(.25+.31*seam+.16*channel)+seat*facing*(.48+.56*seam)+.14*seam);
      col*=.72+.28*smoothstep(0.,.18,edge);
      gl_FragColor=vec4(col,mask*phase.w*(.925+.046*grain+.041*fibre));
    }`;
  const themes=['tide','gold','wood','guard','star'];
  // Same peak as Pageant.crest, expressed in board widths.
  const radius=age=>(age-.225)*535/360;
  let shared;
  function make(){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=384;
    const gl=canvas.getContext('webgl',{depth:false,antialias:false,premultipliedAlpha:false,
      preserveDrawingBuffer:true,powerPreference:'low-power'});
    if(!gl)return null;
    const parallel=gl.getExtension('KHR_parallel_shader_compile');
    const program=gl.createProgram();
    for(const [kind,text] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(kind);
      gl.shaderSource(shader,text);gl.compileShader(shader);gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    // Let the driver compile during the individual stone beats. Reading
    // LINK_STATUS immediately can stall the very first move for 60–90ms.
    if(parallel)gl.flush();
    let ready=parallel?null:bind(gl,program),pending;
    if(!parallel&&!ready)return null;
    canvas.addEventListener('webglcontextlost',()=>{shared=null;canvas.style.opacity='0'});
    return {canvas,init(...args){
      gl.clear(gl.COLOR_BUFFER_BIT);
      if(ready)ready.init(...args);
      else pending=args;
    },draw(t,grow,ebb,strength,age){
      if(!ready){
        if(!gl.getProgramParameter(program,parallel.COMPLETION_STATUS_KHR))return;
        try{ready=bind(gl,program)}catch{ready=null}
        if(ready)ready.init(...pending);
        else{
          // The board has already mounted this layer. Replace it in place
          // and hand the same element to the usual skip/disposal path.
          shared=null;
          const [id,origin,,board]=pending;
          ready=wash(id,origin,board);
          ready.canvas.className=canvas.className;
          ready.canvas.setAttribute('aria-hidden','true');
          canvas.replaceWith(ready.canvas);this.canvas=ready.canvas;
        }
        pending=null;
      }
      ready.draw(t,grow,ebb,strength,age);
    }};
  }
  function bind(gl,program){
    if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
    gl.useProgram(program);
    const attr=gl.getAttribLocation(program,'pos');
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(attr);gl.vertexAttribPointer(attr,2,gl.FLOAT,false,0,0);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    const noise=new Uint8Array(128*128);
    let seed=1789;
    for(let k=0;k<noise.length;k++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      noise[k]=seed>>>24;
    }
    gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE,128,128,0,gl.LUMINANCE,gl.UNSIGNED_BYTE,noise);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
    const loc=name=>gl.getUniformLocation(program,name);
    const phase=loc('phase'),hit=loc('hit'),lines=loc('lines'),diagonals=loc('diagonals'),kind=loc('kind');
    const margin=loc('margin'),size=loc('cell'),texel=loc('texel'),wake=loc('wake');
    gl.uniform1i(loc('relief'),1);
    return {init(id,origin,axes,{paths,stones,cell,bounds}){
      // One empty texel beyond each rail keeps bilinear samples inside
      // the carved rectangle, including on non-square expansions.
      const [w,h]=bounds.map(v=>Math.round((1-2*v)/cell)+3);
      const map=new Uint8Array(w*h*2);
      const index=([x,y])=>(Math.round((x-bounds[0])/cell)+1+(Math.round((y-bounds[1])/cell)+1)*w)*2;
      for(const at of stones)map[index(at)]=255;
      for(const path of paths)for(const at of path)map[index(at)+1]=255;
      gl.texImage2D(gl.TEXTURE_2D,0,gl.LUMINANCE_ALPHA,w,h,0,gl.LUMINANCE_ALPHA,gl.UNSIGNED_BYTE,map);
      gl.uniform2fv(margin,bounds);gl.uniform1f(size,cell);gl.uniform2f(texel,1/w,1/h);
      gl.uniform1i(kind,themes.indexOf(id));gl.uniform2fv(hit,origin);
      gl.uniform4fv(lines,axes[0].concat(axes[1]||axes[0]));
      gl.uniform4fv(diagonals,(axes[2]||axes[0]).concat(axes[3]||axes[0]));
    },draw(t,grow,ebb,strength,age=t/.54){
      gl.uniform1f(wake,radius(age));
      gl.uniform4f(phase,t,grow,ebb,strength);
      gl.drawArrays(gl.TRIANGLES,0,3);
    }};
  }
  // Without WebGL, engrave the board once. Only the moving light and
  // reveal mask change per frame, with no readback or CSS clipping.
  function wash(id,[x,y],{paths,stones,cell,bounds:[l,h]}){
    const create=()=>{
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=256;
      const c=canvas.getContext('2d');c.scale(256,256);return c;
    };
    const plate=create(),c=create();
    const [hot,deep,light]={
      tide:['#168d98','#061836','#9afff5'],gold:['#e73c08','#320923','#ffbc50'],
      wood:['#36a567','#042527','#c4ff87'],guard:['#aa672d','#302138','#ffca62'],
      star:['#5754aa','#080d2c','#caf3ff']
    }[id];
    const radial=(c,r)=>c.createRadialGradient(x,y,0,x,y,r);
    const g=radial(plate,.86);
    g.addColorStop(0,hot);g.addColorStop(1,deep);
    plate.fillStyle=g;plate.fillRect(0,0,1,1);
    plate.beginPath();
    for(let i=l;i<=1-l+.001;i+=cell){plate.moveTo(i,h);plate.lineTo(i,1-h)}
    for(let j=h;j<=1-h+.001;j+=cell){plate.moveTo(l,j);plate.lineTo(1-l,j)}
    plate.lineWidth=.005;plate.strokeStyle=light+'48';plate.stroke();
    plate.lineCap='round';plate.beginPath();
    for(const path of paths){
      plate.moveTo(...path[0]);
      for(const p of path)plate.lineTo(...p);
    }
    for(const w of [.88,.53,.19]){
      plate.lineWidth=w*cell;plate.strokeStyle=light+'24';plate.stroke();
    }
    for(const [u,v] of stones){
      const f=plate.createRadialGradient(u,v,0,u,v,.69*cell);
      f.addColorStop(0,deep);f.addColorStop(.51,deep+'b0');
      f.addColorStop(.62,light+'88');f.addColorStop(1,deep+'00');
      plate.fillStyle=f;plate.fillRect(u-cell,v-cell,cell*2,cell*2);
    }
    return {canvas:c.canvas,draw(t,grow,ebb,strength,age=t/.54){
      c.globalCompositeOperation='source-over';
      c.drawImage(plate.canvas,0,0,1,1);
      const front=t<0?.54*grow:Math.max(0,radius(age));
      const pulse=radial(c,front+.14);
      pulse.addColorStop(0,light+'00');
      pulse.addColorStop(front/(front+.14),light+(t<0?'37':'ae'));pulse.addColorStop(1,light+'00');
      c.fillStyle=pulse;c.fillRect(0,0,1,1);
      const edge=radial(c,.001+1.64*grow*(1-.82*ebb));
      edge.addColorStop(.66,'#000');edge.addColorStop(1,'#0000');
      c.globalCompositeOperation='destination-in';c.fillStyle=edge;c.fillRect(0,0,1,1);
      c.canvas.style.opacity=String(Math.min(1,grow*3)*(1-ebb)*strength*.93);
    }};
  }
  function warm(){
    if(shared===undefined)try {shared=make()}catch {shared=null}
  }
  function start(id,at,routes,stones=[],cell=1/7.84,bounds=[cell*.92,cell*.92]) {
    const origin=at.map(x=>x/360);
    const paths=routes.map(path=>path.map(p=>p.map(x=>x/360)));
    const board={paths,stones,cell,bounds};
    const axes=paths.map(path=>{
      const [x,y]=path[0],[u,v]=path.at(-1),len=Math.hypot(x-u,y-v)||1;
      return [(y-v)/len,(u-x)/len];
    });
    warm();
    if(!shared)return wash(id,origin,board);
    shared.init(id,origin,axes,board);
    shared.canvas.style.opacity='';
    return shared;
  }
  return Object.freeze({start,warm});
})();
