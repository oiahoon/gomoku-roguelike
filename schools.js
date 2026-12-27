// Any two matching skills form a school. The active school can change but
// its hit limit and earned points belong to the whole run, across switches.
const Schools = (() => {
  'use strict';
  const P = typeof Paths !== 'undefined' ? Paths : require('./paths.js');
  const milestones = Object.freeze([1, 3, 5, 8, 12, 18]);
  const earlier = Object.freeze([1, 3, 5, 7, 12, 18]);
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
  const growth = s => enabled(s) && s.rulesVersion>=26;
  const milestonesFor = s => growth(s) ? earlier : milestones;
  const hitLimit = s => 3 + Number(growth(s) && s.refreshed===true) +
    Number(s.rulesVersion>=32 && !!master(s));
  const firstWave = s => enabled(s) && s.rulesVersion>=31 && !s.tidePaid &&
    s.school?.id==='tide' && !s.school.hits && info(s).level===2;
  const tideReady = s => !!s.tideReady && firstWave(s);

  function master(s) {
    if(!growth(s) || !s.school) return null;
    const d=list.find(t=>t.id===s.school.id);
    return d && d.skills.every(k=>s.skills.includes(k)) ? d.id : null;
  }

  // Award once on the choice that completes the active school. The relay
  // cannot stack with a pending one. The gift goes behind the visible hand.
  function awaken(s,next) {
    const id=master(next);
    if(!id) return next;
    const before=master(s);
    if(id===before) return next;
    if(!before && !next.relayLeft) next.relayLeft=4;
    if(id==='gold' && !next.goldGift) {
      next.goldGift=true;
      next.bag=next.bag.slice();
      next.bag.splice(3,0,'gold','normal','gold','normal');
      if(next.spirit?.slot>=3) next.spirit={...next.spirit,slot:next.spirit.slot+4};
    }
    return next;
  }

  function info(s,id=s.school?.id) {
    const d=list.find(t=>t.id===id);
    if(!d) return null;
    const missing=d.skills.filter(skill=>!s.skills.includes(skill));
    return {...d,level:d.skills.length-missing.length,next:missing[0]??null};
  }

  function can(s,id) {
    return !!(enabled(s) && s.reward && !s.over && milestonesFor(s).includes(s.clears) &&
      s.skills.length<milestones.length && (s.school?.uses??0)<2 && id && info(s,id)?.next);
  }

  // A decision is needed only when a second school forms or reaches
  // mastery. An unrelated draw never asks the player again.
  function choices(s,skill,studyId) {
    if(!enabled(s) || s.skills.includes(skill)) return [];
    const study=studyId===undefined ? null : info(s,studyId);
    if(studyId!==undefined && (!study || study.next!==skill)) return [];
    // Keep the chosen school when the shared bonus runs out. The player
    // can still learn the missing third skill to unlock its lasting power.
    if(s.school?.hits>=hitLimit(s)) return study ? [s.school.id] : [];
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
    if(growth(s) && major===false) return null;
    const study=studyId!==undefined;
    const options=major===false ? [] : choices(s,skill,studyId);
    if(major!==undefined && major!==false && !options.includes(major)) return null;
    const next=risk ? P.upgrade(s,'risk',skill) : {...s,skills:s.skills.concat(skill),reward:false};
    if(!next) return null;
    if(!study && !options.length) return awaken(s,next);
    const {uses=0,hits=0,bonus=0}=s.school??{};
    const id=major===false ? studyId : major ?? options[0];
    next.school={id,uses:uses+Number(study),hits,bonus,at:s.turn,risk};
    if(major!==false) {
      next.school.mode=study?'study':'auto';
      if(study) next.school.studyId=studyId;
    }
    return awaken(s,next);
  }

  function upgrade(s,id,risk,major) {
    if(!can(s,id)) return null;
    return learn(s,info(s,id).next,risk,major,id);
  }

  // The same single suggested trade is derived on the client and the
  // verifier. Only owned skills and spent abilities affect the suggestion.
  const styles={gold:'score',wood:'survival',tide:'survival',guard:'chain',star:'chain'};
  const priorities={
    score:'storm greed forge revive heal moon wind spring slant cross edgewise echo root patience seal'.split(' '),
    survival:'revive wind heal spring cross patience echo root moon forge storm seal slant edgewise greed'.split(' '),
    chain:'revive cross heal wind patience echo seal slant edgewise root spring moon forge storm greed'.split(' ')
  };
  function style(s) {
    if(s.school) return styles[s.school.id];
    // Cross is also a sustain pick. A hand built entirely from resource
    // skills should favor Tide when Patience could form two schools.
    if(['forge','storm','greed'].some(k=>s.skills.includes(k))) return 'score';
    if(['echo','edgewise','slant','seal'].some(k=>s.skills.includes(k))) return 'chain';
    return 'survival';
  }
  function trade(s,active) {
    const order=priorities[style(s)];
    const keep=new Set(active?.skills);
    const start=s.school?.studyId && info(s,s.school.studyId);
    if(start) keep.add(start.skills[0]);
    const spent=k=>k==='land' || (k==='revive' && s.revived);
    const rank=k=>spent(k) ? order.length : order.indexOf(k);
    const out=s.skills.filter(k=>!keep.has(k)).sort((a,b)=>rank(b)-rank(a))[0];
    if(!out) return null;
    if(active?.level===2) return {out,incoming:active.next};
    const incoming=order.find(k=>!spent(k) && !s.skills.includes(k));
    if(!incoming || rank(incoming)>=rank(out) || (!spent(out) && incoming!=='revive')) return null;
    return {out,incoming};
  }
  function recastOptions(s) {
    if(!growth(s) || s.over || s.reward!==true || s.clears!==21 || s.stage!==5 ||
       !(s.event?.stage>0) || s.recast || s.refreshed) return {swap:null,refresh:false};
    const active=info(s);
    if(s.school && !active) return {swap:null,refresh:false};
    return {swap:trade(s,active),refresh:active?.level>=2 && s.school.hits>0};
  }
  function recast(s,kind) {
    const {swap,refresh}=recastOptions(s);
    if(!swap && !refresh) return null;
    const next={...s,reward:false,recast:kind};
    if(kind==='keep') return next;
    if(kind==='refresh' && refresh) return {...next,refreshed:true};
    if(kind!=='swap' || !swap) return null;
    next.skills=s.skills.map(k=>k===swap.out?swap.incoming:k);
    if(!s.school) {
      const formed=list.filter(d=>info(next,d.id).level>=2);
      const d=formed.find(t=>styles[t.id]===style(s)) || formed[0];
      if(d) next.school={id:d.id,uses:0,hits:0,bonus:0,at:s.turn,risk:false,mode:'auto'};
    }
    return awaken(s,next);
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
    if(!journey(s) || (s.demo && s.drill!=='school') || !s.school || s.school.hits>=hitLimit(s) || !b.points) return null;
    const d=info(s);
    if(!d || d.level<2) return null;
    const hit={id:d.id,level:d.level,value:d.bonus*(d.level===3?2:1)};
    if(matches[d.id](s,b)) return hit;
    // The first assisted hit still costs one of the shared charges. The
    // one-time Tide introduction takes priority over this fallback.
    if(s.rulesVersion>=32 && enabled(s) && !s.school.hits && !s.tidePaid && !tideReady(s) &&
       b.effects?.some(k=>d.skills.includes(k))) return {...hit,first:true};
    return null;
  }

  function valid(s) {
    if(s.recast!==undefined && (!growth(s) || !(s.stage>=5 && s.clears>=21) ||
       !['keep','swap','refresh'].includes(s.recast))) return false;
    if(s.goldGift!==undefined && (!growth(s) || !s.school || s.goldGift!==true)) return false;
    if(s.refreshed!==undefined || s.recast==='refresh') {
      if(s.refreshed!==true || s.recast!=='refresh' || !s.school?.hits) return false;
    }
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
    return Number.isInteger(hits) && hits>=0 && hits<=hitLimit(s) &&
      Number.isSafeInteger(bonus) && bonus>=90*hits &&
      bonus<=360*hits && bonus%10===0 && Number.isSafeInteger(at) && at>=0 && at<=s.turn &&
      typeof risk==='boolean' && (!risk || !!s.path?.risk);
  }
  return Object.freeze({list,milestones,milestonesFor,enabled,master,hitLimit,firstWave,tideReady,
    info,can,choices,learn,upgrade,recastOptions,recast,preview,valid});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Schools;
