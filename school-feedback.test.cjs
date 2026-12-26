'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('./engine.js'), Schools=require('./schools.js');
const P=require('./payout.js'), M=require('./moments.js'), B=require('./bloom.js');
const vm=require('node:vm'), fs=require('node:fs');

function scene(id,level,path) {
  const before=G.adventure(123);
  before.spirit=null;
  before.bans.fill(null);
  before.terrain.fill(null);
  before.bag.fill('normal');
  before.school={id,uses:2,hits:0,bonus:0,at:0,risk:false};
  before.skills=Schools.list.find(item=>item.id===id).skills.slice(0,level);
  if(path) before.path=path;
  const stride=id==='star'?8:1;
  for(let k=0;k<4;k++) before.board[k*stride]='normal';
  if(id==='gold') {before.bag[0]='gold';before.terrain[1]='gold'}
  if(id==='wood') before.board[2]='anchor';
  if(id==='tide') {before.borrow=[4];before.lastBlack=3}
  if(id==='guard') before.bag[0]='lock';
  const {black,state}=G.play(before,4*stride);
  return {black,before,state,plan:P.plan(black,before),award:M.explain(black,before,state)};
}

test('all five schools get a single named step after factors and other fixed awards at both levels',()=>{
  for(const {id,name,bonus} of Schools.list) for(const level of [2,3]) {
    const {black,before,state,plan,award}=scene(id,level);
    const label=name+(level===2?'绝学':'大成'), value=bonus*(level-1);
    const hit={tag:'school',school:id,level,label,value,i:black.i};
    assert.deepEqual(P.extras(black).filter(e=>e.tag==='school'),[hit]);
    assert.deepEqual(P.boons(black),[]);
    assert.equal(plan.steps.at(-1).tag,'school');
    assert.equal(plan.steps.at(-2).total+value,state.score-before.score);
    assert.equal(award.title,label);
    assert(award.subtitle.includes(label+' +'+value));
    assert.equal(plan.bonus,black.extra+black.streakBonus);
    assert.equal(award.base*award.multiplier+award.bonus,plan.total);
    assert.equal(plan.total,black.points);
    assert.equal(B.timeline(plan,award).motif,'school');
  }
});

test('a single path cannot earn harmony with a school, two or more can still earn it',()=>{
  const risk={id:'sun',left:1,status:'active'};
  const single=scene('gold',2,{risk});
  assert.equal(single.award.title,'金乌绝学');
  assert.equal(B.timeline(single.plan,single.award).motif,'risk');
  const {plan,award,black}=scene('gold',3,{risk,mark:{i:2,level:1},legend:{id:'gold',hits:0}});
  assert.equal(award.title,'山海同鸣');
  assert.deepEqual(P.boons(black).map(e=>e.tag),['inscribe','risk','legend']);
  assert.deepEqual(plan.steps.slice(-4).map(e=>e.tag),['inscribe','risk','legend','school']);
  assert.equal(plan.reclaimed,1);
  for(const {label,value} of P.extras(black)) assert(award.subtitle.includes(label+' +'+value));
  const clock=B.timeline(plan,award);
  assert.equal(clock.motif,'harmony');
  assert(clock.stacked && clock.duration<=3950);
  const quick=B.timeline(plan,award,{quick:true}), slow=B.timeline(plan,award,{slow:true});
  assert(quick.duration<clock.duration && clock.duration<slow.duration);
  for(const c of [quick,clock,slow]) {
    const hit=c.items.find(e=>e.tag==='school');
    assert(hit.at<c.final);
    assert.equal(c.cues.find(e=>e.tag==='school').at,hit.at);
    assert.equal(c.school.label,'金乌大成');
  }
  const still=B.timeline(plan,award,{reduce:true,slow:true});
  assert.deepEqual(still.items,[]);
  assert.equal(still.cues.length,1);
  assert.deepEqual(still.school,clock.school);
  assert.equal(still.motif,'harmony');
});

test('receipt text is rebuilt from known schools and old moves stay unaltered',()=>{
  const {black,before,state,award}=scene('star',3);
  const {schoolHit,i,lines,points,flat,gold,borrowFactor,returned}=black;
  const receipt={schoolHit,i,turn:state.turn,w:before.w,slot:0,count:lines.length,points,flat,gold,borrowFactor,returned};
  assert.deepEqual(M.list([before,{...state,receipt}])[0].score,award);
  assert.equal(P.school({...receipt,schoolHit:{...schoolHit,label:'<img>'}}).label,'星罗大成');
  for(const bad of [{id:'constructor'},{id:['star']},{level:'3'},{level:1},{value:'240'},{value:120}]) {
    const tampered={...black,schoolHit:{...schoolHit,...bad}};
    assert.equal(P.school(tampered),null);
    assert.equal(P.plan(tampered,before),null);
  }
  assert.equal(P.school({...receipt,i:81}),null);
  const old={...before,school:undefined,rulesVersion:22};
  const played=G.play(old,i);
  const plan=P.plan(played.black,old), review=M.explain(played.black,old,played.state);
  assert(!B.timeline(plan,review).school);
  assert(!review.title.includes('星罗'));
  assert.equal(plan.total+schoolHit.value,points);
});

function ornaments() {
  const element=()=>({
    style:{},children:[],classList:{add(){}},setAttribute(){},
    append(node){this.children.push(node)}
  });
  const images=[],calls=[];
  const fx=vm.runInNewContext(fs.readFileSync(require.resolve('./radiance.js'),'utf8')+';Radiance',{
    document:{createElement:element}, Image:class {constructor(){images.push(this)}}
  });
  const animate=(node,frames,ms)=>calls.push({node,frames,ms});
  return {fx,images,calls,element,animate};
}

test('school sheet loads once on demand and a cold or broken atlas keeps the fallback',async()=>{
  const {fx,images,element}=ornaments(),root=element();
  const {plan}=scene('guard',3),step=plan.steps.find(e=>e.tag==='school');
  const show=()=>fx.charm({root,step});
  assert(!images.some(i=>i.src==='school-charms.webp'));
  fx.prepareSchools();fx.prepareSchools();
  const sheets=images.filter(i=>i.src==='school-charms.webp');
  assert.equal(sheets.length,1);
  assert(!show());
  sheets[0].decode=async()=>{throw Error('decode failed')};
  await sheets[0].onload();
  assert(!show());
  assert.equal(root.children.length,0);
});

test('school ornaments share one beat, never duplicate a dial, and clear by the painted finale',async()=>{
  const {fx,images,calls,element,animate}=ornaments();
  fx.prepareSchools();
  await Promise.all(images.map(i=>i.onload()));
  const silhouettes=new Set();
  for(const {id} of Schools.list) for(const level of [2,3]) {
    const {plan,award}=scene(id,level);
    for(const options of [{},{slow:true},{quick:true}]) {
      const clock=B.timeline(plan,award,options);
      const step=clock.items.find(e=>e.tag==='school');
      const root=element(),art=clock.route && {focusY:27},focus=art || clock.accent;
      calls.length=0;
      assert(fx.charm({root,clock,step,art,focus,animate,top:82}));
      assert.equal(root.children.length,1);
      const children=root.children[0].children;
      const brush=children.find(c=>c.className.startsWith('charm-brush'));
      if(focus) assert(!brush);
      else {
        assert.equal(brush.textContent,step.label);
        assert.equal(brush.children[0].textContent,'+'+step.value);
      }
      assert.equal(children.filter(c=>c.className.startsWith('charm-icon')).length,id==='gold'?2:1);
      silhouettes.add(children.find(c=>c.className==='charm-wake').innerHTML);
      for(const {frames,ms} of calls) {
        assert(ms>0 && step.at+ms*clock.speed<=(art?clock.climax:clock.duration));
        assert.equal(frames.at(-1).opacity,0);
      }
    }
  }
  assert.equal(silhouettes.size,5);
});
