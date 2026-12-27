'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const {webcrypto,createHash} = require('node:crypto');
const build = require('./scripts/edge.cjs');
const G=require('./engine.js'), R=require('./replay.js'), F=require('./festival.js');
const {select,upgrade}=require('./scripts/adventure.cjs');

// Exercise the actual edge bundle, including the production replay engine.
// The environment, clock, RPC transport and credentials are test doubles.
const script = new vm.Script(build(),{filename:'ranking-bundle.js'});
const origin = 'https://oiahoon.github.io';
const token = '01'.repeat(32);
const hash = value => createHash('sha256').update(value).digest('hex');
const player = hash('yijing.player.'+token);
const {input:journey,...played}=currentRun(24);
const {input:daily,...playedDaily}=currentRun(20261217,'2026-12-17');
const midnight = Date.parse('2026-12-16T16:00:00Z');

// Run the local player and compare the complete result to the edge bundle.
function playGame(seed,board,version) {
  const start=G.adventure(seed,'plain',version);
  const states=[board==='journey'?start:F.open(start,board)];
  while(!states.at(-1).over) {
    assert(states.length<R.maxActions);
    const {s,move}=select(states.at(-1),true);
    if(s!==states.at(-1)) states.push(s);
    const next=G.play(s,move.i,move.slot).state;
    states.push(next.reward?upgrade(next,true):next);
  }
  return states;
}
function currentRun(seed,board='journey') {
  const states=playGame(seed,board,G.rulesVersion), start=states[0];
  const {score,turn,clears,bestStreak:streak}=states.at(-1);
  const input={op:'submit',token,name:'测试_棋手9',starter:start.starter,rulesVersion:start.rulesVersion,
    seed,board,score,moves:R.encode(states)};
  return {input,score,turn,clears,streak};
}

function fixture({now=midnight,limit=0,unavailable=false,legacy=false,rankResult}={}) {
  const calls = [], logs = [];
  const env = {SUPABASE_URL:'https://rpc.invalid',
    SUPABASE_PUBLISHABLE_KEYS:JSON.stringify({default:'test-public'}),
    ...(legacy ? {SUPABASE_SERVICE_ROLE_KEY:'test-role'} :
      {SUPABASE_SECRET_KEYS:JSON.stringify({default:'sb_secret_' + 'test-only'})})};
  let handle;
  script.runInNewContext({
    Deno:{env:{get:k=>env[k]},serve:fn=>{handle=fn}},
    Date:class extends Date {static now(){return now}},
    crypto:webcrypto,TextEncoder,Response,Blob,AbortSignal,
    console:{error:(...args)=>logs.push(args.join(' '))},
    async fetch(url,init) {
      const args = JSON.parse(init.body);
      calls.push({url,method:init.method,headers:init.headers,args});
      if (unavailable) return new Response('internal error',{status:500});
      if (url.endsWith('/yijing_allowed')) return Response.json(args.ceiling !== limit);
      if (url.endsWith('/yijing_week') && rankResult) return Response.json(rankResult);
      if (!url.endsWith('/yijing_rank_v2')) throw Error('Unexpected RPC');
      if (rankResult) return Response.json(rankResult);
      const row = args.entry && {...args.entry,rank:1};
      const result={leaders:row?[row]:[],board:args.b,mine:row,count:row?1:0,
        previousRank:null,ahead:null,changed:args.withdraw || !!args.entry};
      if (row && args.b==='journey') result.today={...result,
        board:'day:'+new Date(now+8*3600000).toISOString().slice(0,10)};
      return Response.json(result);
    }
  });
  assert.equal(typeof handle,'function');
  async function request(body,headers={},method='POST') {
    const res = await handle(new Request('https://edge.invalid/ranking',{method,
      headers:{origin,apikey:'test-public','content-type':'application/json',
        'x-forwarded-for':'192.0.2.1, 192.0.2.2',...headers},
      body:typeof body==='string' ? body : JSON.stringify(body)}));
    assert.equal(res.headers.get('cache-control'),'no-store');
    return {status:res.status,headers:res.headers,body:res.status===204 ? null : await res.json()};
  }
  return {calls,request,logs};
}

test('ranking preflight, origins, publishable keys and request limits fail closed before RPC', async () => {
  const {request,calls} = fixture();
  const preflight = await request(undefined,{apikey:''},'OPTIONS');
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('access-control-allow-origin'),origin);
  const denied = await request(journey,{origin:origin+'.invalid'});
  assert.equal(denied.status,403);
  assert.equal(denied.headers.has('access-control-allow-origin'),false);
  assert.equal((await request(undefined,{},'GET')).status,405);
  assert.equal((await request(journey,{apikey:'unexpected'})).status,401);
  assert.equal((await request(journey,{'content-type':'text/plain'})).status,415);
  assert.equal((await request('{')).status,400);
  assert.equal((await request('棋'.repeat(1366))).status,413);
  for (const bad of [null,{...journey,board:'expert'},{...daily,board:'2026-02-30'},
    {...daily,board:'2026-12-18'},{...daily,token:'fake'},{...daily,op:'delete'}])
    assert.equal((await request(bad)).status,400);
  assert.equal(calls.length,0);
});

test('both game hosts can preflight and read the same rankings, with no wildcard origins', async () => {
  const {request,calls}=fixture();
  const data={op:'list',board:'journey',token};
  for (const host of [origin,'https://gomoku.miaowu.org']) {
    for(const method of ['OPTIONS','POST']) {
      const res=await request(data,{origin:host},method);
      assert.equal(res.status,method==='OPTIONS'?204:200);
      assert.equal(res.headers.get('access-control-allow-origin'),host);
      assert.equal(res.headers.get('vary'),'Origin');
    }
  }
  for(const host of ['http://gomoku.miaowu.org','https://gomoku.miaowu.org.invalid',
    'https://miaowu.org','https://other.miaowu.org','https://gomoku.miaowu.org:8443']) {
    for(const method of ['OPTIONS','POST']) {
      const res=await request(data,{origin:host},method);
      assert.equal(res.status,403);
      assert.equal(res.headers.has('access-control-allow-origin'),false);
    }
  }
  assert.equal(calls.length,2);
  assert.deepEqual(calls[0].args,calls[1].args);
});

test('reading a leaderboard uses a hashed guest ID, without a write or a quota call', async () => {
  for (const legacy of [false,true]) {
    const {request,calls} = fixture({legacy});
    const res = await request({op:'list',board:'journey',token});
    assert.equal(res.status,200);
    assert.deepEqual(res.body,{board:'journey',leaders:[],mine:null,changed:false,count:0,previousRank:null,ahead:null});
    assert.equal(calls.length,1);
    const [call] = calls;
    assert.equal(call.url,'https://rpc.invalid/rest/v1/rpc/yijing_rank_v2');
    assert.equal(call.method,'POST');
    assert.deepEqual(call.args,{b:'journey',p:player,entry:null,withdraw:false});
    assert.equal(call.headers.Authorization,legacy?'Bearer test-role':undefined);
    assert.equal(call.headers.apikey,legacy?'test-role':'sb_secret_'+'test-only');
  }
});

test('verified submissions derive score, turns and clears from game inputs, without persisting raw guest data', async () => {
  const {request,calls} = fixture();
  const res = await request({...journey,turn:1,clears:999,streak:999,p:'someone else',withdraw:true,
    aiVersion:3,level:'casual'});
  assert.equal(res.status,200);
  assert.equal(res.body.mine.score,played.score);
  assert.equal(res.body.mine.rank,1);
  assert.equal(res.body.today.board,'day:2026-12-17');
  assert.equal(res.body.today.count,1);
  assert.equal(res.body.today.previousRank,null);
  assert.equal(res.body.today.mine.score,played.score);
  const entry = {name:journey.name,...played,seed:24,starter:'plain'};
  assert.deepEqual(calls.map(c=>c.args),[
    {k:hash('network.2026-12-17.192.0.2.1'),ceiling:30},
    {k:player,ceiling:10},
    {b:'journey',p:player,entry,withdraw:false},
  ]);
  for (const privateValue of [token, '192.0.2.1', journey.moves])
    assert.equal(JSON.stringify(calls).includes(privateValue),false);
});

test('the client posts the current rules and refuses full histories from earlier releases',async()=>{
  const {request}=fixture(),sent=[];
  const client=vm.runInNewContext(require('node:fs').readFileSync(require.resolve('./rank.js'),'utf8')+'\nRank',{
    Replay:R,AbortController,setTimeout,clearTimeout,localStorage:{getItem:()=>token},
    async fetch(url,init) {
      const payload=JSON.parse(init.body);
      sent.push(payload);
      const {body,status}=await request(payload);
      return Response.json(body,{status});
    }
  });
  for(const version of [24,25,26,27,28,29,30,31]) {
    const states=playGame(journey.seed,journey.board,version);
    assert(R.encode(states,version));
    assert.throws(()=>client.submit(states,journey.name),/^Error: history$/);
  }
  assert.equal(sent.length,0);
  const result=await client.submit(playGame(journey.seed,journey.board,G.rulesVersion),journey.name);
  assert.equal(result.mine.score,journey.score);
  assert.deepEqual(sent,[journey]);
});

test('daily boards switch at UTC+8 midnight and accept only the matching plain opening', async () => {
  assert.equal((await fixture({now:midnight-1}).request(daily)).status,400);
  const {request,calls} = fixture();
  const res = await request(daily);
  assert.equal(res.status,200);
  assert.deepEqual(calls.at(-1).args,{b:daily.board,p:player,withdraw:false,
    entry:{name:daily.name,...playedDaily,seed:20261217,starter:'plain'}});
  for (const bad of [{...daily,seed:24},{...daily,starter:'gold'},{...daily,board:'2026-12-16'}]) {
    const result = await request(bad);
    assert.equal(result.status,400);
    assert.deepEqual(result.body,{error:'day'});
  }
  assert.equal(calls.filter(c=>c.url.endsWith('/yijing_rank_v2')).length,1);
  assert(!('today' in res.body));
});

test('verification enforces submission restrictions and cannot write to any leaderboard', async () => {
  const {request,calls}=fixture();
  const check=data=>request({...data,op:'verify',withdraw:true,turn:1,clears:1,streak:1});
  for(const [game,summary] of [[journey,played],[daily,playedDaily]]) {
    const {status,body}=await check(game);
    assert.equal(status,200);
    assert.deepEqual(body,{rulesVersion:G.rulesVersion,...summary});
    assert.deepEqual(calls.slice(-2).map(c=>c.args.ceiling),[30,10]);
    const bad=await check({...game,score:game.score+1});
    assert.equal(bad.status,422);
    assert.deepEqual(bad.body,{error:'replay'});
  }
  for(const [game,reason] of [[{...daily,seed:1},'day'],[{...daily,starter:'gold'},'day'],
      [{...daily,board:'2026-12-16'},'day'],[{...journey,board:'day:2026-12-17'},'input'],
      [{...journey,board:'week:2026-12-14'},'input'],[{...journey,token:'bad'},'input'],
      [{...journey,name:''},'name']]) {
    const {status,body}=await check(game);
    assert.equal(status,400);
    assert.deepEqual(body,{error:reason});
  }
  assert.equal((await request({...journey,op:'verify'},{apikey:''})).status,401);
  assert.equal((await request({...journey,op:'verify'},{origin:origin+'.invalid'})).status,403);
  assert.ok(calls.every(c=>c.url.endsWith('/yijing_allowed')));
});

test('older daily boards remain readable and guests can withdraw only their own result', async () => {
  const {request,calls} = fixture({now:midnight+86400000});
  const read = await request({op:'list',board:daily.board,token});
  assert.equal(read.status,200);
  const res = await request({...daily,op:'withdraw',p:'someone else',entry:{score:1}});
  assert.equal(res.status,200);
  assert.deepEqual(res.body,{board:daily.board,leaders:[],mine:null,changed:true,count:0,previousRank:null,ahead:null});
  assert.deepEqual(calls.at(-1).args,{b:daily.board,p:player,entry:null,withdraw:true});
});

test('dated adventure boards allow reading and independent withdrawal only, including past leap days',async()=>{
  for(const board of ['day:2026-12-17','day:2026-12-16','day:2024-02-29']) {
    const {request,calls}=fixture();
    assert.equal((await request({...journey,board})).status,400);
    assert.equal((await request({...daily,board})).status,400);
    assert.equal(calls.length,0);
    for(const op of ['list','withdraw']) {
      const result=await request({...journey,board,op,entry:journey,p:'someone else',withdraw:true});
      assert.equal(result.status,200);
      assert.equal(result.body.board,board);
      assert(!('today' in result.body));
      assert.deepEqual(calls.at(-1).args,{b:board,p:player,entry:null,withdraw:op==='withdraw'});
    }
  }
});

test('both date namespaces reject invalid or future dates before making an RPC',async()=>{
  const {request,calls}=fixture({now:midnight-1});
  for(const prefix of ['','day:']) {
    for(const date of ['2026-12-17','2025-02-29','2026-04-31','2026-01-00','2026-1-4',
      '2026-01-04T00:00:00Z','2026-01-04\n','day:day:2026-12-16','']) {
      const result=await request({op:'list',board:prefix+date,token});
      assert.equal(result.status,400,prefix+date);
    }
  }
  assert.equal(calls.length,0);
});

test('one verified adventure submission can improve today while keeping a stronger all-time result',async()=>{
  const mine={rank:2,name:'棋手',baseName:'棋手',score:2400,turn:40,player,seed:98,starter:'gold',clears:6,streak:2};
  const ahead={rank:1,name:'棋客',score:2800,turn:39,player:'hidden'};
  const first={rank:1,...played,name:journey.name,baseName:journey.name,player,
    seed:journey.seed,starter:journey.starter};
  const rankResult={board:'journey',leaders:[ahead,mine],mine,count:34,previousRank:2,
    changed:false,ahead,token,player,
    today:{board:'day:2026-12-17',leaders:[first],mine:first,
      count:1,previousRank:null,changed:true,ahead:null,player}};
  const {request,calls}=fixture({rankResult});
  const {status,body}=await request({...journey,today:'day:2026-01-01',boardOverride:'2026-01-01'});
  assert.equal(status,200);
  assert.equal(calls.filter(c=>c.url.endsWith('/yijing_rank_v2')).length,1);
  assert.equal(calls.at(-1).args.b,'journey');
  assert.equal(calls.at(-1).args.entry.score,played.score);
  assert.deepEqual(body.ahead,{rank:1,score:2800,turn:39});
  assert.equal(body.previousRank,2);
  assert.equal(body.mine.score,2400);
  assert.equal(body.count,34);
  assert.equal(body.changed,false);
  assert.equal(body.today.board,'day:2026-12-17');
  assert.equal(body.today.changed,true);
  assert.equal(body.today.mine.score,played.score);
  assert.equal(body.today.mine.baseName,journey.name);
  assert.equal(body.today.mine.seed,journey.seed);
  assert.equal(body.today.mine.starter,journey.starter);
  assert.equal(body.today.mine.clears,played.clears);
  assert.equal(body.today.mine.streak,played.streak);
  assert.equal(body.today.previousRank,null);
  for(const value of [player,token,'hidden','2026-01-01']) {
    assert(!JSON.stringify(body).includes(value));
  }
  assert(!JSON.stringify(calls).includes('2026-01-01'));
});

test('crossing midnight during verification defers to SQL for the adventure date and rejects stale challenges',async()=>{
  const {request}=fixture({rankResult:{error:'day'}});
  const late=await request(daily);
  assert.equal(late.status,422);
  assert.deepEqual(late.body,{error:'day'});
  const allowed=fixture({now:midnight-1,rankResult:{board:'journey',leaders:[],
    today:{board:'day:2026-12-17',leaders:[]}}});
  const journeyResult=await allowed.request(journey);
  assert.equal(journeyResult.status,200);
  assert.equal(journeyResult.body.today.board,'day:2026-12-17');
});

test('partial or mismatched dual-board responses never report a successful submission',async()=>{
  const old={board:'journey',leaders:[]};
  for(const rankResult of [old,{...old,board:'other'},{...old,today:{board:daily.board,leaders:[]}},
    {...old,today:{board:'day:2026-02-30',leaders:[]}}]) {
    const {request}=fixture({rankResult});
    const res=await request(journey);
    assert.equal(res.status,503);
    assert.deepEqual(res.body,{error:'unavailable'});
  }
});

test('unsupported nicknames, unfinished runs and forged scores cannot reach the ranking RPC', async () => {
  const {request,calls} = fixture();
  for (const name of ['','字'.repeat(13),'<p>','Joey#4827'])
    assert.equal((await request({...journey,name})).status,400);
  for (const bad of [{score:0},{score:String(journey.score)},{score:journey.score+1},{seed:-1},{starter:'custom'},
    {rulesVersion:undefined},{rulesVersion:24},{rulesVersion:25},{rulesVersion:26},{rulesVersion:27},{rulesVersion:28},
    {rulesVersion:29},{rulesVersion:30},{rulesVersion:31},
    {rulesVersion:G.rulesVersion+1},{rulesVersion:String(G.rulesVersion)},
    {moves:journey.moves.slice(0,-2)},{moves:'zz'},{moves:'00'.repeat(401)}]) {
    const result = await request({...journey,...bad});
    assert.equal(result.status,422);
    assert.deepEqual(result.body,{error:'replay'});
  }
  assert.ok(calls.every(c=>c.url.endsWith('/yijing_allowed')));
});

test('network and player quotas block writes, database errors expose no implementation details', async () => {
  for (const limit of [30,10]) {
    for (const op of ['submit','verify','withdraw']) {
      const {request,calls} = fixture({limit});
      const result = await request({...journey,op});
      assert.equal(result.status,429);
      assert.deepEqual(result.body,{error:'rate'});
      assert.equal(calls.length,limit===30 ? 1 : 2);
      assert.ok(calls.every(c=>c.url.endsWith('/yijing_allowed')));
    }
  }
  const {request,logs} = fixture({unavailable:true});
  const failed = await request(journey);
  assert.equal(failed.status,503);
  assert.deepEqual(failed.body,{error:'unavailable'});
  assert.equal(logs.join('').includes(token),false);
});

test('ranking refuses a v1.1 line that diverges after the opponent upgrade', async () => {
  const {request} = fixture();
  const moves = '1x222i1j3630106u3239333c6x1f2f0x2x6u1d2j340r6x22231r1d2p3d0o6u1i2i10301o30101l3c1i0r3r330u3u6u2c';
  const res = await request({...journey,seed:7,score:2105,moves});
  assert.equal(res.status,422);
  assert.deepEqual(res.body,{error:'replay'});
});

test('a divergent v1.2 endgame cannot be ranked with the new opponent', async () => {
  const {request} = fixture();
  const moves = '1x222i1j3630106u3239333c6x1f2f0x2x6u1d2j340r6x22231r1d2p3d0o6u1i2o390x1l2c2i2f1i2u061o1u403f6u2r3c1c';
  const res = await request({...journey,seed:7,score:2565,moves});
  assert.equal(res.status,422);
  assert.deepEqual(res.body,{error:'replay'});
});

test('an old replay that diverges in the v1.4 draft cannot submit its previous score', async () => {
  const {request} = fixture();
  const moves = '1x222i1j3630106u3239333c6x1f2f0x2x6u1d2j340r6x22231r1d2p3d0o6u1i2o390x1l2c1o1r1f1i2i2u0u1o303o6u2x1f';
  const res = await request({...journey,seed:7,score:2080,moves});
  assert.equal(res.status,422);
  assert.equal(res.body.error,'replay');
});

test('v1.4 history divergent after rival changes stays local', async () => {
  const {request} = fixture();
  const moves = '1x222i1j3630106u3239332x6x1f2f0x2x6u1d2j340r6x22231r1d2p3d0o6u1i2o390x1l2c1o1s1g1j2j2v0v1p313p6u2y1g0o2d23300r2x343p4a4u2c201l1o3r6u33';
  const res = await request({...journey,seed:7,score:4435,moves});
  assert.equal(res.status,422);
  assert.equal(res.body.error,'replay');
});

test('pre-1.10 late-game boards that diverge cannot submit superseded scores',async()=>{
  const {request}=fixture();
  const moves='202o1c3c426u201x1c2i0r356x1x1c2i0t336u2p251y27371q3o6x1c3c1i0y1g2g2x6u2i0o2x2r291n0z1k09113o6u1o0d290t021n4c1k1w2b3h132a0r023n2x1t4525554t3f6u1p1x4z504t053q524c064346';
  const result=await request({...journey,seed:4,score:4500,moves});
  assert.equal(result.status,422);
  assert.equal(result.body.error,'replay');
});

test('v1.10 and v24 endgames stay local when the deal diverges, while current runs on the same seeds can rank',async()=>{
  for(const [seed,oldScore,score,turn,clears,streak,moves] of [
    [7,4075,4672,97,19,4,'1i1c222k12306u3c0q202i303i6x2f2o2k1w1b036w21406x213i316w2i303i1i30002v27473i2c2f6s2l2i6w1i1l6s1u1r2c6s3o4c2u133g1l492c33032i0u6w2c202o516s2r3i306s0c102x1r2c316s3o4c4933364i4c4f460903063a2d272v1i46103i6w2u464c4a6s4i4f2i3o3l3x'],
    [304,940,1040,32,3,1,'1i2o230y396u3q3u3t3l3i6x3i3l3u1j242q0e2k22306u1j2m2j2s21111g0a1m04171r']
  ]) {
    const {request,calls}=fixture();
    const legacy=await request({...journey,seed,score:oldScore,moves,rulesVersion:19});
    assert.equal(legacy.status,422);
    assert.equal(legacy.body.error,'replay');
    const saved=R.verify({...journey,seed,score,moves,rulesVersion:24},24);
    assert.deepEqual([saved.score,saved.turn,saved.clears,saved.bestStreak],[score,turn,clears,streak]);
    assert.throws(()=>R.verify({...journey,seed,score:oldScore,moves,rulesVersion:24},24),/Score mismatch/);
    assert.equal((await request({...journey,seed,score,moves})).status,422);
    const current=currentRun(seed);
    const res=await request(current.input);
    assert.equal(res.status,200);
    assert.equal(res.body.mine.score,current.score);
    assert.equal(res.body.mine.turn,current.turn);
    assert.equal(res.body.mine.clears,current.clears);
    assert.equal(res.body.mine.streak,current.streak);
    assert.equal((await request({...current.input,score:current.score+1})).status,422);
    assert.equal(calls.filter(c=>c.url.endsWith('/yijing_rank_v2')).length,1);
  }
});

test('week summaries are read only, use Monday and reject future or impossible dates',async()=>{
  const board='week:2026-12-14';
  const {request,calls}=fixture();
  for(const bad of ['week:2026-12-21','week:2026-12-15','week:2026-02-30','week:2001-01-01x','week:']) {
    assert.equal((await request({op:'list',token,board:bad})).status,400);
  }
  for(const op of ['submit','withdraw']) assert.equal((await request({...journey,op,board})).status,400);
  assert.equal(calls.length,0);
});
test('weekly RPC only exposes participation dates to the matching browser',async()=>{
  const board='week:2026-12-14';
  const row={rank:1,name:'春山',score:5600,turn:68,best:3900,used:2,days:2};
  const dates=['2026-12-14','2026-12-16'];
  const mine={...row,player,dates,played:dates};
  const {request,calls}=fixture({rankResult:{board,leaders:[mine],count:1,mine,ahead:null}});
  const {status,body}=await request({op:'list',board,token});
  assert.equal(status,200);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'https://rpc.invalid/rest/v1/rpc/yijing_week');
  assert.deepEqual(calls[0].args,{b:board,p:player});
  assert.deepEqual(body.leaders,[row]);
  assert.deepEqual(body.mine,{...row,dates,played:dates});
  assert(!JSON.stringify(body).includes(player));
});

test('first festival day replays the shared opening and cannot transfer its gains to the main board',async()=>{
  const now=Date.parse('2026-12-18T16:00:00Z');
  const {request,calls}=fixture({now});
  const {input:game,score,turn}=currentRun(20261219,'2026-12-19');
  const res=await request(game);
  assert.equal(res.status,200);
  assert.equal(res.body.mine.turn,turn);
  assert.equal(res.body.mine.score,score);
  const forged=await request({...game,board:'journey',daily:game.board});
  assert.equal(forged.status,422);
  assert.equal(calls.filter(c=>c.url.endsWith('/yijing_rank_v2')).length,1);
});

test('v31 deep endless and relay completions retain local scores but cannot rank after v32',async()=>{
  for(const run of [{"board":"journey","seed":937110,"starter":"anchor","score":8672,"rulesVersion":31,"moves":"2u291o6s130j6w2x1k0u10201x2t1l3e266x1f0x0r6s13106v2c161r3j6z2u3f1i3j46i53l2x490x3x2gi53x0x2f132u2a2f3x336s4f53562q2r0k2i2g443a4y413x3u6w3x1b20193u506s40446s2r2119031d13161f135e33430f3u"},
    {"board":"journey","seed":921024,"starter":"gold","score":11795,"rulesVersion":31,"moves":"2p1j243b352n1x2k2d2f6w201r1u6x2i3j0b1t0k252q2e162x6w2m2c2g6z0c2f2i2l6w2c0x2f26232x2d124q0w0r0o6w0f061650544x43595616362h3x6s1o0x4x394r4u4q4lhf3x131d1f4r3c0u2o4o415c2u5i5l5s5p5u3l2n2c2c2c6u4l4d5u532c2ck22c5r0i0c411r2c2c2c492s4h2z52305m3i2c2c2c2p2t2c2c2c5v3c50462c2c2c1c2u3l230l2c2c2c271c2u"}]){
    const {request,calls}=fixture();
    const input={...run,op:'submit',token,name:'回锋'};
    assert.equal(R.verify(run,31).score,run.score);
    assert.throws(()=>R.verify(run),/Incompatible rules/);
    for(const op of ['submit','verify']) {
      assert.equal((await request({...input,op})).status,422);
      assert.equal((await request({...input,op,score:run.score+1})).status,422);
    }
    assert(calls.every(c=>c.url.endsWith('/yijing_allowed')));
  }
});

// Fixed full games from the balance simulator. Recompute supplies, omens,
// mastery and streaks from actions alone in both the UI and the Deno bundle.
test('v32 replays all three late builds identically for verification and submission',async()=>{
  for(const run of [
    {seed:862173,starter:'plain',score:18000,turn:117,clears:22,streak:3,hits:4,
      moves:'301i3a24342z1m04072p0x6v0d0a00701r3c2c37396v33312h1w0o196z3n2x2c2b4z44hn3p312e1o103c393633hn44473e5u2n5l5q5e4qro2drf2o3f4y3a1m3d3h35s73d4749tc6v4o332c0vp33l4c534a6s46t3304i2i59290v381v4jsu2u2l4d5v5o5s6v4643495z5w535p4v6i17142o1xk20z1q2g0s315i6c3u466o5o4u'},
    {seed:862012,starter:'plain',score:26952,turn:120,clears:44,streak:12,hits:5,
      moves:'222i2o2l6s2f2c6u412o2l2i2w2r6x1x231u1r6u3v3s3p3n3i6z2j3q1y342d311j3ri51m4m2y1s3j3a3x2l2f2ni5090x303r1j2x301i3r2o1647471o3d6v1o3e3c1o3c3i3f2s1g2v5i4u1o3e1q1o6w096s3i3l1o1ok11q2l2o2u1q1o1q2r496s4f4d1o1o1q0c0f3q222w161o1o1q2l2o3f6s4x5o1o1o1q3f2o6s5o4x1o1o1q3f2o4x534u561o'},
    {seed:862004,starter:'gold',score:19555,turn:182,clears:37,streak:3,hits:4,
      moves:'070d0a05006u1o2u29403g6x201f1c2p0q1k2k3k1z0t336u2m0w366x202i2l1g096w0x24210j2m6s2u2r2f262j6u36302u293f2x1u2i16291i0016131a371o1r1l1u1i6w302j1l1v6s160i4f33394c2l392y31332f081o091f1c1j1o29301i1l182i0i1uhf4i2i3s1u6s160i59392u1j1p1u1rk22353263l4c3s2h2b2k304i1o100c001r2f332i0u2e29162x2c1m2a032i2f2c2l290r2i2g2d1s0l0u1l03231o1o1j1s1u30106s1o2c1l6s2x3l1u3f2l1l1t1x1o6s1310102c1l0u2z1r3i1o4x2f293m142u'},
  ]) {
    const {seed,starter,moves,score,turn,clears,streak,hits}=run;
    const input={board:'journey',seed,starter,moves,score,rulesVersion:32,token,name:'棋手'};
    const s=R.verify(input);
    assert.deepEqual([s.turn,s.clears,s.bestStreak,s.school.hits],[turn,clears,streak,hits]);
    const {request,calls}=fixture();
    const proof=await request({...input,op:'verify',event:{advance:999},omen:null,turn:1});
    assert.equal(proof.status,200);
    assert.deepEqual(proof.body,{rulesVersion:32,score,turn,clears,streak});
    for(const op of ['submit','verify']) for(const bad of [
      {score:score+1},{rulesVersion:31},{moves:moves.slice(0,-2)}
    ]) assert.equal((await request({...input,op,...bad})).status,422);
    assert(calls.every(c=>c.url.endsWith('/yijing_allowed')));
    const res=await request({...input,op:'submit'});
    assert.equal(res.status,200);
    assert.deepEqual(res.body.mine,{name:input.name,rank:1,score,turn,clears,streak,seed,starter});
    assert.deepEqual(res.body.today.mine,res.body.mine);
    assert.equal(calls.filter(c=>c.url.endsWith('/yijing_rank_v2')).length,1);
  }
});
