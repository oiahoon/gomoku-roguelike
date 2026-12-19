// The opening plan only guides the menu. Directed study is a separate,
// replayable action paid for with a regular skill pick.
const SchoolUI=(()=>{
  'use strict';
  const C=typeof Schools!=='undefined'?Schools:require('./schools.js');
  const example='n.0.1.2i1j2p243b0xgo2l2o2f2c6x3o3r3u3l3igt392f1b1u041z251h2t2q0r';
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
  function suggest(s) {
    const d=current(s);
    if(d && C.can(s,d.id)) return d.id;
    // Prefer a build that will immediately form or reach mastery, using
    // the starter only to break ties. No draw or RNG advance on inspection.
    const fit={anchor:'wood',gold:'gold',lock:'guard'}[s.starter];
    const rank=t=>2*C.info(s,t.id).level+Number(t.id===fit);
    return C.list.filter(t=>C.can(s,t.id)).sort((a,b)=>rank(b)-rank(a))[0]?.id;
  }
  const left=s=>2-(s.school?.uses||0);
  const power=(d,level=d.level)=>d.bonus*(level===3?2:1);
  const cost=s=>s.school?'还可定向 '+left(s)+' 次':'每局可定向 2 次';
  const title=s=>{
    const d=current(s);
    return d?(s.school?d.name+' · '+stages[d.level]:'意向 · '+d.name):'';
  };
  const badge=s=>{
    const d=current(s);
    if(!d) return '棋诀';
    const label=s.school?s.school.hits===3?'已尽':d.level===1?'1/3':stages[d.level]:'意向';
    return '<span class="school-badge sc-'+d.id+'">'+crest(d)+d.name+'<small>'+label+'</small></span>';
  };
  function tabs(s,selected) {
    return '<div class="school-tabs">'+C.list.map(d=>{
      const label=s && (s.school?.id===d.id?'本派':C.info(s,d.id).level+'/3');
      return '<button class="sc-'+d.id+'" data-act="study-'+d.id+'" aria-pressed="'+(selected===d.id)+'">'+
        crest(d)+d.name+(s?'<small>'+label+'</small>':'')+'</button>';
    }).join('')+'</div>';
  }
  function create(name) {
    const chain=(d,s)=>'<div class="study-chain">'+d.skills.map(id=>
      '<span class="'+(s?.skills.includes(id)?'got':id===d.next?'next':'')+'">'+
      (s?.skills.includes(id)?'✓ ':'')+name(id)+'</span>').join('<i>›</i>')+'</div>';
    const rule=d=>d.condition+'，成型 +'+d.bonus+'，大成 +'+2*d.bonus+'。';
    function plan(id) {
      const d=C.list.find(t=>t.id===id);
      return '<div class="school-head"><b>心仪流派</b><small>'+(d?'已选'+d.name+' · 再点取消':'可选 · 首次连五后研习')+'</small></div>'+
        tabs(null,id)+(d?'<div class="school-plan sc-'+d.id+'">'+chain(d)+'<p>'+rule(d)+'</p></div>':
        '<p>只优先展示，不消耗机会。</p>');
    }
    function offer(s) {
      if(!C.enabled(s)) return '';
      const d=current(s);
      const can=C.list.some(t=>C.can(s,t.id));
      if(!can) return d && s.school?'<div class="study-used">'+title(s)+'　'+(s.school.hits===3?'绝学次数已用尽':d.level===3?'绝学 +'+power(d):'普通选诀也计入本派')+' · 定向已用完</div>':'';
      const heading=d && d.next?d.name+' · '+name(d.next):d?'另选一派':'五派任选';
      return '<button class="study-entry sc-'+(d?.id||'gold')+'" data-act="study">'+
        (d?crest(d):'<i class="path-seal">研</i>')+'<span><b>定向研习</b>　'+heading+
        '<small>占本次选诀 · 剩 '+left(s)+' 次</small></span><i class="inspect"></i></button>';
    }
    function hint(s,id) {
      const d=current(s);
      if(!d?.skills.includes(id)) return '';
      if(!s.school) return '<small class="study-tip">'+d.name+(d.level===2?' · 定向才能入派，普通选满后无法入派':' · 直接学省一次定向，尚未入派')+'</small>';
      const level=d.level+1;
      return '<small class="study-tip">'+d.name+stages[level]+' · '+(s.school.hits===3?'绝学次数已用尽':'绝学 +'+power(d,level))+(left(s)?' · 不耗定向':'')+'</small>';
    }
    function panel(s,id,describe,risk) {
      const d=C.info(s,id), change=s.school && s.school.id!==id;
      const join=!s.school || change;
      const n=d.level+1;
      const active=change?'改修'+d.name+'，保留棋诀，'+C.info(s).name+'不再生效。':'';
      const text=!d.next?'三门已齐，无法再定向研习本派。':n===1?(s.clears===C.milestones.at(-1)?'最后一次选诀，本局无法成型。':left(s)===1?'还需普通选诀抽到同派棋诀才能成型。':'再学一门本派棋诀即成型。'):
        '本次'+stages[n]+'，下次符合条件时 +'+power(d,n)+' 分。';
      const label=(change?'改修':join?'入派':'研习')+' · '+(d.next?name(d.next):'已学齐');
      return '<section class="study-panel sc-'+id+'">'+chain(d,s)+
        '<p><strong>'+d.name+'绝学</strong>　'+rule(d)+'</p>'+
        (d.next?'<div class="study-now"><strong>本次习得 · '+name(d.next)+'</strong><p>'+describe(d.next)+'</p></div>':'')+
        '<p class="study-effect">'+active+(s.school?.hits===3?'本局已触发 3 次，改修不重置。':text)+'</p></section>'+
        '<p class="study-cost">'+(risk?'同时押 1 颗接下奇遇。':'')+'占用本次选诀，'+(left(s)===1?'用完最后 1 次定向。':'定向 2 → 1 次。')+'</p>'+
        '<div class="dialog-actions"><button class="secondary" data-act="back">返回选诀</button>'+
        '<button class="primary" data-act="confirm" '+(C.can(s,id)?'':'disabled')+'>'+label+'</button></div>';
    }
    function details(s,final=false) {
      const d=current(s);
      if(!d || (!s.school && final)) return '';
      const school=s.school;
      const stat=school?'绝学 '+school.hits+'/3 · 共 +'+school.bonus+' 分':'定向后入派';
      const line=final?'':school?.hits===3?'本局已触发三次，不再追加绝学分。':(school && d.level>=2?d.condition+'，每次 +'+power(d)+' 分。':rule(d));
      const note=final || s.demo?'':left(s)?cost(s)+'。'+(d.next?'下一门是'+name(d.next)+'。':school?'':'本派已学齐，无法再入派。'):'定向已用完。'+(d.next?'普通选诀仍可补齐本派。':'');
      return '<section class="study-record sc-'+d.id+'"><div>'+crest(d)+'<b>'+title(s)+'</b><small>'+stat+'</small></div>'+
        chain(d,s)+(line?'<p>'+line+note+'</p>':'')+'</section>';
    }
    function manual() {
      return '<details class="manual study-book"><summary>流派构筑 · 五派绝学</summary>'+
        '<p>山海行与每日同盘，每局可定向研习两次。每次替代一次普通选诀，按顺序习得首门未学棋诀，随即入派。开局意向只决定优先展示。</p>'+
        '<p>普通选诀也计入已学门数。两门成型，三门大成。改修保留棋诀，只有最后研习的一派生效。绝学每局共触发三手，固定加分，不乘倍率，不计入回锋或山海同鸣。</p>'+
        C.list.map(d=>'<div class="study-row sc-'+d.id+'">'+crest(d)+'<div><b>'+d.name+'</b>　'+d.skills.map(name).join(' · ')+'<p>'+rule(d)+'</p></div></div>').join('')+'</details>';
    }
    return {plan,offer,hint,panel,details,manual};
  }
  return Object.freeze({create,tabs,badge,title,current,suggest,stages,example});
})();
if(typeof module!=='undefined' && module.exports) module.exports=SchoolUI;
