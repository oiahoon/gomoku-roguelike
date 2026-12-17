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
    const validDay = typeof d?.board==='string' && /^20\d\d-\d\d-\d\d$/.test(d.board) &&
      d.board<=today && Number.isFinite(Date.parse(d.board)) && new Date(d.board).toISOString().startsWith(d.board);
    if (!['list','submit','withdraw'].includes(d?.op) || (d.board!=='journey' && !validDay) ||
      typeof d.token!=='string' || !/^[a-f0-9]{64}$/.test(d.token)) return fail(400,'input');
    let entry = null;
    const player = await sha('yijing.player.'+d.token);
    try {
      if (d.op!=='list') {
        const ip = (req.headers.get('x-forwarded-for')||'local').split(',')[0].trim();
        const k = await sha('network.'+today+'.'+ip);
        if (!(await rpc('yijing_allowed',{k,ceiling:30})) || !(await rpc('yijing_allowed',{k:player,ceiling:10})))
          return fail(429,'rate');
      }
      if (d.op==='submit') {
        if (typeof d.name!=='string' || !/^[\p{L}\p{N}_-]{1,12}$/u.test(d.name)) return fail(400,'name');
        if (validDay && (d.board!==today || d.seed!==Number(today.replaceAll('-','')) || d.starter!=='plain'))
          return fail(400,'day');
        if (!Number.isSafeInteger(d.score) || d.score < 1) return fail(422,'replay');
        let s;
        try {s=Replay.verify(d)} catch {return fail(422,'replay')}
        entry = {name:d.name,score:s.score,turn:s.turn,clears:s.clears,streak:s.bestStreak,seed:s.seed,starter:s.starter};
      }
      const result = await rpc('yijing_rank',{b:d.board,p:player,entry,withdraw:d.op==='withdraw'});
      return send(200,result);
    } catch (err) {
      console.error('Ranking service unavailable',err.name);
      return fail(503,'unavailable');
    }
  };
})();
Deno.serve(rankingHandler);
