// Directed study replaces a skill pick. Only the active school pays, but
// its hit limit and earned points belong to the whole run, across switches.
const Schools = (() => {
  'use strict';
  const P = typeof Paths !== 'undefined' ? Paths : require('./paths.js');
  const milestones = Object.freeze([1, 3, 5, 8, 12, 18]);
  const list = Object.freeze([
    {id:'gold', name:'金乌', skills:['forge','storm','greed'], bonus:100,
      condition:'翻倍棋参与连五，且达成连击或穿过金脉'},
    {id:'wood', name:'青木', skills:['root','echo','heal'], bonus:90,
      condition:'永恒棋或留场棋参与连五'},
    {id:'tide', name:'逐浪', skills:['moon','patience','wind'], bonus:180,
      condition:'借位连五'},
    {id:'guard', name:'镇岳', skills:['seal','cross','patience'], bonus:140,
      condition:'封锁棋参与连五，或成功阻断后紧接着连五'},
    {id:'star', name:'星罗', skills:['edgewise','slant','echo'], bonus:120,
      condition:'斜向连五触及边线，或一手多线'}
  ].map(d=>Object.freeze({...d,skills:Object.freeze(d.skills)})));
  const journey = s => !!s.adventure && s.rulesVersion>=23 && !s.intro;
  const enabled = s => journey(s) && !s.demo;

  function info(s,id=s.school?.id) {
    const d=list.find(t=>t.id===id);
    if(!d) return null;
    const missing=d.skills.filter(skill=>!s.skills.includes(skill));
    return {...d,level:d.skills.length-missing.length,next:missing[0]??null};
  }

  function can(s,id) {
    return !!(enabled(s) && s.reward && !s.over && milestones.includes(s.clears) &&
      s.skills.length<milestones.length && (s.school?.uses??0)<2 && id && info(s,id)?.next);
  }

  function upgrade(s,id,risk) {
    if(!can(s,id)) return null;
    const skill=info(s,id).next;
    const next=risk ? P.upgrade(s,'risk',skill) : {...s,skills:s.skills.concat(skill),reward:false};
    if(!next) return null;
    const {uses=0,hits=0,bonus=0}=s.school??{};
    next.school={id,uses:uses+1,hits,bonus,at:s.turn,risk};
    return next;
  }

  // Root and Seal are always learned by the time their school is active.
  // Use the previous placement's actual reply, never a projected stoppage.
  const matches = {
    gold:(s,b) => b.gold && (b.streakBonus>0 || b.tiles.gold>0),
    wood:(s,b) => b.effects.includes('root'),
    tide:(s,b) => b.borrow,
    guard:(s,b) => b.effects.includes('seal') || s.reply==='interrupted',
    star:(s,b) => b.lines.length>=2 || b.lines.some(line=>
      Math.abs(Math.abs(line[1]-line[0])-s.w)===1 &&
      line.some(i=>i<s.w || i>=s.w*(s.h-1) || i%s.w===0 || i%s.w===s.w-1))
  };

  function preview(s,b) {
    if(!journey(s) || (s.demo && s.drill!=='school') || !s.school || s.school.hits>=3 || !b.points) return null;
    const d=info(s);
    if(!d || d.level<2 || !matches[d.id](s,b)) return null;
    return {id:d.id,level:d.level,value:d.bonus*(d.level===3?2:1)};
  }

  function valid(s) {
    if(s.school==null) return true;
    if(!enabled(s) || !Array.isArray(s.skills)) return false;
    const d=info(s);
    const {uses,hits,bonus,at,risk}=s.school;
    return !!d && s.skills.includes(d.skills[0]) && [1,2].includes(uses) && uses<=s.skills.length &&
      [0,1,2,3].includes(hits) && Number.isSafeInteger(bonus) && bonus>=90*hits &&
      bonus<=360*hits && bonus%10===0 && Number.isSafeInteger(at) && at>=0 && at<=s.turn &&
      typeof risk==='boolean' && (!risk || !!s.path?.risk);
  }
  return Object.freeze({list,milestones,enabled,info,can,upgrade,preview,valid});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Schools;
