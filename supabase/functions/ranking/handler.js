// Bundled after engine.js and replay.js. See scripts/edge.cjs.
// Publishable apikey authenticates this application's requests, not people.
// A random browser secret proves possession of a guest record. Never return it.
const rankingHandler = (() => {
  const env = key => Deno.env.get(key);
  const gateway = env('SUPABASE_URL')+'/rest/v1/rpc/';
  const secret = JSON.parse(env('SUPABASE_SECRET_KEYS') || '{}').default || env('SUPABASE_SERVICE_ROLE_KEY');
  const publishable = Object.values(JSON.parse(env('SUPABASE_PUBLISHABLE_KEYS') || '{}'));
  const sha = async value => {
    const buffer = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));
    return Array.from(new Uint8Array(buffer),i=>i.toString(16).padStart(2,'0')).join('');
  };
  async function rpc(name, body) {
    const headers = {apikey:secret,'Content-Type':'application/json'};
    if (!secret.startsWith('sb_secret_')) headers.Authorization = 'Bearer '+secret;
    const res = await fetch(gateway+name,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(6500)});
    if (!res.ok) throw Error('Database '+res.status);
    return res.json();
  }
  function okOrigin(origin) {
    return origin==='https://oiahoon.github.io' || origin==='https://gomoku.miaowu.org' ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
  }
  // "day:" identifies an ordinary adventure's submission date. Bare dates
  // identify fixed-seed challenges. The client never selects a submission date.
  function validDate(date) {
    return /^20\d\d-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().slice(0,10)===date;
  }
  // Keep internal player IDs and any future private RPC fields off the wire,
  // including in the second result of an atomic dual-board submission.
  const row=({name,score,rank,turn,clears,streak,seed,starter})=>
    ({name,score,rank,turn,clears,streak,seed,starter});
  function publicBoard({board,leaders,mine,changed,count,previousRank,ahead}) {
    return {board,leaders:leaders.map(row),mine:mine?{...row(mine),baseName:mine.baseName}:null,
      changed,count,previousRank:previousRank??null,
      ahead:ahead?{score:ahead.score,turn:ahead.turn,rank:ahead.rank}:null};
  }
  const weekRow=({name,score,rank,turn,days,used,best})=>({name,score,rank,turn,days,used,best});
  function weeklyBoard({board,leaders,mine,count,ahead}) {
    return {board,leaders:leaders.map(weekRow),count,
      mine:mine?{...weekRow(mine),dates:mine.dates,played:mine.played}:null,
      ahead:ahead?{score:ahead.score,turn:ahead.turn,rank:ahead.rank}:null};
  }
  return async function handle(req) {
    const origin = req.headers.get('origin') || '';
    const headers = {'Content-Type':'application/json; charset=UTF-8','Cache-Control':'no-store','Vary':'Origin',
      'Access-Control-Allow-Headers':'content-type, apikey','Access-Control-Allow-Methods':'POST, OPTIONS',
      'Access-Control-Max-Age':'86400'};
    if (okOrigin(origin)) headers['Access-Control-Allow-Origin'] = origin;
    const send = (code,obj) => new Response(JSON.stringify(obj),{status:code, headers});
    const fail = (status,error) => send(status,{error});
    if (origin && !okOrigin(origin)) return fail(403,'origin');
    if (req.method === 'OPTIONS') return new Response(null,{status:204,headers});
    if (req.method !== 'POST') return fail(405,'method');
    const key = req.headers.get('apikey');
    if (!key || !publishable.includes(key)) return fail(401,'key');
    if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) return fail(415,'format');
    let d;
    try {
      const chunks = [];
      let total=0;
      for await (const block of req.body) {
        total+=block.length;
        if (total>4096) return fail(413,'size');
        chunks.push(block);
      }
      d = JSON.parse(await new Blob(chunks).text());
    } catch {return fail(400,'format')}
    const today = new Date(Date.now()+8*3600000).toISOString().slice(0,10);
    if (!['list','submit','verify','withdraw'].includes(d?.op) || typeof d.board!=='string' ||
      typeof d.token!=='string' || !/^[a-f0-9]{64}$/.test(d.token)) return fail(400,'input');
    const replay = d.op==='submit' || d.op==='verify';
    const datedAdventure=d.board.startsWith('day:');
    const weekly=d.board.startsWith('week:');
    const date=datedAdventure?d.board.slice(4):weekly?d.board.slice(5):d.board;
    if (weekly && (d.op!=='list' || new Date(date).getUTCDay()!==1)) return fail(400,'input');
    if (d.board!=='journey' && (!validDate(date) || date>today || (datedAdventure && replay)))
      return fail(400,'input');
    let entry = null;
    const player = await sha('yijing.player.'+d.token);
    try {
      if (weekly) {
        const result=await rpc('yijing_week',{b:d.board,p:player});
        if (result?.error==='day') return fail(400,'day');
        if (result?.board!==d.board) return fail(503,'unavailable');
        return send(200,weeklyBoard(result));
      }
      if (d.op!=='list') {
        const ip = (req.headers.get('x-forwarded-for')||'local').split(',')[0].trim();
        const k = await sha('network.'+today+'.'+ip);
        if (!(await rpc('yijing_allowed',{k,ceiling:30})) || !(await rpc('yijing_allowed',{k:player,ceiling:10})))
          return fail(429,'rate');
      }
      if (replay) {
        if (typeof d.name!=='string' || !/^[\p{L}\p{N}_-]{1,12}$/u.test(d.name)) return fail(400,'name');
        if (d.board!=='journey' && (d.board!==today || d.seed!==Number(today.replaceAll('-','')) || d.starter!=='plain'))
          return fail(400,'day');
        if (d.rulesVersion!==Game.rulesVersion || !Number.isSafeInteger(d.score) || d.score < 1)
          return fail(422,'replay');
        let s;
        try {s=Replay.verify(d)} catch {return fail(422,'replay')}
        // Release checks use the full submission path and quotas, but never
        // call the ranking RPC or expose the player's identity or history.
        if (d.op==='verify') return send(200,{rulesVersion:s.rulesVersion,
          score:s.score,turn:s.turn,clears:s.clears,streak:s.bestStreak});
        entry = {name:d.name,score:s.score,turn:s.turn,clears:s.clears,streak:s.bestStreak,seed:s.seed,starter:s.starter};
      }
      const result = await rpc('yijing_rank_v2',{b:d.board,p:player,entry,withdraw:d.op==='withdraw'});
      if (result?.error==='day') return fail(422,'day'); // Midnight between replay and SQL.
      if (result?.board!==d.board) return fail(503,'unavailable');
      const response=publicBoard(result);
      if (entry && d.board==='journey') {
        // SQL assigns the actual Beijing day at write time, even across midnight.
        const b=result.today?.board;
        if (typeof b!=='string' || !b.startsWith('day:') || !validDate(b.slice(4))) return fail(503,'unavailable');
        response.today=publicBoard(result.today);
      }
      return send(200,response);
    } catch (err) {
      console.error('Ranking service unavailable',err.name);
      return fail(503,'unavailable');
    }
  };
})();
Deno.serve(rankingHandler);
