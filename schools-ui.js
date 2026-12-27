// The opening plan only guides the menu. Directed study is a separate,
// replayable action paid for with a regular skill pick.
const SchoolUI=(()=>{
  'use strict';
  const C=typeof Schools!=='undefined'?Schools:require('./schools.js');
  const example='n.0.1.2i1j2p243b0xgo2l2o2f2c6x3o3r3u3l3igt392f1b1u041z251h2t2q0r';
  const natural='n.0.e.1c2k221k303k6u2o0o3c6x1k303jh91i3010';
  const paths={
    gold:'M2 22h28M7 26h18M12 30h8M6 22a10 10 0 0 1 20 0M16 3v5M4 10l4 4m20-4-4 4M3 17l2 1m24-1-2 1',
    wood:'M16 29V16C15 6 26 5 29 4c0 9-4 14-13 14M16 22C14 13 10 11 3 11c0 9 5 13 13 13M10 29h12M16 18l6-6M16 24l-6-6',
    tide:'M2 23C12 23 10 6 21 6c6 0 9 5 7 10-3-5-7-3-8 0-1 5 5 9 10 6M2 27c5 2 9-3 14-2 4 1 8 5 14 1M9 21c3-2 4-7 7-9',
    guard:'M3 10l13-7 13 7M5 12v8q3 6 11 10 8-4 11-10v-8M6 21l7-11 8 14M18 18l3-5 5 8M12 20h4',
    star:'M3 26l6-14 9 10 9-16M9 5q0 7 6 7-6 0-6 7 0-7-6-7 6 0 6-7ZM22 6h8m-4-4v8M21 26h8m-4-4v8'
  };
  const crest=d=>'<svg aria-hidden="true" viewBox="0 0 32 32"><path d="'+paths[d.id]+'"/></svg>';
  const stages=['未入门','入门','成型','大成'];
  const current=s=>C.info(s,s.school?.id||s.planSchool);
  const growth=s=>!s || (s.rulesVersion>=26 && C.enabled(s));
  const spent=s=>s.school?.hits>=C.hitLimit(s);
  const powers={
    gold:'双金连五 ×3',
    wood:'每手一颗留场棋多留一次',
    tide:'白方连五后，下次连五可触发逐浪和借势回春',
    guard:'阻断后，下次连五至少二连',
    star:'保留最近两次连五的未用金痕'
  };
  // A single line under the skill, including the score on a narrow phone.
  const triggers={
    gold:'翻倍棋入线，连击或金脉',
    wood:'永恒或留场棋入线',
    tide:'借位连五',
    guard:'封锁棋入线或阻断即连五',
    star:'斜线触边或一手多线'
  };
  function mastery(id,s) {
    if(!Object.hasOwn(powers,id)) return '';
    return powers[id]+(s?.rulesVersion>=31 && (id==='star'||id==='guard')?'，回锋可点亮传势 +400':'')+(id==='gold' && !s?.goldGift?'，首次补两金两普':'');
  }
  function affiliation(s,id) {
    if(!C.enabled(s) || !s.reward || s.over || !C.milestonesFor(s).includes(s.clears) ||
       (s.clears===1)!==(s.skills.length===0) || s.skills.includes(id)) return '';
    return C.list.filter(d=>d.skills.includes(id)).map(d=>d.name).join(' / ');
  }
  // Describe a route, not the next random draw. A shared skill alone is
  // never a reason to steer the player towards one of its two schools.
  function nextPick(s) {
    if(!C.enabled(s)) return '下次连五可领悟棋诀。';
    let d=current(s);
    if(!d) {
      const routes=C.list.filter(t=>t.skills.some(k=>s.skills.includes(k)));
      if(routes.length===1) d=C.info(s,routes[0].id);
    }
    if(d?.level===1) return '下次选诀 · '+d.name+'再学一门可成型';
    if(d?.level===2 && (growth(s) || !spent(s))) return '下次选诀 · '+d.name+'再学一门可大成';
    if(d?.level===3 || spent(s)) return '下次连五可再选一门棋诀。';
    return '下次连五选诀 · 同派两门成型';
  }
  // The outgoing skill comes from the one trade offered on entering endless.
  function swapNote(s,out) {
    if(out==='revive') return s.revived?'续命已用':'将放弃续命';
    return out==='land'?'扩盘已结束':'';
  }
  function refreshNote(s) {
    const after=C.recast(s,'refresh');
    if(!after) return '';
    const before=C.hitLimit(s)-s.school.hits, remaining=C.hitLimit(after)-after.school.hits;
    return before?'剩 '+before+' → '+remaining+' 次':'可再用 '+remaining+' 次';
  }
  // Ordinary picks always take priority. Even a skill shared by two
  // schools gets a single button. The engine decides if a major is needed.
  function missing(s,offered) {
    const seen=new Set(offered);
    const prefer=current(s)?.id;
    const rank=d=>Number(d.id===prefer)*4+d.level;
    return C.list.filter(d=>C.can(s,d.id)).map(d=>C.info(s,d.id))
      .sort((a,b)=>rank(b)-rank(a)).filter(d=>{
        if(seen.has(d.next)) return false;
        seen.add(d.next);
        return true;
      });
  }
  const left=s=>2-(s.school?.uses||0);
  const power=(d,level=d.level)=>d.bonus*(level===3?2:1);
  const title=s=>{
    const d=current(s);
    return d?(s.school?d.name+' · '+stages[d.level]:'意向 · '+d.name):'';
  };
  const badge=s=>{
    const d=current(s);
    if(!d) return '棋诀';
    const label=s.school?spent(s) && !C.master(s)?'已尽':d.level===1?'1/3':stages[d.level]:'意向';
    return '<span class="school-badge sc-'+d.id+'">'+crest(d)+d.name+'<small>'+label+'</small></span>';
  };
  function tabs(selected) {
    return '<div class="school-tabs">'+C.list.map(d=>{
      return '<button class="sc-'+d.id+'" data-act="study-'+d.id+'" aria-pressed="'+(selected===d.id)+'">'+
        crest(d)+d.name+'</button>';
    }).join('')+'</div>';
  }
  function create(name) {
    const chain=(d,s)=>'<div class="study-chain">'+d.skills.map(id=>
      '<span class="'+(s?.skills.includes(id)?'got':id===d.next?'next':'')+'">'+
      (s?.skills.includes(id)?'✓ ':'')+name(id)+'</span>').join('<i>›</i>')+'</div>';
    const assists=s=>s?.rulesVersion>=32 && !s.school?.hits && !s.tidePaid;
    const rule=(d,s)=>d.condition+'，成型 +'+d.bonus+'，大成 +'+2*d.bonus+'。'+
      (growth(s)?'主修大成后，'+(d.id==='gold'?'首次补两颗翻倍棋和两颗普通棋，至少两颗翻倍棋同手参与连五时改为 ×3':mastery(d.id,s))+'。':'');
    function plan(id) {
      const d=C.list.find(t=>t.id===id);
      return tabs(id)+(d?'<div class="school-plan sc-'+d.id+'">'+chain(d)+'<p>'+rule(d)+'</p></div>':
        '<p>只标记偏好的棋诀，随时可走其他路线。</p>');
    }
    function offer(s,options) {
      const rest=missing(s,options);
      if(!rest.length) return '';
      // Use only the actual, deduplicated study list. The ready badge
      // replaces the count here; the next sheet still shows uses left.
      let stage=0;
      if(growth(s)) for(const d of rest) {
        for(const id of C.choices(s,d.next,d.id)) {
          const pick=C.info(s,id);
          if(pick.skills.includes(d.next)) stage=Math.max(stage,pick.level+1);
        }
      }
      const cue=stage>=2?'可'+stages[stage]:'余 '+left(s)+' 次';
      return '<button class="secondary study-more" data-act="study">定向研习 · '+cue+'</button>';
    }
    function hint(s,skill,studyId) {
      if(!C.enabled(s)) return '';
      const ids=C.choices(s,skill,studyId);
      const hasChoice=ids.length>1;
      const skillOf=d=>d.skills.includes(skill);
      const after={...s,skills:s.skills.concat(skill)};
      const d=C.info(after,ids[0]||s.school?.id);
      let note='';
      if(hasChoice) note='可主修 · '+ids.map(id=>{
        const branch=C.info(after,id);
        return s.school?.id===id && !skillOf(branch)?'保留'+branch.name:branch.name+stages[branch.level];
      }).join(' / ');
      else if(d && d.level>=2 && (skillOf(d) || !s.school)) {
        const effect=growth(s) && d.level===3 ? mastery(d.id,s) :
          spent(s)?'绝学已用尽':(growth(s)?triggers[d.id]:'绝学')+' +'+power(d);
        const label=growth(s) && studyId===d.id?'':d.name;
        note=label+stages[d.level]+' · '+effect;
      } else {
        const plan=current(s);
        if(plan && skillOf(plan)) note=plan.name+' · 再学一门成型';
      }
      return note?'<small class="study-tip">'+note+'</small>':'';
    }
    function directed(s,d,describe) {
      const id=d.next;
      return '<button class="option study-pick sc-'+d.id+'" data-act="learn-'+d.id+'">'+crest(d)+
        '<span><strong>'+name(id)+' <em>'+d.name+' · '+(d.level+1)+'/3</em></strong>'+
        describe(id)+hint(s,id,d.id)+'</span></button>';
    }
    function major(s,skill,id) {
      const d=C.info({...s,skills:s.skills.concat(skill)},id);
      return '<button class="option study-pick sc-'+id+'" data-act="major-'+id+'">'+crest(d)+
        '<span><strong>'+d.name+' · '+stages[d.level]+(s.school?.id===id?' <em>当前主修</em>':'')+'</strong>'+
        d.condition+(spent(s) && !(s.rulesVersion>=32 && d.level===3 && !C.master(s))?'。本局次数已用尽。':'，+'+power(d)+' 分。')+
        (growth(s) && d.level===3?'<small class="study-tip">'+mastery(id,s)+'</small>':'')+'</span></button>';
    }
    function details(s,final=false) {
      const d=current(s);
      if(!d || (!s.school && final)) return '';
      const school=s.school;
      const stat=school && d.level>=2?'绝学 '+school.hits+'/'+C.hitLimit(s)+' · 共 +'+school.bonus+' 分':'同派两门成型';
      const line=spent(s)?'本局绝学已用尽。':(school && d.level>=2?d.condition+'，每次 +'+power(d)+' 分。'+
        (assists(s)?'本派棋诀随连五生效，也能带出首次绝学。':''):rule(d,s));
      const active=growth(s) && school && d.level>=2?
        '<small class="study-tip">'+(d.level===3?'大成生效':'大成后')+' · '+mastery(d.id,s)+
          (s.rulesVersion>=32 && d.id==='gold' && s.clears<18?'，关键连五可补至 12 颗':'')+'</small>':'';
      const last=C.milestonesFor(s).at(-1);
      const finished=growth(s) && (s.clears>last || (s.clears===last && !s.reward));
      const note=s.demo || finished?'':left(s)?'定向研习还剩 '+left(s)+' 次。':'定向已用完。';
      return '<section class="study-record sc-'+d.id+'"><div>'+crest(d)+'<b>'+title(s)+'</b><small>'+stat+'</small></div>'+
        chain(d,s)+(final?'':'<p>'+line+note+'</p>'+active)+'</section>';
    }
    function manual(s) {
      return '<details class="manual study-book"><summary>五派棋诀</summary>'+
        '<p>山海行和每日同盘中，同派两门自动成型，三门大成。多派可用时选一派主修，保留全部棋诀。'+
        (s?.rulesVersion>=32 && growth(s)?'本派棋诀随连五生效，也能带出首次绝学。绝学共用三次，主修大成再加一次，传势变为 +400。进入无尽可补一次。':growth(s)?'绝学共用三次，进入无尽可补一次。主修大成时点亮传势，大成能力不消耗绝学次数。':'绝学每局共触发三手，固定加分。')+'</p>'+
        '<p>普通选诀即可成型。想补缺时可改用定向研习，每局两次，每次占一次选诀。各派按下列顺序提供首门未学棋诀，已抽到的请直接选。</p>'+
        C.list.map(d=>'<div class="study-row sc-'+d.id+'">'+crest(d)+'<div><b>'+d.name+'</b>　'+d.skills.map(name).join(' · ')+'<p>'+rule(d,s)+'</p></div></div>').join('')+'</details>';
    }
    return {plan,offer,hint,directed,major,details,manual};
  }
  return Object.freeze({create,badge,title,current,mastery,affiliation,nextPick,swapNote,refreshNote,missing,stages,example,natural});
})();
if(typeof module!=='undefined' && module.exports) module.exports=SchoolUI;
