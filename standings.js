/* Leaderboard snapshots are advisory. Only the server can confirm a rank. */
const Standings = (() => {
  'use strict';
  const ordinary = day => 'day:'+day;
  const shift = (day,offset) => new Date(Date.parse(day)+offset*86400000).toISOString().slice(0,10);
  const monday = day => shift(day,-((new Date(day).getUTCDay()+6)%7));
  const week = day => 'week:'+monday(day);
  function calendar(start,today,mine) {
    const played=new Set(Array.isArray(mine?.played)?mine.played:[]);
    const used=new Set(Array.isArray(mine?.dates)?mine.dates:[]);
    return Array.from({length:7},(_,i)=>{
      const date=shift(start,i), future=date>today;
      return {date,future,played:!future && played.has(date),used:!future && used.has(date)};
    });
  }
  const positive = n => Number.isSafeInteger(n) && n>0;
  const valid = r => r && positive(r.rank) && positive(r.score) && positive(r.turn);
  const better = (a,b) => a.score>b.score || (a.score===b.score && a.turn<b.turn);
  const gap = (s,r) => Math.max(0,r.score-s.score);
  function estimate(s,table) {
    if (!positive(s.score) || !positive(s.turn) || !table?.count || !table.leaders?.length) return null;
    const mine=valid(table.mine) ? table.mine:null;
    const others=table.leaders.filter(r=>valid(r) && r.rank!==mine?.rank);
    const above=others.filter(r=>!better(s,r));
    // A tie on both score and turns goes to the earlier submission. The
    // previous entry is replaced, never counted as another opponent.
    const retained=mine && !better(s,mine);
    const hidden=table.count>table.leaders.length && above.length===others.length &&
      (!mine || mine.rank>table.leaders.length+1);
    const rank=retained ? mine.rank : hidden ? null : above.length+1;
    const ahead=retained ? table.ahead : above.at(-1);
    return {rank,retained:!!retained,
      passed:rank && !retained ? Math.max(0,(mine?.rank || table.count+1)-rank):0,
      next:rank && valid(ahead) ? gap(s,ahead):null,
      top3:(!rank || rank>3) && others[2] ? gap(s,others[2]):null,
      cutoff:!rank && others.length ? gap(s,others.at(-1)):null};
  }
  function gain(result) {
    if (!result?.changed || !valid(result.mine)) return 0;
    return Math.max(0,(result.previousRank || result.count)-result.mine.rank);
  }
  function cache(fetchBoard,clock=Date.now) {
    const map = new Map();
    function remember(table) {
      map.set(table.board,{table,at:clock()});
    }
    async function read(board,force=false) {
      const prev=map.get(board);
      if (prev?.pending) return prev.pending;
      if (!force && prev?.table && clock()-prev.at<60000) return prev.table;
      const job = {table:prev?.table};
      map.set(board,job);
      job.pending = Promise.resolve().then(()=>fetchBoard(board)).then(table=>{
        // A slower list must not undo a submit or withdrawal.
        if (map.get(board)!==job) return map.get(board)?.table;
        if (table?.board!==board || !Number.isSafeInteger(table.count) ||
            table.count<0 || !Array.isArray(table.leaders)) throw Error('network');
        remember(table);
        return table;
      }).finally(()=>{if(map.get(board)===job) map.delete(board)});
      return job.pending;
    }
    return {read,remember,get:board=>map.get(board)?.table};
  }
  return Object.freeze({ordinary,shift,monday,week,calendar,estimate,valid,gain,cache});
})();
if (typeof module!=='undefined' && module.exports) module.exports=Standings;
