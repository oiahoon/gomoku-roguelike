/* A successful submission belongs to a particular finish, not to a score,
   a day, or a volatile leaderboard snapshot. Do not store a guest key here. */
const Submission=(()=>{
  'use strict';
  const date=b=>typeof b==='string' && /^20\d\d-\d\d-\d\d$/.test(b);
  const accepted=(s,b)=>s.daily ? b===s.daily && date(b) :
    typeof b==='string' && b.startsWith('day:') && date(b.slice(4));
  function create(load,save) {
    const pending=new WeakMap();
    const key='publishedFinishes';
    const saved=()=>{
      const list=load(key,[]);
      return Array.isArray(list)?list.filter(v=>v && typeof v.id==='string'):[];
    };
    function get(run) {
      const entry=pending.get(run);
      if(entry?.pending || entry?.error) return entry;
      const found=run.finishId && saved().find(v=>v.id===run.finishId && accepted(run,v.board));
      if(found) return {...entry,board:found.board,removed:found.removed===true};
      return entry;
    }
    function remember(run,board,removed=false) {
      if(!run.over || !accepted(run,board)) return false;
      const info={board,removed};
      pending.set(run,info);
      if(run.finishId) {
        const rows=saved().filter(v=>v.id!==run.finishId);
        save(key,[{id:run.finishId,...info},...rows.slice(0,7)]);
      }
      return true;
    }
    function withdraw(run,board) {
      const info=get(run);
      if(info?.board===board || (board==='journey' && !run.daily && info?.board))
        remember(run,info.board,true);
    }
    const canPost=run=>{const info=get(run);return !info?.pending && (!info?.board || info.removed)};
    const primary=run=>canPost(run) && !get(run)?.removed;
    return {get,remember,withdraw,canPost,primary,
      begin:run=>pending.set(run,{pending:true}),
      fail:(run,error)=>pending.set(run,{error})};
  }
  return Object.freeze({create});
})();
if(typeof module!=='undefined' && module.exports) module.exports=Submission;
