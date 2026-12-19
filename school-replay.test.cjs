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

// Recorded complete games, independent of subsequent changes to the test player.
const journey={seed:1,starter:'plain',board:'journey',score:5165,
  moves:'2i1j2p243b0xgr2l2o2f2c6x3o3r3u3n3igw392g191w6s030o6x191x0l2l6v301f0x0r232r031o1f441l3f431r332x263c6v2c16292v402f2i6s4f3r4r3h292f301o6s100c6u0x09431l0r0i4f494c4i4r'};
const daily={seed:20261219,starter:'plain',board:'2026-12-19',score:2375,
  moves:'41011j2p253b0ygo1j2p3a3u6x1l2l3313gt2q1j3w222i0i2n2w2r6x1y262a6v3o3s0c3i'};
const legacy={seed:24,starter:'plain',board:'journey',score:200,
  moves:'1f1i202l0u096u000306090f0i0l0o0r0u101316191c1l1o1r'};
// Identical placements and skill choices. Only the second skill token
// (Storm + oath) changes between the two versions of this seed.
const formed={seed:10,starter:'plain',board:'journey',score:2917,
  moves:'2m211z241v266v201x241v266x211y231w26im2p2j2t281n3z25353l6x3p1y296u2n1f0t05262f353n3o1l'};
const unformed={...formed,score:2817,moves:formed.moves.replace('im','g5')};
const mastered={...daily,score:2505,
  moves:'202o1c3c416u212o2l1f363r6x1c3c41ig1k2i0i2o2n2u2r6x1c2o3c0pib1d1g2m0v1v0d1s141o'};
const copy=x=>JSON.parse(JSON.stringify(x));
const token=n=>n.toString(36).padStart(2,'0');

// The UI replaces a placement checkpoint with its reward, keeping fusions.
function history({seed,starter,board,moves}) {
  const start=G.adventure(seed,starter);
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
      assert.equal(R.encode(updated),R.encode(states)+token(code));
      const link=Link.encode(updated,after.turn);
      assert.equal(link,'n.0.1.'+R.encode(states));
      assert.equal(Link.decode(link+token(code)),null);
    }
  }
});

test('complete games survive JSON saves, old links and level two and three scoring replays',()=>{
  assert.equal(G.rulesVersion,23);
  for(const input of [journey,daily,legacy]) {
    const states=copy(history(input));
    assert.equal(R.encode(states),input.moves);
    assert.deepEqual(copy(R.verify(input)),states.at(-1));
  }
  assert.equal(R.verify(legacy).school,undefined);
  assert.equal(Link.decode('n.0.1.241j211y2829').move.black.points,200);
  assert.deepEqual(R.verify(journey).school,{id:'guard',uses:2,hits:3,bonus:560,at:15,risk:true});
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

test('natural schools survive undo, JSON, oath, highlights and server verification without changing old totals',()=>{
  for(const input of [unformed,formed,mastered]) {
    const states=copy(history(input)), end=states.at(-1);
    assert.equal(R.encode(states),input.moves);
    assert.deepEqual(copy(R.verify(input)),end);
    assert.throws(()=>R.verify({...input,score:input.score+100}),/Score mismatch/);
    if(input===mastered) {
      assert.deepEqual(end.skills,['edgewise','echo','slant']);
      assert.deepEqual([end.school.id,end.school.uses,end.school.mode],['star',1,'study']);
      continue;
    }
    const current=input===formed;
    assert.deepEqual(end.skills,['forge','storm','greed']);
    assert.equal(end.score,current?2917:2817);
    const scene=Link.decode(Link.encode(states,28));
    assert.equal(scene.move.black.points,current?725:625);
    assert.deepEqual(scene.move.black.schoolHit,current?{id:'gold',value:100,level:2}:undefined);
    const joined=states[16];
    assert.deepEqual(joined.school,current?{id:'gold',mode:'auto',uses:0,at:16,risk:true,hits:0,bonus:0}:undefined);
    const prefix=states.slice(0,16);
    const before=Link.decode(Link.encode(states,16)).move.state;
    const alternate=G.upgrade(before,'storm','risk',current?false:'gold');
    assert.equal(R.encode([...prefix,alternate]),(current?unformed:formed).moves.slice(0,38));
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
      assert.equal(R.encode(branch),prefix+token(code));
      assert.deepEqual(R.step(before,code),after);
      assert.equal(Link.encode(branch,after.turn).split('.').at(-1),prefix);
      for(const patch of [{id:'guard'},{uses:2},{studyId:'guard'},{risk:true},{bonus:500},{mode:'invalid'}]) {
        const forged=copy(branch);
        Object.assign(forged.at(-1).school,patch);
        assert.throws(()=>R.encode(forged),/Incompatible history/);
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
    assert.equal(R.encode([...states.slice(0,-1),after]),R.encode(states)+token(code));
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
  assert.equal(R.encode([...states.slice(0,-1),resumed]),moves+token(624));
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
    assert.throws(()=>R.encode(forged),/Incompatible history/);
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
  for(const [input,turn,clears,streak] of [[journey,71,13,2],[daily,31,5,2],[legacy,24,1,1],
    [unformed,38,6,2],[formed,38,6,2],[mastered,34,5,2]]) {
    const res=await submit(input);
    assert.equal(res.status,200);
    assert.equal((await res.json()).mine.score,input.score);
    assert.deepEqual(writes.at(-1),{b:input.board,entry:{name:'棋手',score:input.score,turn,
      clears,streak,seed:input.seed,starter:input.starter}});
  }
  for(const patch of [{score:journey.score+1},{moves:journey.moves.replace('gr','gw')},
    {moves:journey.moves.replace('gw',token(583))},{moves:journey.moves.slice(0,-2)}]) {
    const res=await submit({...journey,...patch});
    assert.equal(res.status,422);
    assert.deepEqual(await res.json(),{error:'replay'});
  }
  for(const invalid of [{...unformed,score:formed.score},{...formed,score:unformed.score},
    {...formed,moves:formed.moves.replace('im',token(671))}]) {
    assert.equal((await submit(invalid)).status,422);
  }
  assert.equal(writes.length,6);
});
