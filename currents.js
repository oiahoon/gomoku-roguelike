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
    uniform sampler2D field;
    uniform vec4 phase; // seconds relative to the hit, spread, retreat, strength
    uniform vec2 hit;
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
      float path=min(abs(dot(v,lines.xy)),abs(dot(v,lines.zw)));
      path=min(path,min(abs(dot(v,diagonals.xy)),abs(dot(v,diagonals.zw))));
      float edge=min(.5-abs(uv.x-.5),.5-abs(uv.y-.5));
      float front=mix(path,rad,.32);
      float grain=cloud(uv*9.+vec2(t*1.7,t*.8));
      float dist=front+(grain-.5)*.42;
      float mask=1.-smoothstep(-.14,.08,dist-grow*1.45+.10);
      // As energy drains the outer wood is revealed first. Let the last
      // thin wash linger in the furrows near the move.
      float retreat=ebb*(.86+.75*rad+.21*grain);
      mask*=smoothstep(0.,.15,grow)*(1.-smoothstep(.09,.98,retreat))*(1.-smoothstep(.82,.99,ebb));
      float wake=max(0.,t)*1.95;
      float pulse=band(rad-wake+(grain-.5)*.12,.13)*smoothstep(-.04,.05,t);
      vec3 col;
      if(kind==0){
        // Long wind streaks and two sets of shorter intersecting swells.
        vec2 q=uv*vec2(5.,15.)+vec2(t*.82,t*3.1);
        q+=vec2(grain*1.8,pulse*.93+.48*sin(rad*26.-t*7.));
        float h=mix(cloud(q)+.2*(n(q*3.5-vec2(t*3.,t*9.))-.5),.44,ebb*.84);
        float crest=smoothstep(.52,.93,h);
        float rim=band(h-.69,.036)+.46*band(h-.6,.016);
        col=mix(vec3(.009,.054,.163),vec3(.032,.55,.65),smoothstep(.21,.84,h));
        col+=vec3(.07,.28,.25)*band(path,.07)*(.5+grain);
        float foam=smoothstep(.50,.78,grain+.33*pulse+.13*crest-.04);
        col+=vec3(.54,.85,.84)*(rim*.72+crest*.7+foam*pulse+.58*foam*band(edge,.08));
        col+=vec3(.10,.34,.36)*band(rad-1.42*wake,.04)*step(.02,t);
      } else if(kind==1){
        // Hot fissures stay fixed on the grain. Turbulence moves upward.
        float coal=cloud(uv*12.);
        vec2 p=uv*vec2(8.,3.6)+vec2(0.,t*4.8);
        p.x+=(grain-.5)*2.5+.65*sin(uv.y*9.+t*5.);
        float plume=cloud(p+vec2(n(p*.8),0.));
        float src=band(path,.18)*(.28+.72*(1.-grow))+.16*band(edge,.12);
        float heat=plume*.84+.41*uv.y+.21*src+.26*pulse-.42*ebb+.06*band(t,.45);
        float crack=band(coal-.51,.019)*band(path,.16);
        col=mix(vec3(.055,.012,.036),vec3(.46,.023,.008),smoothstep(.24,.66,heat));
        col+=vec3(.88,.18,.004)*smoothstep(.63,.84,heat);
        col+=vec3(.64,.75,.14)*smoothstep(.8,1.,heat);
        col+=vec3(.42,.72,.69)*smoothstep(.96,1.12,heat);
        col+=vec3(.85,.29,.04)*(crack+.8*band(dist-grow*1.45+.12,.032));
      } else if(kind==2){
        vec2 p=uv*vec2(5.,9.)+vec2(0.,t*.52);
        float moss=cloud(p+vec2(grain*1.5,grain*.4));
        float pond=band(sin(29.*rad-t*5.+grain),.36);
        col=mix(vec3(.009,.068,.097),vec3(.04,.52,.36),moss*moss*1.8);
        col+=vec3(.31,.48,.11)*(max(0.,.9-uv.y)*grain+.34*pond*moss+.46*pulse);
      } else if(kind==3){
        vec2 p=uv*vec2(5.,3.);
        float rock=cloud(floor(p*28.)/28.);
        float gap=abs(rock-.49);
        float magma=band(gap,.019)*(.32+band(path,.3)+.8*pulse);
        col=mix(vec3(.060,.063,.095),vec3(.57,.31,.14),rock+.12*step(.49,rock)-.13*grain);
        col+=vec3(1.,.63,.16)*magma+vec3(.3,.21,.16)*pulse;
      } else {
        vec2 p=uv*4.+vec2(.17*t,-.21*t);
        float star=cloud(p+vec2(grain*.54,0.));
        float milky=band(uv.x+uv.y*.71-.82+.22*(star-.5),.32);
        col=vec3(.018,.025,.11)+vec3(.22,.11,.41)*star*star*1.57;
        col+=vec3(.36,.37,.76)*milky*grain*grain+vec3(.2,.64,.76)*band(path,.048)*star;
        col+=vec3(.38,.28,.68)*pulse;
      }
      col*=.7+.3*smoothstep(0.,.18,edge);
      gl_FragColor=vec4(col,mask*phase.w);
    }`;
  const themes=['tide','gold','wood','guard','star'];
  let shared;
  function make(){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=384;
    const gl=canvas.getContext('webgl',{depth:false,antialias:false,premultipliedAlpha:false,
      preserveDrawingBuffer:true,powerPreference:'low-power'});
    if(!gl)return null;
    const program=gl.createProgram();
    for(const [kind,text] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
      const shader=gl.createShader(kind);
      gl.shaderSource(shader,text);gl.compileShader(shader);gl.attachShader(program,shader);gl.deleteShader(shader);
    }
    gl.linkProgram(program);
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
    const loc=name=>gl.getUniformLocation(program,name);
    const phase=loc('phase'),hit=loc('hit'),lines=loc('lines'),diagonals=loc('diagonals'),kind=loc('kind');
    canvas.addEventListener('webglcontextlost',()=>{shared=null;canvas.style.opacity='0'});
    return {canvas,init(id,origin,axes){
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1i(kind,themes.indexOf(id));gl.uniform2fv(hit,origin);
      gl.uniform4fv(lines,axes[0].concat(axes[1]||axes[0]));
      gl.uniform4fv(diagonals,(axes[2]||axes[0]).concat(axes[3]||axes[0]));
    },draw(t,grow,ebb,strength){
      gl.uniform4f(phase,t,grow,ebb,strength);
      gl.drawArrays(gl.TRIANGLES,0,3);
    }};
  }
  // GPU unavailable or context lost. Keep the same stones, timing and
  // foreground animation. Colour the board with a soft radial wash.
  function wash(id,[x,y]){
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=256;
    const c=canvas.getContext('2d');
    const g=c.createRadialGradient(x*256,y*256,0,x*256,y*256,256);
    g.addColorStop(0,['#168d98','#f14b08','#36a567','#aa672d','#5754aa'][themes.indexOf(id)]);
    g.addColorStop(1,['#061836','#320923','#042527','#302138','#080d2c'][themes.indexOf(id)]);
    c.fillStyle=g;c.fillRect(0,0,256,256);
    return {canvas,draw(t,grow,ebb,strength){
      canvas.style.opacity=String(grow*(1-ebb)*strength);
      canvas.style.clipPath='circle('+grow*145+'% at '+x*100+'% '+y*100+'%)';
    }};
  }
  function warm(){
    if(shared===undefined)try {shared=make()}catch {shared=null}
  }
  function start(id,at,paths) {
    const origin=at.map(x=>x/360);
    const axes=paths.map(path=>{
      const [x,y]=path[0],[u,v]=path.at(-1),len=Math.hypot(x-u,y-v)||1;
      return [(y-v)/len,(u-x)/len];
    });
    warm();
    if(!shared)return wash(id,origin);
    shared.init(id,origin,axes);
    shared.canvas.style.opacity='';
    return shared;
  }
  return Object.freeze({start,warm});
})();
