// Personal bests use the surviving branch of a completed run. Maxima, never
// counters, make another finish after undo, reload, or retry idempotent.
const Journey = (() => {
  'use strict';
  const C = typeof Campaign !== 'undefined' ? Campaign : require('./campaign.js');
  const labels = {adventure:'山海行', daily:'每日', casual:'休闲', standard:'标准', expert:'高手'};
  const fmt = n => n.toLocaleString('en-US');
  const number = n => Number.isSafeInteger(n) && n >= 0 && n < 1e8 ? n : 0;
  const mode = s => s?.adventure ? s.daily ? 'daily' : 'adventure' : s?.level;
  const campaign = id => id==='adventure' || id==='daily';
  const lastMetric = id => campaign(id) ? ['streak','最长连击'] : ['turn','最多手数'];

  // Only a validated, canonical opening can become a rematch. No board,
  // actions, goals, nicknames, or player identifiers enter the record.
  function opening(id, query) {
    if (typeof query!=='string' || query.length>96) return null;
    const s = C.fromQuery(new URLSearchParams(query));
    return s && mode(s)===id && C.query(s)===query ? s : null;
  }
  function read(id, data) {
    if (!data || !number(data.turn) || !opening(id,data.query)) return null;
    const score=number(data.score), turn=number(data.turn), clears=Math.min(turn,number(data.clears));
    return {query:data.query, score, turn, clears, peak:Math.min(score,number(data.peak)),
      streak:campaign(id) ? Math.min(clears,number(data.streak)) : 0};
  }
  function merge(a, b) {
    if (!a || !b) return a || b || null;
    const next={...a};
    if (b.score>a.score) next.query=b.query;
    for (const k of ['score','turn','clears','peak','streak']) next[k]=Math.max(a[k],b[k]);
    return next;
  }
  function landmark(id, before, after) {
    if (!before) return labels[id]+' · 首次入册';
    for (const [key,title] of [['score','终局得分'],['peak','单手得分'],['clears','连五次数'],lastMetric(id)]) {
      if (after[key]>before[key]) return title+'新高 · '+fmt(before[key])+' → '+fmt(after[key]);
    }
    return '';
  }
  function create(load, save) {
    const cache = new Map();
    let temporary=false;
    const key = id => 'career.'+id;
    function best(id) {
      if (!Object.hasOwn(labels,id)) return null;
      let stored=null;
      try {stored=read(id,load(key(id),null))} catch {temporary=true}
      const merged=merge(stored,cache.get(id));
      cache.set(id,merged);
      return merged;
    }
    function finish(s) {
      if (!s || !['empty','stuck'].includes(s.over) || s.demo || s.intro || s.drill || s.lockTrial) return '';
      const id=mode(s);
      if (!Object.hasOwn(labels,id)) return '';
      const run=read(id,{query:C.query(s),score:s.score,peak:s.peak,clears:s.clears,
        streak:s.bestStreak,turn:s.turn});
      if (!run) return '';
      const prev=best(id), next=merge(prev,run);
      if (prev && Object.keys(next).every(k=>next[k]===prev[k])) return '';
      cache.set(id,next);
      try {if(save(key(id),next)===false) temporary=true} catch {temporary=true}
      return landmark(id,prev,next);
    }
    function panel(id, high) {
      const r=best(id);
      const game=r && opening(id,r.query);
      const chip = (k, title) => '<span>'+title+'<b>'+(r?fmt(r[k]):'—')+'</b></span>';
      const tabs=Object.entries(labels).map(([k,title])=>
        '<button data-act="'+k+'" aria-pressed="'+(id===k)+'">'+title+'</button>').join('');
      const detail = !game ? '完成一局，留下你的第一笔纪录。' : game.daily ? game.daily :
        (game.adventure?C.starters[game.starter].name+'棋袋 · ':'')+'种子 '+game.seed;
      const note = id==='daily'?'每日纪录跨日期比较，过往开局仅供本机挑战。':
        id==='casual'?'旧版休闲最高分可能包含教学成绩。':'';
      const local=temporary?'存储不可用，新增纪录仅在本页保留。':'生涯纪录仅保存在此浏览器。';
      const html='<div class="career-modes" role="group" aria-label="对局类型">'+tabs+'</div>'+
        '<section class="career-peak"><h3>'+labels[id]+' · 终局最高分</h3>'+
        '<b>'+(r?fmt(r.score):'—')+'</b><p>'+detail+'</p></section>'+
        '<div class="career-metrics">'+chip('peak','单手最高')+chip('clears','最多连五')+chip(...lastMetric(id))+'</div>'+
        '<p class="career-history">'+(id==='daily'?'今日最高':'历史最高')+' <strong>'+fmt(number(high))+'</strong> 分 · 含未结束的对局</p>'+
        '<p class="note">自 v1.9 起汇总正式终局，各项独立取最高值。'+note+local+'</p>';
      return {html,challenge:r?.score && game ? {...game,goal:r.score} : null};
    }
    return Object.freeze({best,finish,panel});
  }
  return Object.freeze({mode,create,labels:Object.freeze(labels)});
})();
if (typeof module!=='undefined' && module.exports) module.exports=Journey;
