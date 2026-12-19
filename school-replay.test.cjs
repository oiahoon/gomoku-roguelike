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

test('each directed pick uses a single stable token even if the skill is also offered',()=>{
  const first=history({...journey,moves:'2i1j2p243b0x'});
  const third=history({...journey,moves:'2i1j2p243b0xgs2l2o2f2c6x3o3r3u3n3i'});
  assert(G.offers(first.at(-1)).includes('forge'));
  assert(G.offers(third.at(-1)).includes('slant'));
  for(const [i,id] of ['gold','wood','tide','guard','star'].entries()) {
    for(const [states,kind,code] of [[first,'school',600+i],[third,'schoolRisk',605+i]]) {
      const before=states.at(-1), after=G.upgrade(before,kind,id);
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
  for(const [input,turn,clears,streak] of [[journey,71,13,2],[daily,31,5,2],[legacy,24,1,1]]) {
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
  assert.equal(writes.length,3);
});
