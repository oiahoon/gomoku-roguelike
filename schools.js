// Any two matching skills form a school. The active school can change but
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

  // A decision is needed only when a second school forms or reaches
  // mastery. An unrelated draw never asks the player again.
  function choices(s,skill,studyId) {
    if(!enabled(s) || s.skills.includes(skill)) return [];
    const study=studyId===undefined ? null : info(s,studyId);
    if(studyId!==undefined && (!study || study.next!==skill)) return [];
    // No playable decision remains once the shared bonus is exhausted.
    if(s.school?.hits===3) return study ? [s.school.id] : [];
    const active=info(s);
    const current=active?.level>=2 ? active.id : null;
    const formed=list.filter(d=>{
      if(d.id===current) return false;
      const {level}=info(s,d.id);
      // Older saves could already hold all three skills without a school.
      // Offer recognition at the next skill pick, never retroactive points.
      return (!s.school && level>=2) || (level>=1 && d.skills.includes(skill));
    }).map(d=>d.id);
    if(current && formed.length) formed.unshift(current);
    if(study) {
      // Studying the first skill of another school cannot displace an
      // already formed one. Prioritize the requested school if ready.
      if(!formed.length) return [current || study.id];
      if(study.level) return [study.id,...formed.filter(id=>id!==study.id)];
    }
    return formed;
  }

  // The caller has already checked that a normal pick was offered. The
  // fourth argument false is reserved for the pre-1.28 replay actions.
  function learn(s,skill,risk,major,studyId) {
    const study=studyId!==undefined;
    const options=major===false ? [] : choices(s,skill,studyId);
    if(major!==undefined && major!==false && !options.includes(major)) return null;
    const next=risk ? P.upgrade(s,'risk',skill) : {...s,skills:s.skills.concat(skill),reward:false};
    if(!next || (!study && !options.length)) return next;
    const {uses=0,hits=0,bonus=0}=s.school??{};
    const id=major===false ? studyId : major ?? options[0];
    next.school={id,uses:uses+Number(study),hits,bonus,at:s.turn,risk};
    if(major!==false) {
      next.school.mode=study?'study':'auto';
      if(study) next.school.studyId=studyId;
    }
    return next;
  }

  function upgrade(s,id,risk,major) {
    if(!can(s,id)) return null;
    return learn(s,info(s,id).next,risk,major,id);
  }

  // A natural pair can form without Root or Seal. Check the stones on
  // the winning lines, including the new one which isn't on the board yet.
  const includes=(s,b,type)=>b.lines.some(line=>line.some(i=>(i===b.i?b.type:s.board[i])===type));
  const matches = {
    gold:(s,b) => b.gold && (b.streakBonus>0 || b.tiles.gold>0),
    wood:(s,b) => includes(s,b,'anchor') || includes(s,b,'temp'),
    tide:(s,b) => b.borrow,
    guard:(s,b) => includes(s,b,'lock') || s.reply==='interrupted',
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
    const {uses,hits,bonus,at,risk,mode,studyId}=s.school;
    if(!d || ![0,1,2].includes(uses) || uses>s.skills.length) return false;
    if(mode==='auto') {
      if(d.level<2 || studyId!==undefined) return false;
    } else if(mode==='study') {
      const study=info(s,studyId);
      if(!uses || !studyId || !study || !s.skills.includes(study.skills[0]) ||
         (studyId!==d.id && d.level<2)) return false;
    } else if(mode!==undefined || studyId!==undefined || !uses || !s.skills.includes(d.skills[0])) return false;
    return [0,1,2,3].includes(hits) && Number.isSafeInteger(bonus) && bonus>=90*hits &&
      bonus<=360*hits && bonus%10===0 && Number.isSafeInteger(at) && at>=0 && at<=s.turn &&
      typeof risk==='boolean' && (!risk || !!s.path?.risk);
  }
  return Object.freeze({list,milestones,enabled,info,can,choices,learn,upgrade,preview,valid});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Schools;
