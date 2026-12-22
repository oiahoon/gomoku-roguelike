const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Game = require('./engine.js');
const source = fs.readFileSync(require.resolve('./skill-fx.js'),'utf8');
function fixture(){
  const element=()=>({
    children:[],style:{setProperty(k,v){this[k]=v}},
    append(child){child.parent=this;this.children.push(child)},
    remove(){this.parent.children=this.parent.children.filter(it=>it!==this)},
    querySelector(){return this.children[0]},
    setAttribute(k,v){this[k]=v}
  });
  const host=element(),tray=element(),timers=[];
  const document={createElement:element,getElementById:id=>id==='inscriptions'?tray:null};
  const fx=vm.runInNewContext(source+';SkillFX',{Game,document,setTimeout:(f,t)=>timers.push({f,t})});
  const xy=(i,s)=>[10+10*(i%s.w),10+10*Math.floor(i/s.w)];
  const state=Game.adventure(5);
  state.bans.fill(null);
  const show=args=>fx.show({state,host,xy,sigil:id=>'['+id+']',skillName:id=>id,...args});
  return {state,show,host,tray,timers};
}
test('actual diagonal clear marks contributing stones once and preserves the position',()=>{
  const {show,state,host,tray,timers}=fixture();
  state.skills=['echo','seal','root','slant','edgewise'];
  state.bag[0]='normal';
  [0,8,16,24].forEach((i,n)=>state.board[i]=['normal','anchor','lock','normal'][n]);
  const result=Game.preview(state,32),before=JSON.stringify({state,result});
  const ms=show({result});
  const ink=host.children[0].innerHTML;
  assert.match(ink,/translate\(20 20\)[^>]*>\s*<g class="brush-mark brush-root"/);
  assert.match(ink,/translate\(30 30\)[^>]*>\s*<g class="brush-mark brush-seal"/);
  assert.match(ink,/M10 10 L50 50/);
  assert.match(tray.children[0].className,/dense/);
  assert.match(tray.children[0].innerHTML,/\[seal\]<strong>\+140/);
  assert.equal(JSON.stringify({state,result}),before);
  for(const {f,t} of timers){assert.equal(t,ms);f()}
  assert.deepEqual([host.children.length,tray.children.length],[0,0]);
});
test('every skill renders a glyph and an explanation on activation',()=>{
  for(const id of [...Game.skills,...Game.resources]){
    const {show,tray,host,state}=fixture();
    state.board[8]='anchor';state.board[16]='lock';
    const result={i:32,type:'normal',lines:[[0,8,16,24,32]],removed:[0,24,32],
      returned:4,borrowFactor:3,wind:id==='wind',effects:[id,id]};
    const event=id==='land'?{land:2,edge:'E'}:id==='revive'?{revive:4}:null;
    show({result,event});
    const ink=host.children[0].innerHTML,strip=tray.children[0].innerHTML;
    assert.match(ink,/brush-mark/,id);
    assert.doesNotMatch(ink+strip,/NaN|undefined|null/,id);
    assert.equal(strip.split('['+id+']').length,2,id);
    assert.match(strip,/<strong>[^<]+<\/strong>/,id);
    if(id==='moon') assert.match(strip,/×3/);
    if(id==='wind') assert.match(strip,/免扣/);
  }
});
test('ordinary moves and unknown skills stay quiet, lock affects only adjacent playable points',()=>{
  const {show,state,host}=fixture();
  assert.equal(show({piece:{i:6,type:'normal'}}),0);
  assert.equal(show({result:{lines:[[0,1,2,3,4]],effects:['<bogus>']}}),0);
  const lock={piece:{i:6,type:'lock'}};
  assert.equal(show({...lock,reduce:true}),0);
  state.bans[5]='white';
  show(lock);
  const ink=host.children[0].innerHTML;
  assert.equal(ink.match(/brush-line/g).length,1);
  assert.match(ink,/M70 10 L70 20/);
  for(const type of ['anchor','gold','temp']) {
    show({piece:{i:0,type}});
    assert.ok(host.children.at(-1).innerHTML.includes('brush-'+type));
  }
});
test('spring only calls out a gained stone, and a final wager shows the real multiplier',()=>{
  const fx=require('./skill-fx.js');
  assert.equal(fx.value('spring',{springBoost:true,recovered:true,decay:1,returned:4}),'多收1颗');
  assert.equal(fx.value('spring',{springBoost:true,decay:4,returned:4}),'回收');
  assert.equal(fx.value('greed',{greedFactor:4}),'×4');
});
test('renewal shows its real contribution after decay and preserves legacy recovery',()=>{
  const fx=require('./skill-fx.js');
  const result={healBonus:1,decay:1,returned:3};
  assert.equal(fx.value('heal',{...result,healGain:1}),'+1颗');
  assert.equal(fx.value('heal',{...result,decay:4,healGain:0}),'未多收');
  assert.equal(fx.value('heal',result),'回收');
});
test('land traces the new rectangular edge, reduced motion only updates text, old cleanup is isolated',()=>{
  const {show,state,tray,host,timers}=fixture();
  state.w=8;
  const args={event:{land:2,edge:'S'}};
  const ms=show(args);
  assert.match(host.children[0].innerHTML,/M10 70 L80 70/);
  assert.ok(show({...args,quick:true})<ms);
  show({learned:'storm',reduce:true});
  assert.equal(host.children.length,2);
  assert.equal(tray.children.length,1);
  assert.match(tray.children[0].className,/still/);
  assert.match(tray.children[0].innerHTML,/习得storm/);
  for(const {f} of timers.slice(0,-1)) f();
  assert.equal(tray.children.length,1);
});
