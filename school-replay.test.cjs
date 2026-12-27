'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const G=require('./engine.js');
const R=require('./replay.js');
const F=require('./festival.js');
const Link=require('./highlight-link.js');
const build=require('./scripts/edge.cjs');
const {select,upgrade}=require('./scripts/adventure.cjs');

// Recorded complete games, independent of subsequent changes to the test player.
const journey={rulesVersion:24,seed:1,starter:'plain',board:'journey',score:5665,
  moves:'2i1j2p243b0xgr2l2o2f2c6x3o3r3u3n3igw392g191w6s030o6x191x0l2l6v301f0x0r232r031o1f441l3f431r332x263c6v2c16292v402f2i6s4f3r4r3h292f301o6s100c6u0x09431l0r0i4f494c4i4r'};
const daily={rulesVersion:24,seed:20261219,starter:'plain',board:'2026-12-19',score:2625,
  moves:'41011j2p253b0ygo1j2p3a3u6x1l2l3313gt2q1j3w222i0i2n2w2r6x1y262a6v3o3s0c3i'};
const legacy={rulesVersion:24,seed:24,starter:'plain',board:'journey',score:200,
  moves:'1f1i202l0u096u000306090f0i0l0o0r0u101316191c1l1o1r'};
const oldHeal={rulesVersion:27,seed:24,starter:'plain',board:'journey',score:1450,
  moves:'201f171j2y1t2e3i6w2m6s363r6x3d1f202k11271y24296u0u0s2m2v07266x33391b1q293g1y3x6v132u1u101o2a272d6s2i2f6v2i29266s2c2f262r'};
// Three anchors on B5–F5, with D5 and F5 closed to white. Both games play
// through the third clear on turn 21, then take different routes.
const throughThird='2i1x2320261l333m173d372q31396u2h2l2r6x2m2t6u2l2r6x';
const loop={rulesVersion:28,seed:1058,starter:'anchor',board:'journey',score:21095,
  moves:throughThird+'2l6v2r2zhe332x342z352x6u2x342z352x2x342z6w352x2x34k02z352x2x342z352x2x342z352x2x342z352x2x342z352x2x342z352x2x342z352x2x342z352x2x342z332x332x332x332x2x'};
const reroute={...loop,rulesVersion:29,score:9655,
  moves:throughThird+'1c3c080b296v2l2x35he2x330u0c6s03002x332z6u2x4r233m2a6s4x492x332x352x2c293m2g2j2l336w2x35332i362g1p4fk0332x332z2x100c2a3s0104070j4c332x352x0l0o2m3a4i332x2x333f29'};
// The three endless branches start with the same board, hand and skills.
const crossing='1m2s27110f6u2x162c1s3i6x3633393e3f6w07262u1j0d0a6s0i0f6x200u1f1d2p3e240y0c6v2l092c2l2jhl2x3330391o1l1r1u3l3o6s3u3x301i0s2f332c1l032y3l496u6s26242c1l3u301i1p100c2c302x37391r1o1f3l2x1r0m0a3a1a161l0u101r1i2i6u3x1f393o330r1x2c2l0n';
const endless={rulesVersion:26,seed:70151,starter:'plain',board:'journey'};
const branches=['keep','refresh','swap'].map((kind,i)=>({
  ...endless,score:[6112,6252,6712][i],
  moves:crossing+'k'+i+'2o460x102f33131r1o322f300r1r'+(kind==='swap'?'1k0r1i2u3g':'1i0r1j2w3h')+'0a0c'
}));
const newSchool={...endless,seed:70001,score:5042,
  moves:'1w30192f3l6w2h193l306x193l2h6s0o036u0o19326x1x202i1d6s3o336u1x1g2m363t2c1l333v2y1s172g0g136u29202u302p100x19134r3l4c2g2v1c3l3r3x333o6u2c262a1f1c3l2u1o292y0x266s2x306s0r032u3l30473j4u0r032x294b4x6w2l2f336s2u2x504x53333010130f1r1l0f3l26k2291i2u260w061x1l06'};
const sun={...endless,seed:70239,score:10690,
  moves:'0w1f1c1i1l1o6v40201g2m096x2u1o29140ihn1f1c1i19166x201c2i1i10062u0c1w2chi1f1c6s1o1l16110whn2h261i0v2z091l3u1i2q0c2i293t3n1n3z333o1p3x6v1j1o2u'};
const copy=x=>JSON.parse(JSON.stringify(x));
const token=n=>n.toString(36).padStart(2,'0');

// Current games use the real hand and refund order. Choose the school by
// clear number, so no scripted move assumes a specific stone is in a slot.
function record({seed,board='journey',survival=false,choices,version=G.rulesVersion,resources=false}) {
  const start=G.adventure(seed,'plain',version);
  const states=[board==='journey'?start:F.open(start,board)];
  while(!states.at(-1).over) {
    assert(states.length<R.maxActions);
    const {s,move}=select(states.at(-1),survival);
    if(s!==states.at(-1)) states.push(s);
    let next=G.play(s,move.i,move.slot).state;
    if(next.reward) {
      const pick=choices[next.clears];
      next=pick ? G.upgrade(next,...pick) : upgrade(next,resources);
      assert(next);
    }
    states.push(next);
  }
  const {starter,rulesVersion,score}=states.at(-1);
  return {seed,starter,rulesVersion,board,score,moves:R.encode(states,version)};
}
function schoolRuns(version=G.rulesVersion) {
  // Only the second skill token (Storm + oath) changes between branches.
  const goldRun=major=>record({version,seed:version>=27?107:10,survival:true,choices:{
    1:['forge'],3:['storm','risk',major],5:['greed',undefined,version<26?false:undefined],8:['slant',undefined,false]
  }});
  const mastered=record({...daily,version,choices:{
    2:version>=27?['edge','W']:undefined,3:['echo','risk','star'],5:['school','star']
  }});
  return {formed:goldRun('gold'),unformed:version<26?goldRun(false):null,mastered};
}

// The UI replaces a placement checkpoint with its reward, keeping fusions.
function history({seed,starter,board,moves,rulesVersion}) {
  const start=G.adventure(seed,starter,rulesVersion);
  const states=[board==='journey'?start:F.open(start,board)];
  for(const t of moves.match(/../g)) {
    const code=parseInt(t,36), next=R.step(states.at(-1),code);
    assert(next,t);
    if(R.isReward(code)) states.pop();
    states.push(next);
  }
  return states;
}

test('v1.27 directed picks keep their tokens even if the skill was also offered',()=>{
  const first=history({...journey,moves:'2i1j2p243b0x'});
  const third=history({...journey,moves:'2i1j2p243b0xgs2l2o2f2c6x3o3r3u3n3i'});
  assert(G.offers(first.at(-1)).includes('forge'));
  assert(G.offers(third.at(-1)).includes('slant'));
  for(const [i,id] of ['gold','wood','tide','guard','star'].entries()) {
    for(const [states,kind,code] of [[first,'school',600+i],[third,'schoolRisk',605+i]]) {
      const before=states.at(-1), after=G.upgrade(before,kind,id,false);
      assert.equal(after.school.id,id);
      if(kind==='schoolRisk') assert.equal(after.path.last.kind,'risk');
      assert(R.isReward(code));
      assert.deepEqual(R.step(before,code),after);
      const updated=[...states.slice(0,-1),after];
      assert.equal(R.encode(updated,24),R.encode(states,24)+token(code));
      const link=Link.encode(updated,after.turn);
      assert.equal(link,'o.0.1.'+R.encode(states,24));
      assert.equal(Link.decode(link+token(code)),null);
    }
  }
});

test('complete games survive JSON saves, old links and level two and three scoring replays',()=>{
  assert.equal(G.rulesVersion,32);
  for(const input of [journey,daily,legacy]) {
    const states=copy(history(input));
    assert.equal(R.encode(states,24),input.moves);
    assert.deepEqual(copy(R.verify(input,24)),states.at(-1));
    assert.throws(()=>R.encode(states),/Invalid opening/);
  }
  assert.equal(R.verify(legacy,24).school,undefined);
  assert.equal(Link.decode('n.0.1.241j211y2829').move.black.points,200);
  assert.deepEqual(R.verify(journey,24).school,{id:'guard',uses:2,hits:3,bonus:560,at:15,risk:true});
  for(const [input,turn,id,level,value,points] of [
    [journey,21,'guard',2,140,1180],[journey,52,'guard',3,280,620],[daily,24,'gold',2,100,900]
  ]) {
    const states=history(input);
    const {move}=Link.decode(Link.encode(states,turn));
    assert.deepEqual(move.black.schoolHit,{id,level,value});
    assert.equal(move.black.points,points);
    assert.equal(move.state.score,states.find(s=>s.turn===turn).score);
  }
});

test('v25 natural and legacy schools retain their old scores, undo branches and shared highlights locally',()=>{
  const {formed,unformed,mastered}=schoolRuns(25);
  assert.equal(formed.moves.replace('im','g5'),unformed.moves);
  for(const input of [unformed,formed,mastered]) {
    const states=copy(history(input)), end=states.at(-1);
    assert.equal(R.encode(states,25),input.moves);
    assert.deepEqual(copy(R.verify(input,25)),end);
    assert.throws(()=>R.verify(input),/Incompatible rules/);
    assert.throws(()=>R.verify({...input,score:input.score+100},25),/Score mismatch/);
    if(input===mastered) {
      assert.equal(end.score,4245);
      assert.deepEqual(end.skills,['edgewise','echo','slant']);
      assert.deepEqual([end.school.id,end.school.uses,end.school.mode],['star',1,'study']);
      continue;
    }
    const current=input===formed;
    assert.deepEqual(end.skills,['forge','storm','greed','slant']);
    assert.equal(end.score,current?6560:5810);
    const scene=Link.decode(Link.encode(states,30));
    assert.equal(scene.move.black.points,current?900:800);
    assert.deepEqual(scene.move.black.schoolHit,current?{id:'gold',value:100,level:2}:undefined);
    const joined=states[15];
    assert.deepEqual(joined.school,current?{id:'gold',mode:'auto',uses:0,at:15,risk:true,hits:0,bonus:0}:undefined);
    const prefix=states.slice(0,15);
    const before=Link.decode(Link.encode(states,15)).move.state;
    const alternate=G.upgrade(before,'storm','risk',current?false:'gold');
    assert.equal(R.encode([...prefix,alternate],25),(current?unformed:formed).moves.slice(0,36));
  }
});

test('v26 requires school tokens for new formations, including oaths and directed study',()=>{
  const {formed,mastered}=schoolRuns(26);
  const guard=record({version:26,seed:6,choices:{1:['school','guard'],3:['schoolRisk','guard']}});
  const gold=record({...daily,version:26,choices:{1:['school','gold'],3:['schoolRisk','gold']}});
  assert.deepEqual([guard.score,gold.score,formed.score,mastered.score],[2010,7025,6350,4675]);
  for(const input of [formed,mastered,guard,gold]) {
    const states=copy(history(input));
    assert.equal(R.encode(states,26),input.moves);
    assert.deepEqual(copy(R.verify(input,26)),states.at(-1));
    assert.throws(()=>R.verify(input),/Incompatible rules/);
  }
  const states=history(formed);
  const first=Link.decode(Link.encode(states,5)).move.state;
  for(let code=600;code<610;code++) assert.equal(R.step(first,code),null);
  const third=Link.decode(Link.encode(states,15)).move.state;
  assert.equal(G.offers(third)[2],'storm');
  for(const code of [248,581,600,605]) assert.equal(R.step(third,code),null);
  assert.deepEqual(R.step(third,670),states[15]);
  assert.equal(states.find(s=>s.clears===5).goldGift,true);
  assert.equal(states.find(s=>s.clears===7).skills.length,4);
  assert.equal(states.at(-1).skills.length,4);
  assert.throws(()=>R.verify({...formed,moves:formed.moves.replace('im','g5')},26),/Illegal action/);
});

test('the same ordinary fives grant one extra stone once in v27 and again at low stock in v28',()=>{
  const states=copy(history(oldHeal));
  assert.equal(R.encode(states,27),oldHeal.moves);
  assert.deepEqual(copy(R.verify(oldHeal,27)),states.at(-1));
  assert.throws(()=>R.encode(states),/Invalid opening/);
  assert.throws(()=>R.verify(oldHeal),/Incompatible rules/);
  for(const [turn,stock,extra] of [[26,9,1],[34,4,0]]) {
    const link=Link.encode(states,turn);
    assert.match(link,/^r\.0\.o\./);
    const {before,move}=Link.decode(link);
    assert.equal(before.rulesVersion,27);
    assert.equal(before.bag.length,stock);
    assert(before.skills.includes('heal'));
    assert.deepEqual([move.black.removed.length,move.black.healBonus,move.black.returned],[5,extra,3+extra]);
    // The same inputs through the second five use different refund rules.
    const current=history({...oldHeal,rulesVersion:28,moves:link.split('.').at(-1)});
    const shared=Link.encode(current,turn);
    assert.equal(shared,'s'+link.slice(1));
    const scene=Link.decode(shared);
    assert.equal(scene.before.bag.length,stock);
    assert.deepEqual([scene.move.black.healBonus,scene.move.black.healGain,scene.move.black.returned],[1,1,4]);
    assert.equal(scene.move.state.bag.length,move.state.bag.length+1-extra);
  }
});

test('v28 repeats still play locally, while v29 requires another line before returning',()=>{
  const old=copy(history(loop));
  assert.equal(R.encode(old,28),loop.moves);
  assert.equal(R.verify(loop,28).clears,60);
  assert.throws(()=>R.verify(loop),/Incompatible rules/);
  assert.throws(()=>R.verify({...loop,rulesVersion:29,lineRun:[]},29),/Illegal action/);
  const fourth=Link.encode(old,22);
  assert.equal(fourth,'s.3.te.'+throughThird+'2l');
  assert.equal(Link.decode(fourth).move.black.i,31);
  assert.equal(Link.decode('t'+fourth.slice(1)),null);

  const current=copy(history(reroute));
  assert.equal(R.encode(current,29),reroute.moves);
  assert.deepEqual(copy(R.verify(reroute,29)),current.at(-1));
  const third=Link.encode(current,21);
  assert.equal(third,'t'+Link.encode(old,21).slice(1));
  assert.equal(Link.decode(third).move.black.points,Link.decode('s'+third.slice(1)).move.black.points);
  const restored=Link.decode(Link.encode(current,27));
  assert.deepEqual(restored.move.black.lines,[[29,30,31,32,33]]);
  assert.equal(restored.before.clears,5);
  assert.equal(restored.move.state.w,8);

  const blocked=current.find(s=>s.turn===21);
  assert.equal(R.step(blocked,parseInt('2l',36)),null);
  const [line]=blocked.lineRun;
  assert.equal(line.closed,true);
  for(const edit of [undefined,[],[{...line,count:1}],[{...line,closed:false}],[{...line,cells:[0,1,2,3,4]}]]) {
    blocked.lineRun=edit;
    assert.throws(()=>R.encode(current,29),/Incompatible history/);
    assert.equal(Link.encode(current,21),null);
  }
});

test('endless choices use one action, only at the crossing, even if the trade forms a new school',()=>{
  const before=history({...endless,moves:crossing}).at(-1);
  assert.equal(before.clears,21);
  assert(before.reward && before.event.stage);
  for(const code of [0,243,246,249,254,336,582,600,620,719,723,720.5,900]) assert.equal(R.step(before,code),null);
  const old=history({...journey,moves:'2i1j2p243b0x'}).at(-1);
  for(const [index,kind] of ['keep','refresh','swap'].entries()) {
    const code=720+index;
    assert(R.isReward(code));
    assert.equal(R.step(old,code),null);
    const picked=R.step(before,code);
    assert.equal(picked.recast,kind);
    assert(!picked.reward);
    assert.equal(!!picked.refreshed,kind==='refresh');
    assert.equal(picked.skills.includes('seal'),kind==='swap');
    assert.equal(picked.skills.includes('revive'),kind!=='swap');
    for(const repeat of [720,721,722]) assert.equal(R.step(picked,repeat),null);
    const input=branches[index], states=copy(history(input));
    assert.equal(R.encode(states,26),input.moves);
    assert.deepEqual(copy(R.verify(input,26)),states.at(-1));
    assert.equal(states.at(-1).school.hits,kind==='refresh'?4:3);
    const share=Link.encode(states,picked.turn);
    assert.equal(share.split('.').at(-1),crossing);
    assert.equal(Link.decode(share+token(code)),null);
    const later=states.find(s=>s.clears===22);
    assert.equal(Link.decode(Link.encode(states,later.turn)).before.recast,kind);
  }
  const states=history(newSchool);
  const first=states.find(s=>s.clears===21);
  assert.equal(first.school.at,first.turn);
  assert.equal(first.school.id,'tide');
  assert.equal(first.recast,'swap');
  assert.equal(R.encode(states,26),newSchool.moves);
  assert.throws(()=>R.verify({...newSchool,moves:newSchool.moves.replace('k2','k1')},26),/Illegal action/);
  for(const t of ['','k3','k1k1','6u','k0'])
    assert.throws(()=>R.verify({...branches[1],moves:branches[1].moves.replace('k1',t)},26));
});

test('double-gold highlights and mastery resources are re-derived from a full game',()=>{
  const states=copy(history(sun));
  assert.equal(R.encode(states,26),sun.moves);
  const end=R.verify(sun,26);
  assert.deepEqual([end.score,end.clears,end.peak],[10690,12,2580]);
  assert.equal(end.aiVersion,3);
  assert.throws(()=>R.encode(states),/Invalid opening/);
  for(const turn of [42,45,49,57]) {
    const {before,move}=Link.decode(Link.encode(states,turn));
    assert(before.goldGift);
    assert.equal(move.black.goldFactor,3);
  }
  for(const patch of [{goldGift:false},{secondTrace:{}},{spentWood:[0]},{pendingLock:true},
      {wave:true},{recast:'swap'},{refreshed:true}]) {
    const forged=copy(states);
    Object.assign(forged.at(-1),patch);
    assert.throws(()=>R.encode(forged,26),/Incompatible history/);
  }
});

test('a shared skill records the chosen major separately from the ordinary offer or directed study',()=>{
  for(const [seed,kind,target,prefix,base] of [
    [7,'echo',undefined,'1x222i1j31106u202k1c330r6x231r1c2k350r6u272p1k3a2j312m1a0l6x3612',620],
    [5,'school','wood','2n1f20383r6w1l33253l6x353l1m6w1l201f0u0r2r260f3f6x2r1f3f3y0r',640],
    [15,'echo',undefined,'211x231u1r6u1u1t1x1c2i0r246x1x356u1z1c2o002e2l2i2f6x2i1i0i10h92o3c2i1i0i104i1l102s3c',630],
  ]) {
    const states=history({...journey,seed,moves:prefix});
    const before=states.at(-1);
    for(const [id,index] of [['wood',1],['star',4]]) {
      const after=G.upgrade(before,kind,target,id);
      assert.equal(after.school.id,id);
      assert.equal(after.skills.at(-1),'echo');
      assert.equal(after.school.studyId,target);
      assert.equal(after.school.uses,Number(kind==='school'));
      const branch=copy([...states.slice(0,-1),after]);
      const code=base+index;
      assert(R.isReward(code));
      assert.equal(R.encode(branch,24),prefix+token(code));
      assert.deepEqual(R.step(before,code),after);
      assert.equal(Link.encode(branch,after.turn).split('.').at(-1),prefix);
      for(const patch of [{id:'guard'},{uses:2},{studyId:'guard'},{risk:true},{bonus:500},{mode:'invalid'}]) {
        const forged=copy(branch);
        Object.assign(forged.at(-1).school,patch);
        assert.throws(()=>R.encode(forged,24),/Incompatible history/);
      }
    }
    assert.equal(R.step(before,base),null);
    assert.equal(R.step(before,base+41),null);
  }
});

test('new picks cannot force an ineligible school or charge an oath off schedule',()=>{
  const states=history({...journey,moves:'2i1j2p243b0x'}), first=states.at(-1);
  for(let code=620;code<700;code++) {
    assert(R.isReward(code));
    assert.equal(R.step(states[0],code),null);
    const after=R.step(first,code);
    if(!after) continue;
    assert.equal(after.school.mode,'study');
    assert.equal(after.school.risk,false);
    assert.equal(after.school.id,after.school.studyId);
    assert.equal(R.encode([...states.slice(0,-1),after],24),R.encode(states,24)+token(code));
  }
  for(const code of [619,620.5,699.5,700,701]) {
    assert(!R.isReward(code));
    assert.equal(R.step(first,code),null);
  }
  const active=history({...journey,moves:'2i1j2p243b0xib2l2o2f2c6x3o3r3u3n3i'}).at(-1);
  assert.equal(G.offers(active)[0],'slant');
  for(const code of [246,579,600,605]) assert.equal(R.step(active,code),null);
  assert.equal(R.step(active,247).skills.at(-1),'spring');
  assert.equal(R.step(active,624).school.id,'star');
  assert.equal(R.step(active,664).school.risk,true);
});

test('v1.27 save with all three ordinary skills can resume and register its school at the next pick',()=>{
  const moves='211c1i1f191m6u1c1i1g1a166x1g2l0w0a6v231x261u6x0u090r0y110o6u231x261u1o1r332g140f2u0i1i262c2f';
  const states=copy(history({...journey,seed:3,moves})), before=states.at(-1);
  assert.equal(before.turn,41);
  assert.deepEqual(before.skills,['edgewise','slant','echo']);
  assert.equal(before.school,undefined);
  const resumed=G.upgrade(before,'greed');
  assert.equal(resumed.score,before.score);
  assert.equal(resumed.school.id,'star');
  assert.equal(resumed.school.uses,0);
  assert.equal(resumed.school.hits,0);
  assert.deepEqual(R.step(before,624),resumed);
  assert.equal(R.encode([...states.slice(0,-1),resumed],24),moves+token(624));
  assert.equal(R.step(before,246).school,undefined);
});

test('unknown actions, wrong reward windows, excessive picks and forged saves fail closed',()=>{
  const states=history(journey), first=history({...journey,moves:'2i1j2p243b0x'}).at(-1);
  for(const code of [583,599,610,1295,600.5]) {
    assert.equal(R.isReward(code),false);
    assert.equal(R.step(first,code),null);
  }
  for(const code of [600,605]) {
    assert.equal(R.step(states[0],code),null);
    assert.equal(R.step(Link.decode(Link.encode(states,21)).move.state,code),null);
    assert.equal(R.step(Link.decode(Link.encode(states,25)).move.state,code),null);
  }
  assert.equal(R.step(first,605),null);
  const prefix=states.slice(0,states.findIndex(s=>s.turn===21)+1);
  for(const patch of [{id:'wood'},{uses:1},{hits:2},{bonus:160},{at:14},{risk:false},{extra:1}]) {
    const forged=copy(prefix);
    Object.assign(forged.at(-1).school,patch);
    assert.throws(()=>R.encode(forged,24),/Incompatible history/);
    assert.equal(Link.encode(forged,21),null);
  }
});

test('bundled ranking handler derives both boards from moves and rejects inflated totals before ranking',async()=>{
  const env={SUPABASE_URL:'https://rpc.invalid',SUPABASE_SERVICE_ROLE_KEY:'test-role',
    SUPABASE_PUBLISHABLE_KEYS:'{"default":"test-key"}'};
  const writes=[];
  let handle;
  vm.runInNewContext(build(),{
    Deno:{env:{get:key=>env[key]},serve:fn=>{handle=fn}},
    Date:class extends Date {static now(){return Date.parse('2026-12-19T00:00:00Z')}},
    crypto:webcrypto,TextEncoder,Response,Blob,AbortSignal,
    async fetch(url,init) {
      if(url.endsWith('/yijing_allowed')) return Response.json(true);
      assert.equal(url,'https://rpc.invalid/rest/v1/rpc/yijing_rank_v2');
      const {b,entry}=JSON.parse(init.body);
      writes.push({b,entry});
      const result={board:b,mine:{...entry,rank:1},leaders:[]};
      return Response.json({...result,today:{...result,board:'day:2026-12-19'}});
    }
  });
  const submit=input=>handle(new Request('https://edge.invalid/ranking',{method:'POST',
    headers:{apikey:'test-key','content-type':'application/json'},
    body:JSON.stringify({op:'submit',token:'01'.repeat(32),name:'棋手',...input,
      school:{id:'star',bonus:9999},schoolHit:{value:9999},turn:1,clears:999})}));
  const {formed,mastered}=schoolRuns();
  const {unformed}=schoolRuns(25);
  const guard=record({seed:6,choices:{1:['school','guard'],3:['schoolRisk','guard']}});
  const gold=record({...daily,choices:{1:['school','gold'],3:['schoolRisk','gold']}});
  // This line can spend the fourth school hit. Keep, refresh and swap must
  // all round-trip even when their actions diverge after crossing.
  const recasts=['keep','refresh','swap'].map(kind=>record({
    seed:196,survival:true,resources:true,choices:{21:[kind]}
  }));
  const runs=[guard,gold,formed,mastered,...recasts];
  for(const input of runs) {
    const states=history(input);
    const {turn,clears,bestStreak:streak,aiVersion,school}=states.at(-1);
    assert.equal(aiVersion,4);
    assert(school && clears>=3);
    if(input===formed) assert(states.at(-1).goldGift);
    if(input===mastered) assert.deepEqual(states.at(-1).skills.slice(0,3),['edgewise','echo','slant']);
    if (recasts.includes(input)) {
      const index=recasts.indexOf(input);
      assert.equal(states.at(-1).recast,['keep','refresh','swap'][index]);
      // Refresh buys one use, while this swap completes the Guard school.
      assert.equal(school.hits,[3,4,4][index]);
    }
    const last=states.find(s=>s.clears===clears);
    assert.equal(Link.decode(Link.encode(states,last.turn)).move.state.score,input.score);
    const res=await submit(input);
    assert.equal(res.status,200,'seed '+input.seed+' score '+input.score);
    assert.equal((await res.json()).mine.score,input.score);
    assert.deepEqual(writes.at(-1),{b:input.board,entry:{name:'棋手',score:input.score,turn,
      clears,streak,seed:input.seed,starter:input.starter}});
  }
  for(const patch of [{score:guard.score+1},{moves:guard.moves.replace('i5','j9')},
    {moves:guard.moves.replace('j9',token(583))},{moves:guard.moves.slice(0,-2)}]) {
    const res=await submit({...guard,...patch});
    assert.equal(res.status,422);
    assert.deepEqual(await res.json(),{error:'replay'});
  }
  const refresh=recasts[1], actions=refresh.moves.match(/../g);
  assert(actions.includes('k1'));
  for(const invalid of [reroute,loop,{...loop,rulesVersion:G.rulesVersion,lineRun:[]},
    journey,daily,legacy,oldHeal,{...oldHeal,rulesVersion:G.rulesVersion},unformed,{...legacy,rulesVersion:25},
    sun,newSchool,...branches,{...sun,rulesVersion:G.rulesVersion,aiVersion:3},
    {...unformed,rulesVersion:G.rulesVersion},{...formed,score:formed.score+1},
    {...formed,moves:formed.moves.replace('im',token(671))},
    {...formed,moves:formed.moves.replace('im','g5')},
    {...guard,moves:guard.moves.replace('i5',token(603))},
    ...['','k3','k1k1','6u','k0'].map(t=>({...refresh,moves:actions.map(a=>a==='k1'?t:a).join('')}))]) {
    assert.equal((await submit(invalid)).status,422);
  }
  assert.equal(writes.length,runs.length);
});
