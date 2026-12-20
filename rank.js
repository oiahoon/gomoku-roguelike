/* Snapshots load in the background. Local games never require a network connection. */
const Rank = (() => {
  const url = 'https://xpbxkocguklfjyfsxjbr.supabase.co/functions/v1/ranking';
  const apikey = 'sb_publishable_vme93fBLt0237bL0JjpgeA_fPFPKbDL';
  const key = 'yijing.v1.player';
  const validName = name => typeof name==='string' && /^[\p{L}\p{N}_-]{1,12}$/u.test(name);
  // Only public results may contain a server-assigned tag. Keep it out of
  // the editable nickname, even for a returning player with a full-length name.
  function splitName(full) {
    const match = typeof full==='string' && /^([\p{L}\p{N}_-]{1,12})(#[0-9]{4,10})?$/u.exec(full);
    return match ? {base:match[1],tag:match[2]||''} : null;
  }
  const validToken = token => /^[0-9a-f]{64}$/.test(token);
  const fail = code => {throw new Error(code)};
  let guest;
  function token(write) {
    let saved;
    try {saved=localStorage.getItem(key)} catch {}
    if (validToken(saved)) return saved;
    if (!guest) {
      const bytes=crypto.getRandomValues(new Uint8Array(32));
      guest=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
    }
    if (write) {
      try {localStorage.setItem(key,guest); if (localStorage.getItem(key)===guest) return guest} catch {}
      fail('storage');
    }
    return guest;
  }
  async function request(op,board,extra={}) {
    const controller = new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);
    try {
      const response = await fetch(url,{method:'POST',headers:{apikey,'Content-Type':'application/json'},
        credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal,
        body:JSON.stringify({...extra,op,board,token:token(op!=='list')})});
      const payload = await response.json();
      if (!response.ok) fail(payload?.error||'network');
      if (payload?.board!==board || !Array.isArray(payload.leaders)) fail('network');
      return payload;
    } finally {clearTimeout(timer)}
  }
  function submit(states, name) {
    const s = states.at(-1);
    if (!validName(name)) fail('name');
    if (!s?.adventure || !s.over || !s.score) fail('finish');
    if (s.turn>Replay.maxTurns) fail('length');
    let moves;
    try {moves=Replay.encode(states)} catch {fail('history')}
    return request('submit',s.daily || 'journey',{rulesVersion:s.rulesVersion,seed:s.seed,starter:s.starter,moves,name,score:s.score});
  }
  function message(error) {
    const notes={
      storage:'浏览器无法保存选手身份。请允许本地存储后再试。',
      name:'请填写 1 至 12 个汉字、字母、数字、下划线或短横线。',
      finish:'冒险或每日同盘结束并获得分数后可以登榜。',
      history:'此存档无法按新版规则复盘，原有本机记录保留。新局可参榜。',
      day:'每日同盘已按北京时间换日。旧局得分会保留在本机。',
      rate:'操作过于频繁，请稍等一分钟再试。',
      replay:'服务器复盘未通过。请刷新到最新版本再试。',
      length:'超过 320 手，仅记录本机成绩。'
    };
    return Object.hasOwn(notes,error?.message) ? notes[error.message] : '暂时无法连接排行榜。对局已留在本机，请稍后重试。';
  }
  return Object.freeze({list:b=>request('list',b),withdraw:b=>request('withdraw',b),validName,splitName,submit,message});
})();
if(typeof module!=='undefined' && module.exports) module.exports=Rank;
