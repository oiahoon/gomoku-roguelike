// Keep the board, reward picker and end-of-run summary on the same vocabulary.
const PathUI=(()=>{
  'use strict';
  const P=typeof Paths !== 'undefined' ? Paths : require('./paths.js');
  const spot=(s,i)=>String.fromCharCode(65+i%s.w)+(1+Math.floor(i/s.w));
  const challenge=s=>P.risks.find(t=>t.id===s.path?.risk?.id);
  const art=s=>P.legends.find(t=>t.id===s.path?.legend?.id);
  const siteName=kind=>kind==='mine'?'金脉':'泉眼';
  const label={inscribe:'点睛',mine:'布金脉',well:'引泉眼'};
  function status(mode) {
    const hint=mode==='inscribe'?'点选亮圈中的黑棋。先留场，再连五化龙。':'选择亮起的空点。可点「返回」重选改造。';
    return [label[mode]+' · 选择位置',hint,'spark'];
  }
  function options(s) {
    if(s.clears===2 && s.board.some((_,i)=>P.can(s,'inscribe',i))) return `
      <button class="option inlay" data-act="inscribe"><i class="path-seal">印</i>
        <span><strong>画龙点睛 <em>选一颗黑棋</em></strong>首次参与连五留场并加 60 分，再次参与化龙，加 180 分。加分不乘倍率。</span></button>`;
    if(s.clears!==4 || !s.board.some((_,i)=>P.can(s,'mine',i))) return '';
    return `<div class="landscape"><strong>点选空位改造地形</strong><small>单次生效，保留后续翻倍棋转化</small>
      <div><button data-act="mine"><b>布金脉</b>基础分 +100</button>
      <button data-act="well"><b>引泉眼</b>回收 +1 颗</button></div></div>`;
  }
  // A draft belongs to one pending reward. Undo/replay creates a new object
  // even at the same turn and seed. Only Game.upgrade can spend the stake.
  const drafts=new WeakSet();
  function bindRisk(s,input) {
    if(!input) return;
    input.checked=drafts.has(s);
    input.onchange=()=>input.checked ? drafts.add(s) : drafts.delete(s);
  }
  function skillHint(s,id) {
    if(id==='spring') {
      const left=3-s.clears%3;
      return left===1?'下次连五就生效':'再连五 '+left+' 次生效';
    }
    if(id==='root' || id==='seal') {
      const count=s.board.filter(t=>id==='root' ? t==='temp' || t==='anchor' : t==='lock').length;
      return count?'盘上有 '+count+' 颗可用':id==='root'?'盘上暂无对应棋子':'盘上暂无封锁棋';
    }
    if(id==='moon' && s.borrow.length) return '白棋刚刚清线';
    if(id==='wind' && s.threat!=null) return '白棋正要连五';
    if(id==='cross' && s.rulesVersion>=2 && s.streak && !s.dry) return '3 手内连五算连击';
    if(id==='land' && (s.w<9 || s.h<9)) return '第 '+(s.clears<6?6:10)+' 次连五扩盘';
    return '';
  }
  function offer(s) {
    const r=P.risk(s), l=P.legend(s);
    if(r) return `<details class="fold risk-fold" ${drafts.has(s)?'open':''}>
      <summary>奇遇 · ${r.name}<small class="when-off">可选 +${r.value}</small><small class="when-on">将押 1 颗</small></summary>
      <label class="oath"><input type="checkbox" id="takeRisk" autocomplete="off">
      <span>押 1 颗普通棋<span class="price">${s.bag.length} → ${s.bag.length-1}</span>
      <small>6 手内${r.goal}，取回押子并加 ${r.value} 分。超时失去押子。</small>
      <small class="accept-risk">确定棋诀后才押子，可取消勾选。</small></span></label></details>`;
    if(l) return `<details class="fold"><summary>传奇棋诀 · ${l.name}</summary><button class="option inlay legend-offer" data-act="legend"><i class="path-seal">传</i>
      <span><strong>${l.name} <em>本局限一门传奇</em></strong>${l.description}触发三次，占本次选诀。</span></button></details>`;
    return '';
  }
  function notice(s,kind) {
    const p=s.path;
    if(kind==='inscribe') return ['点睛 · '+spot(s,p.mark.i),'让这颗棋参与两次连五，依次得到 60 和 180 分。','spark'];
    if(kind==='mine' || kind==='well') return [siteName(kind)+' · '+spot(s,p.site.i),'下次连五经过这里，'+(kind==='mine'?'基础分 +100。':'多回收 1 颗。'),'spark'];
    if(kind==='legend') return ['传奇 · '+art(s).name,art(s).description,'spark'];
    if(kind==='risk') return [challenge(s).name+' · 已押 1 颗','6 手内'+challenge(s).goal+'，取回押子并加 '+challenge(s).value+' 分。','spark'];
  }
  function tag(s,i) {
    const mark=s.path?.mark;
    if(mark?.i!==i || mark.level>=2) return '';
    return '<i aria-hidden="true" class="dragon-mark '+(mark.level?'awake':'')+'">'+(mark.level?'龙':'印')+'</i>';
  }
  function riskCue(s) {
    const r=s.path?.risk;
    if(s.event?.expired) return '奇遇未成 · 押子已失';
    if(s.event?.reclaimed) return '奇遇达成 · 取回 1 颗';
    if(r?.status!=='active') return '';
    const goal={sun:'翻倍或借位',find:'穿地形或异象',fly:'斜线或触边'}[r.id];
    return goal+'连五 '+r.left+' 手';
  }
  function charm(s) {
    const l=art(s);
    if(!l) return '';
    const left=3-s.path.legend.hits;
    return '<span class="charm relic '+(!left?'spent':'')+'" title="传奇 · '+l.name+' · 剩 '+left+' 次"><i class="sigil">'+l.name[0]+'</i><span>'+l.name+'</span></span>';
  }
  function details(s) {
    if(!s.path) return '';
    const {risk:r,legend:l,mark:m,site:t}=s.path;
    const items=[];
    if(l) {
      const left=3-l.hits;
      const dirs=l.axes?.map(n=>n===1?'横':n===s.w?'竖':n===s.w-1?'右上斜':'右下斜');
      const turns=6-(s.turn-l.at);
      items.push(['传奇 · '+art(s).name+'　'+(left?'余 '+left+' 次':'已用尽'),art(s).description+
        (left && dirs && turns>0?'上次为'+dirs.join('、')+'，换向窗口剩 '+turns+' 手。':'')]);
    }
    if(r) {
      const x=challenge(s);
      items.push(['奇遇 · '+x.name+'　'+(r.status==='won'?'已取回押子':r.status==='lost'?'已失去押子':'还剩 '+r.left+' 手'),
        '6 手内'+x.goal+'，取回 1 颗并加 '+x.value+' 分。']);
    }
    if(m) items.push(['点睛 · '+spot(s,m.i),['首度连五后留场，加 60 分。再连五，加 180 分。','已留场。再次连五化龙，加 180 分。','已化龙，累计加 240 分。'][m.level]]);
    if(t) items.push([siteName(t.kind)+' · '+spot(s,t.i),t.spent?'已使用。':t.kind==='mine'?'连五经过，基础分加 100。':'连五经过，多回收 1 颗。']);
    return items.map(([name,desc])=>'<div class="sign-info"><strong>'+name+'</strong><p>'+desc+'</p></div>').join('');
  }
  // Only earned effects count. Never award a style for an unused choice.
  function title(s,states) {
    const p=s.path;
    if(!p) return '';
    if(states.some(n=>n.receipt && n.receipt.turn===n.turn && Array.isArray(n.receipt.boons) && n.receipt.boons.length>1)) return '山海同鸣';
    if(p.legend?.hits) return {gold:'点石千金',axis:'纵横捭阖',ebb:'潮生绝境'}[p.legend.id];
    if(p.mark?.level===2) return '画龙点睛';
    if(p.risk?.status==='won') return {sun:'逐日追光',fly:'飞渡千山',find:'寻宝入山'}[p.risk.id];
    if(p.site?.spent) return p.site.kind==='mine'?'探脉寻金':'引泉入局';
    return p.mark?.level?'一印留锋':'';
  }
  function summary(s,states) {
    if(!s.path) return '';
    const p=s.path, name=title(s,states);
    const list=[p.mark && ['点睛未成','点睛留场','点睛化龙'][p.mark.level],
      p.risk && challenge(s).name+(p.risk.status==='won'?'达成':p.risk.status==='active'?'进行中':'未成'),
      p.site && siteName(p.site.kind)+(p.site.spent?'已用':'未用'),
      p.legend && art(s).name+' ×'+p.legend.hits].filter(Boolean);
    const note=p.bonus?'奇遇、点睛与传奇共加 '+p.bonus.toLocaleString('en-US')+' 分':'';
    return '<section class="path-result"><i class="path-seal">弈</i><div><small>山海际遇</small><b>'+(name||'蓄势待发')+
      '</b><p>'+list.join(' · ')+'</p>'+(note?'<p>'+note+'</p>':'')+'</div></section>';
  }
  function manual(s) {
    return '<details class="manual"><summary>山海同鸣 · 奇遇、点睛与传奇</summary>'+
      '<p>山海行与每日同盘的可选路线。点「棋诀」查看进度。所有新加分都在倍率之后结算，金脉沿用基础分规则。</p>'+
      '<p><strong>第 2 次连五 · 点睛</strong>　任选一颗在场黑棋。首次参与连五时不回收，加 60 分。再次参与加 180 分，之后恢复原棋种规则。永恒棋仍会保留。</p>'+
      '<p><strong>第 3 次连五 · 奇遇</strong>　可押 1 颗普通棋接下挑战。6 次落子内完成就取回押子并获加分。炼棋与改造不耗手数。</p>'+
      P.risks.map(x=>'<p>'+x.name+' · '+x.goal+'，加 '+x.value+' 分。</p>').join('')+
      '<p><strong>第 4 次连五 · 造景</strong>　可选一个无禁点、地形、异象标记和白棋预告的空位，布下金脉或泉眼。只用一次。后续每次转化都给翻倍棋。</p>'+
      '<p><strong>第 5、'+(s?.adventure && s.rulesVersion<26?8:7)+'、12 次连五 · 传奇</strong>　每次有 18% 机会多出一门传奇，与普通棋诀择一。每局限学一门传奇，最多触发 3 手。同盘重试选项不变。</p>'+
      P.legends.map(x=>'<p>'+x.name+' · '+x.description+'</p>').join('')+
      '<p>同一手触发点睛、奇遇和传奇中的任意两项，就能打出「山海同鸣」。</p></details>';
  }
  const example='n.3.is.201z231w1e2o6r266w0o00a01x256r26g40u0c6r2ccp2o3d0o';
  return Object.freeze({example,options,offer,bindRisk,skillHint,status,notice,tag,riskCue,charm,details,title,summary,manual});
})();
if(typeof module!=='undefined' && module.exports) module.exports=PathUI;
