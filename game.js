/* UI, audio sequencing and persistence. The engine owns every move. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const fmt = v => Number(v).toLocaleString('en-US');
  const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
  const coord = (i, w = s.w) => String.fromCharCode(65 + i % w) + (1 + Math.floor(i / w));
  const glyph = {
    gold: '<path d="m5 15 10 10m0-10L5 25M21 14q1-4 6-4 6 0 6 5c0 4-4 5-12 14h13"/>',
    anchor: '<path d="M20 20Q15 12 10 12a8 8 0 0 0 0 16Q15 28 20 20T30 12a8 8 0 0 1 0 16Q25 28 20 20Z"/>',
    lock: '<path d="m20 3 17 17-17 17L3 20Z"/><circle cx="20" cy="20" r="4" fill="currentColor" stroke="none"/>',
    temp: '<path d="m14 15 7-6v22m-7 0h14"/>',
  };
  const names = {normal:'普通棋',white:'白棋',anchor:'永恒棋',gold:'翻倍棋',lock:'封锁棋',temp:'留场棋'};
  const powers = {
    normal:'同色连成五子，得分并回收棋子',
    gold:'参与连五，整手得分 ×2',
    lock:'封住上下左右，打断预告可再落一子',
    anchor:'每次连五后都留在原位，可反复使用',
    temp:'下次连五后留在原位，随后变为普通棋'
  };
  const stone = (type, cls = '') => `<span aria-hidden="true" class="stone ${type} ${cls}">${glyph[type] ?
    `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">${glyph[type]}</svg>` : ''}</span>`;
  // All numbers used for play come from the engine. Descriptions and artwork live here.
  const codex = {
    heal: ['生生不息','移走的黑棋按 75% 回收，向下取整。','回收',
      'M16 26V13C16 6 21 4 28 4c0 8-4 13-12 13M16 22C7 22 4 16 4 10c7 0 12 3 12 10M8 28h16'],
    spring: ['春回','累计连五次数为 3 的倍数时，多回收 1 颗。','补给',
      'M5 15a11 11 0 1 1 4 10M4 8l1 8 7-4M16 10v12M10 16h12'],
    revive: ['绝处逢生','余子第一次用尽时补 4 颗。每局一次。','续命',
      'M16 28C-6 12 10 0 16 10 22 0 38 12 16 28ZM6 16h6l3-5 3 10 3-5h5'],
    wind: ['借东风','白棋连五不再扣除余子。','反击',
      'M3 12h16a4 4 0 1 0-4-4M6 17h19a3 3 0 1 0-3-3M3 22h12a4 4 0 1 1-4 4'],
    land: ['开源','手动或自动扩盘时，额外补 2 颗。','扩盘',
      'M4 13V4h9M19 4h9v9M4 19v9h9M19 28h9v-9M16 10v12M10 16h12'],
    patience: ['厚积薄发','连续 6 手没有得分，下次连五多回收 2 颗。','蓄力',
      'M7 4h18M7 28h18M9 4c0 13 14 11 14 24M23 4c0 13-14 11-14 24M12 9h8M13 23h6'],
    greed: ['贪狼','每手连五少回收 1 颗，整手得分 ×2。','冒险',
      'M4 6l9 5h6l9-5-3 16-9 7-9-7ZM9 15l4 3m10-3-4 3m-6 4h6l-3 3Z'],
    cross: ['回天','同手连成两条或更多线，多回收 3 颗。','多线',
      'M4 16h24M16 4v24M8 8l16 16M24 8 8 24M20 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0Z'],

    echo: ['留影',`普通棋收尾，基础分加 ${Game.bonuses.echo}。这颗棋留在原位，不计入回收。`,'留子',
      'M6 20a8 8 0 1 0 16 0a8 8 0 1 0-16 0M17 8a8 8 0 1 1 8 13M10 20h8m-4-4v8'],
    slant: ['飞星',`斜线连五，基础分加 ${Game.bonuses.slant}。`,'斜线',
      'M7 25 18 14M11 28l9-9M4 19l10-10M23 2q0 8 7 9-7 1-7 9-1-8-8-9 7-1 8-9Z'],
    forge: ['流金','每次有回收时，将其中一颗变成翻倍棋，优先补入手中。','回收',
      'M17 3c0 9-8 9-5 15-3-1-4-4-4-6C0 22 7 29 16 29S31 21 24 11q0 5-3 6 3-8-4-14ZM12 24l4-5 4 5-4 4Z'],
    root: ['长生',`永恒棋或留场棋参与连五，基础分加 ${Game.bonuses.root}。`,'留场',
      'M16 28V13Q5 14 5 4q10-1 11 9 1-10 11-9 0 10-11 9m0 7-10 7m10-7 10 7M8 19l-4 2m20-2 4 2'],
    moon: ['揽月','在白棋刚腾出的点连五就得 ×2，连上上一手则提升至 ×3。','借位',
      'M23 24A12 12 0 0 1 11 4 13 13 0 1 0 28 21l-5 3ZM22 4q0 6 6 7-6 0-6 6-1-6-6-6 5-1 6-7Z'],
    seal: ['镇山',`封锁棋参与连五，基础分加 ${Game.bonuses.seal}。`,'封锁',
      'M2 24 13 6l7 13 4-6 6 11H2ZM9 13l4 3 4-3M7 28h18'],
    edgewise: ['临渊',`连五的黑棋中有一颗位于棋盘最外圈，基础分加 ${Game.bonuses.edgewise}。`,'边线',
      'M4 5h24v23M6 12h15v15M5 19h9v9M23 5l5 5M18 5l10 10'],
    storm: ['破釜','落子前余子不超过 8 颗，本手连五得分 ×2。','残局',
      'M19 2 6 18h9l-2 12 13-17H16Z']
  };
  const marks = {heal:"#7aefb5",spring:"#8fefda",revive:"#ff9d9d",wind:"#a0e8ff",land:"#f9cd86",patience:"#dfaafe",greed:"#ffab73",cross:"#9cd8ff",
    echo:'#8be4cc',root:'#c7b6ff',slant:'#ffce86',moon:'#a6daff',forge:'#ffe293',
    seal:'#91e2cd',edgewise:'#ffbd98',storm:'#ff9d81'};
  function sigil(id) {
    return `<i class="sigil" style="--tone:${marks[id]}" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="${codex[id][3]}"/></svg></i>`;
  }
  const skillName = id => codex[id][0];
  const study=SchoolUI.create(skillName);
  const allSkills = [...Game.skills, ...Game.resources];
  const combos = {
    link:['回春','借位或多线连五，触发续航联动'],
    braid:['纵横','一手连成两条或更多线'],
    dew:['金泉','同手点亮金脉与泉眼'],
    concert:['合鸣','同手触发三门棋诀'],
    eclipse:['双月','同手触发借位和翻倍棋'],
    peak:['千钧','单手达到 1,000 分']
  };
  function findCombos(b) {
    return [b.link && 'link',b.lines.length>=2 && 'braid', b.tiles?.gold && b.tiles?.spring && 'dew',
      b.effects.length>=3 && 'concert', b.borrow && b.gold && 'eclipse', b.points>=1000 && 'peak'].filter(Boolean);
  }
  const tileName = tile => tile === 'gold' ? '金脉' : '泉眼';
  const tileEffect = tile => tile === 'gold' ? '连五经过这里，基础分加 100。' : '连五经过这里，多回收 1 颗棋子。';
  const tileIcon = type => `<i class="site ${type}" aria-hidden="true">${icon(type==='gold'?'ore':'water')}</i>`;
  function gains(tiles) {
    return [tiles?.gold && `金脉 +${Number(tiles.gold)*100}`,tiles?.spring && `泉眼 +${Number(tiles.spring)} 颗`].filter(Boolean).join(' · ');
  }
  const rivals={
    attack:['攻势','会抢先冲四。看准它清线的时机借位反击。'],
    guard:['截路','会提前卡住你的三子连线。试着用封锁棋护住缺口。'],
    steady:['稳守','会先估算清线后的借位风险。试着同时铺两条线。']
  };
  const rivalName=state=>rivals[Game.rival(state)]?.[0] || '';
  // Milestone gifts are a floor, not an additional twelve stones.
  const supplyRule='单线移走至少 4 颗黑棋，或一手多线且有黑棋移走，余子不足 12 颗时补至 12 颗。';
  function paceText(state) {
    return '再连五 '+(Game.nextGift(state)-state.clears)+
      (Game.refill(state)?' 次可补至 12':' 次补 '+Game.giftSize(state)+' 颗');
  }
  const giftNote=state=>'第 '+Game.nextGift(state)+' 次连五'+(Game.refill(state)?
    (Game.giftSize(state)?'至少补 '+Game.giftSize(state)+' 颗，':'')+'可补至 12 颗。'+supplyRule:
    '补 '+Game.giftSize(state)+' 颗。');
  function summaryUI(s) {
    const stage = s.drill ? Moments.drills[s.drill].name : s.adventure ? Campaign.stage(s.stage) : levelName(s);
    const detail = s.over ? '查看本局' : s.demo ? '切换试炼' :
      s.adventure ? paceText(s) :
      '第 '+(s.turn+1)+' 手 · 连五 '+s.clears+' 次';
    const clouds=Game.cascade(s) && s.clears>=30;
    $('landscape').classList.toggle('cloud-sea',!!clouds);
    $('runSummary').classList.toggle('cloud-mark',!!clouds);
    const canTopUp=s.adventure && !s.demo && !s.over && Game.refill(s);
    const remaining=canTopUp && Game.nextGift(s)-s.clears;
    const close=remaining===1;
    const caption=close?'下次可补至 12':canTopUp?remaining+' 次后可补至 12':detail;
    $('runSummary').classList.toggle('refill-ready',!!close);
    $('runSummary').innerHTML='<strong>'+stage+(clouds?'·云海':'')+'<i class="inspect"></i></strong><span>'+caption+'</span>';
    $('runSummary').setAttribute('aria-label',stage+(clouds?' · 云海':'')+'，'+detail+'，'+(s.demo?'选择试炼':'查看本局详情'));
    $('score').classList.toggle('long-score',s.score>=1000000);
    const points=$('score').parentElement;
    points.dataset.goal=s.goal?'目标 '+fmt(s.goal):Recap.chase(s)?.label||'';
    points.classList.toggle('ahead',!!s.chase && s.score>s.chase);
  }

  function positionSheet() {
    if(busy) return;
    if(s.demo) return trialMenu();
    const title = s.adventure ? journeyName(s)+' · '+Campaign.stage(s.stage) : levelName(s)+'局';
    const tips = {gold:'金脉 · 基础分 +100',spring:'泉眼 · 多返 1 颗',black:'禁黑',white:'禁白',
      forecast:'白棋预告',borrow:'借位加倍'};
    const keys = Array.from($('legend').children).filter(el=>!el.hidden).map(el=>
      '<span>'+el.firstElementChild.outerHTML+tips[el.dataset.key]+'</span>').join('');
    const facts=[
      s.adventure && '下次补给 · '+giftNote(s),
      s.adventure && Game.decay(s) && '本境每次回收减少 '+Game.decay(s)+' 颗。',
      (s.goal || s.chase) && $('duel').textContent, $('signs').textContent,
      s.adventure && !s.goal && tables.get(rankBoard())?.count && labelOf(rankBoard())+' · '+outlook(rankBoard(),true),
      ...['relay','streak'].map(id=>$(id).textContent)
    ].filter(Boolean);
    modal(title,
      '<div class="position-line">第 '+$('turn').textContent+' 手　连五 '+s.clears+' 次　余 '+s.bag.length+' 颗</div>'+
      (facts.length?'<p>'+facts.join('　')+'</p>':'')+
      '<p>'+[rivalName(s) && '白棋 · '+rivalName(s),SchoolUI.title(s),$('record').textContent].filter(Boolean).join('　')+'</p>'+
      row(action('build',recastPending()?'无尽变招':skillPending()?'继续选诀':'本局棋诀'),action('log','对局手记'),s.adventure?action('route','冒险历程'):'')+
      (keys?'<div class="legend position-keys">'+keys+'</div>':'')+
      '<p class="note">长按滑动预览，松开不落子。</p>'+
      row(action('best','棋手生涯'),action('close','继续下棋',true)),
      {build:showBuild,log:viewLog,route:roadmap,best:()=>careerPanel(),close});
  }

  function gameMenu() {
    if(busy) return;
    const item=(id,key,label)=>'<button data-act="'+id+'">'+icon(key)+label+'</button>';
    modal('弈境 · 血战五子棋',
      '<div class="game-menu">'+
      item('new','new','新一局')+item('run','journal',s.demo?'对局手记':'本局详情')+
      item('tutorial','hint','教学局')+item('trials','attempt','两手试炼')+
      item('rules','book','玩法与设置')+item('mute',isMuted?'silent':'speaker',$('sound').title)+
      item('rank','prize','在线排行')+(!s.demo?item('share','inviteIcon','分享与邀请'):'')+
      (!s.demo?item('career','mountain','棋手生涯'):'')+item('version','spark','v'+Updates.version)+
      '</div>'+
      row(action('close','继续下棋',true)),{
        new:restart,run:s.demo?viewLog:positionSheet,tutorial:tutorialMenu,trials:trialMenu,
        rules,mute:()=>{toggleSound();gameMenu()},rank:()=>leaderboard(),share:shareDialog,
        career:()=>careerPanel(),version:()=>updates(),close
      });
  }

  function stageUI(s) {
    document.body.classList.toggle('journey',!!s.adventure);
    document.body.classList.toggle('teaching',!!s.intro);
    document.body.classList.toggle('drill',!!s.drill);
    $('route').hidden = !s.adventure;
    $('route').disabled = busy;
    if (!s.adventure) return;
    if (s.drill) {
      const info=Moments.drills[s.drill], stage=Math.min(2,drillStep()+1);
      $('route').innerHTML = `<span class="summit">${icon('attempt')}${info.name}</span>
        <span class="progress"><span style="width:${drillStep()*50}%"></span></span>
        <span class="pace">${trialDone()?'已结束':'第 '+stage+' / 2 手'} · 换试炼</span><i class="inspect"></i>`;
      $('route').setAttribute('aria-label',info.name+'，切换试炼');
      $('stageDifficulty').textContent='';
      return;
    }
    const target = Game.nextGift(s);
    let previous = s.stage ? Game.target({...s,stage:s.stage-1}) : 0;
    if(Game.cascade(s) && s.stage===7 && s.clears>=28) previous=28;
    for(const n of [12,18,31]) if(n>previous && n<=s.clears && Game.refill(s,n)) previous=n;
    const gift=Game.refill(s)?'可补至 12':'补 '+Game.giftSize(s)+' 颗';
    const fraction = Math.max(0,Math.min(1,(s.clears-previous)/(target-previous)));
    const decay = Game.decay(s);
    $('route').innerHTML = `<span class="summit">${icon('mountain')}${Campaign.stage(s.stage)}</span>
      <span class="progress"><span style="width:${100*fraction}%"></span></span>
      <span class="pace">${Game.routes(s)&&s.stage>=5?'再连五 '+(target-s.clears)+' 次':s.clears+'/'+target} · ${gift}</span><i class="inspect"></i>`;
    $('route').setAttribute('aria-label',`${Campaign.stage(s.stage)}，连五 ${s.clears} / ${target} 次，${gift}，查看历程`);
    const style=rivalName(s);
    $('stageDifficulty').title=style?'白棋 · '+style+'　'+rivals[Game.rival(s)][1]:'';
    $('stageDifficulty').textContent=(legacyRun()?'旧版':style || '白棋')+' · '+levels[s.level][0]+(decay?'　回收 −'+decay:'');
  }
  // The same journal is available from the mobile position summary.
  function logbook() {
    const last = Turns.describe(s.action);
    const btn = $('logbook');
    btn.disabled = busy;
    btn.dataset.kind = last?.kind || '';
    const chain=last?.kind==='interrupted' ? Moments.chain(historyList()) : 0;
    const words = chain>1 ? '连续阻断 ×'+chain+' · 停手' : last ? last.short : '对局手记';
    btn.innerHTML = icon('journal')+(last?'<span class="log-tag">上一手</span>':'')+'<span></span><i class="inspect"></i>';
    btn.querySelector('span:last-of-type').textContent = words;
    btn.setAttribute('aria-label',last?'上一手 · '+words+'，查看手记':words);
    if (!s.adventure) $('stageDifficulty').replaceChildren();
  }
  function viewLog() {
    if (busy) return;
    const entries=Turns.recent(historyList()), items=Moments.list(historyList());
    const actions={practice:trialMenu,close};
    const best=bestMove(items);
    const rows=entries.map(r=>{
      const hit=items.find(x=>x.turn===r.turn);
      if (hit) actions['turn'+r.turn]=()=>review(items,hit,viewLog);
      const control=hit?`<button data-act="turn${r.turn}" class="review-link" aria-label="回看第 ${r.turn} 手">${icon('journal')}回看</button>`:'';
      return `<li class="${r.kind}"><b>${r.turn}</b><div>${control}<strong>${r.black}</strong><p>${r.detail}</p></div></li>`;
    }).join('');
    const hint = entries.length ? '<p class="note">最近 8 手，坐标按落子时的棋盘记录。</p>' :
      '<p>落子后可以查看白棋的应手。连五后，点「回看」就能重温清线前的棋局。</p>';
    actions.best=()=>review(items,best,viewLog);
    modal('对局手记',bestLink(best)+opponentNote()+hint+'<ol class="journal">'+rows+'</ol>'+
      row(action('practice','两手试炼'),action('close','返回棋局',true)),actions);
  }
  // A legacy save can have a score without the information to reconstruct it.
  // Never label a lower-scoring, reconstructible move as the best of the run.
  function bestMove(items) {
    const top=Moments.best(items);
    return top && top.points >= (s.peak||0) ? top : null;
  }
  function bestLink(m) {
    if(!m) return '';
    const plan=Payout.plan(m.black,m.before);
    const peak=plan && Bloom.focusStep(plan);
    const cause=peak ? peak.label+(peak.kind==='multiply'?' ×':' +')+fmt(peak.value) : m.title;
    return `<button class="peak-link" data-act="best">${icon('spark')}
      <span>本局最佳 <small>第 ${m.turn} 手</small><small>${coord(m.i,m.w)} · ${cause}</small></span>
      <strong>+${fmt(m.points)}</strong><i class="inspect"></i></button>`;
  }
  // Render the pre-clear grid from a read-only branch, never from live board nodes.
  function review(items,m,back) {
    if(!m) return;
    const index=items.indexOf(m), size=unit(m), b=m.black, a=m.score;
    const plane = m.board.map((type,i)=>{
      if(!type) return '';
      const tile=m.terrain?.[i];
      return `<span class="review-stone${i===m.i?' finish':''}" style="${loc(...xy(i,m))};width:${size}%">${stone(type)}${tile?tileIcon(tile):''}</span>`;
    }).join('');
    const paths=m.lines.map(line=>`<path d="M${xy(line[0],m).join(' ')} L${xy(line.at(-1),m).join(' ')}" pathLength="1"/>`).join('');
    const [x,y]=xy(0,m);
    const axes=Array.from({length:m.w},(_,i)=>`<text x="${xy(i,m)[0]}" y="${y-size*.56}">${String.fromCharCode(i+65)}</text>`).join('')+
      Array.from({length:m.h},(_,i)=>`<text x="${x-size*.62}" y="${xy(i*m.w,m)[1]}">${i+1}</text>`).join('');
    const pos=coord(m.i,m.w);
    const base=[b.link && skillName(b.link)+'联动 +'+b.linkBonus,b.pivotBonus && '落地生根 +'+b.pivotBonus,b.lines.length+' 线 '+100*b.lines.length,b.tiles.gold && '金脉 +'+100*b.tiles.gold,
      ...b.effects.filter(k=>Game.bonuses[k]).map(k=>skillName(k)+' +'+Game.bonuses[k])].filter(Boolean);
    const sum=[a.base,a.multiplier>1 && '× '+a.multiplier,a.bonus && '+ '+a.bonus].filter(Boolean).join(' ');
    const factors=[...a.sources.map(x=>b.effects.includes('moon') && x.startsWith('借位')?'揽月'+x:x),b.streakBonus && '连击 +'+b.streakBonus, echoText(b)].filter(Boolean);
    const resources=b.effects.filter(k=>!Game.bonuses[k] && !['storm','moon'].includes(k));
    const extras=[b.tiles.spring && '泉眼 +'+b.tiles.spring+' 颗',m.after.event?.reclaimed && '取回押子 +1 颗',
      ...resources.map(k=>typeof SkillFX==='undefined'?skillName(k):skillName(k)+' '+SkillFX.value(k,b))].filter(Boolean);
    const prev=items[index+1],next=items[index-1];
    const lines=m.lines.map(line=>coord(line[0],m.w)+' 到 '+coord(line.at(-1),m.w)).join('，');
    const token=HighlightLink.encode(historyList(),m.turn);
    const again=()=>review(items,m,back);
    const watch=()=>openShow('personal',true,{before:m.before,move:{black:m.black,state:m.after}},again);
    const share=()=>{
      const url='https://'+Campaign.shareSite(location.origin)+'?highlight='+token;
      modal('分享这一手','<p>打开链接即可回放第 '+m.turn+' 手。链接仅包含复现到这一步的开局和操作，不含昵称及后续走法。</p>'+
        '<input id="highlink" readonly aria-label="回放链接"><p class="note" id="copied" role="status">只看回放，不影响对方存档。</p>'+
        row(action('back','返回回看'),action('copy','复制回放链接',true)),{back:again,copy:async()=>{
          const input=$('highlink'), note=$('copied');
          try {await navigator.clipboard.writeText(url); note.textContent='回放链接已复制。'}
          catch {input.focus();input.select();note.textContent='已选中链接，可手动复制。'}
        }});
      $('highlink').value=url;
    };
    modal('第 '+m.turn+' 手 · '+m.title,`<div class="review-total"><span>${names[b.type]} ${pos} · 回收 ${b.returned} 颗</span><b>+${fmt(m.points)}</b></div>
      <div class="review-board" role="img" aria-label="${m.w} 列 ${m.h} 行，${lines}，落子 ${pos}">
        <div class="review-grid" style="inset:${y}% ${x}%;background-size:${100/(m.w-1)}% ${100/(m.h-1)}%"></div>
        ${plane}<svg viewBox="0 0 100 100">${axes}${paths}<circle cx="${xy(m.i,m)[0]}" cy="${xy(m.i,m)[1]}" r="${size*.48}"/></svg>
      </div>
      <div class="review-math"><span>${base.join(' · ')}</span>
      ${factors.length?' <span>'+factors.join(' · ')+'</span>':''}
      ${extras.length?'<span>'+extras.join(' · ')+'</span>':''}
      <strong>${sum} = ${fmt(m.points)} 分</strong></div>`+
      row(action('watch','播放这一手',true),token?action('highlight','分享回放'):'')+
      row(prev?action('prev','上一手连五'):'',action('back','返回'),next?action('next','下一手连五'):''),
      {back,watch,highlight:share,prev:()=>review(items,prev,back),next:()=>review(items,next,back)});
  }
  function nextGoal() {
    const n = s.clears+1;
    const piece = Game.infusion(s,n);
    const stop=Recap.nextStop(s);
    const picks=Game.milestonesFor(s);
    const draft=!s.demo && picks.includes(n) && s.skills.length<picks.length;
    if(Game.refill(s,n)) return '下次连五可补至 12 颗'+(draft?'，还能选诀。':'，预览可看补给。');
    if (n===28 && stop) return stop+'。';
    if (draft && piece) return '下次连五选诀，普通棋可转为'+names[piece]+'。';
    if (piece) return '下次连五'+(Game.nextGift(s)===n?'补 '+Game.giftSize(s)+' 颗，':'')+'可将一颗普通棋转为'+names[piece]+'。';
    if (draft && n===Game.nextGift(s)) return '下次连五补 '+Game.giftSize(s)+' 颗，还能选诀。';
    if (n === Game.nextGift(s)) return `再连五 1 次，补 ${Game.giftSize(s)} 颗${n===6 || n===10?'并自动扩盘':''}。`;
    if (draft) return SchoolUI.nextPick(s);
    if (n===2 || n===4) return '下次连五可改造棋子或扩张棋盘。';
    if (own('patience') && s.dry>=6) return '厚积薄发已就绪，下一次连五额外补给。';
    if (own('storm') && s.bag.length<=8) return '破釜已生效，连五得分翻倍。';
    if(stop) return stop+'。';
    return `再连五 ${Game.target(s)-s.clears} 次，进入${Campaign.stage(s.stage+1)}。`;
  }
  function skyName(state) {
    return state.omen && Omens.names[state.omen.kind]+(Omens.endless(state)?' · 本境有效':' · 6 手');
  }
  function displayBonus(state) {
    const e = state.event;
    const gift=(e?.advance||0)+(e?.stage||0)+(e?.reserve||0);
    return [gift && (e.stage?'过境':'补给')+' +'+gift+' 颗',(e?.stage || e?.omenRefresh) && skyName(state),e?.anchor && '永恒棋 +1',e?.land && '开源 +'+Number(e.land)+' 颗',
      infusionName(state) && '转为'+infusionName(state),e?.revive && '绝处逢生 +'+Number(e.revive)+' 颗',e?.edge && `扩盘 ${state.w}×${state.h}`].filter(Boolean).join(' · ');
  }
  async function celebrate(state, beforeExpand, manual=false, black=null) {
    const e=state.event;
    if ((!e?.stage && !e?.advance && !e?.reserve && !e?.revive && !manual) || typeof Realms==='undefined') return;
    const from=beforeExpand || s;
    const info=Realms.plan(from,state,manual);
    const name=manual ? info.edgeText : e.reserve && !e.stage ? '金乌再起' : e.advance ? '余势未尽' : e.stage ? '进入'+Campaign.stage(state.stage) : '绝处逢生';
    // The milestone anchor is a separate reward. Show the ordinary supply
    // once, exactly as previewed, even when white spends a stone afterwards.
    const count=(!manual && black?.gift && !e.land) ? black.gift : info.count;
    const title=name+(count?' · 补给 +'+count+' 颗':'');
    const omen=skyName(state);
    let detail=info.edgeText || (info.last?'末子连五 · 星河初开':omen) ||
      (infusionName(state)?'普通棋转为'+infusionName(state):'余子 '+state.bag.length+' 颗');
    if(manual) detail=e.prepared==='lock'?'一颗普通棋转为封锁棋。':'新边可接长原有棋形。';
    else if(e.advance) detail=state.clears===28?'再连五 2 次，见云海':
      (e.omenRefresh && omen || '再连五 4 次，突破下一境');
    else if(e.reserve && !e.stage) detail='余子 '+state.bag.length+' 颗 · 继续布局';
    else if(e.anchor) detail='获永恒棋 · 放在交点可精准回锋';
    const cue=lineNotice(state);
    const gain=state.receipt?.turn===state.turn && state.receipt.points;
    const settled=e.stage && gain ? Campaign.stage(state.stage)+' · +'+fmt(gain)+' · 补 '+count+' 颗' : title;
    if(!manual) lastNotice=[settled,cue || (e.anchor || e.advance ? detail : omen || detail),'mountain',!!cue || !!e.advance || !!e.omenRefresh];
    phase(title,detail,manual?'expand':'mountain');
    if(!manual && (e.stage || e.advance || e.reserve)) {
      if(e.stage) syncStageMusic(state);
      summaryUI(state);
      stageUI(state);
    }
    drawGrid(state);
    paint({...state,threat:null},null,true);
    paintHand(state,0,liveSpirit(state));
    if(e.revive && !manual) skillCue({event:{revive:e.revive},state});
    try {
      await Realms.cross({before:from,after:state,manual,unit,stockUI,reduced:reduce.matches,quick,black});
    } catch(err){console.warn('Crossing skipped',err)}
  }
  const liveSpirit=state=>state.adventure && state.rulesVersion>=22 && !state.intro &&
    (!state.demo || state.drill==='spirit') && !state.spirit?.spent ? state.spirit : null;
  const soulName=mark=>Spirit.forms[mark?.form]?.name||'灵棋';
  const soulClass=mark=>mark?' soul '+(mark.form||'seed'):'';
  const echoText=b=>[b.spiritHit?.awake && Object.hasOwn(Spirit.forms,b.spiritHit.form) &&
    '灵棋觉醒 · '+soulName(b.spiritHit),...Payout.extras(b).map(e=>e.label+' +'+e.value)].filter(Boolean).join(' · ');
  function signs(state) {
    const cue=PathUI.riskCue(state);
    const el=$('signs');
    el.classList.toggle('oath-live',!!cue);
    el.textContent=cue;
    el.hidden=!cue;
  }
  function currentSigns() {
    const m=liveSpirit(s),o=s.omen;
    const cards=[];
    for (const t of [s.trace,s.secondTrace].filter(Boolean)) {
      const factor=t.empowered?2:1;
      const duration=Schools.master(s)==='star'?(t===s.secondTrace?'上道金痕':'最新金痕'):'还剩 '+t.left+' 手';
      cards.push([(t.empowered?'星落回锋':'回锋')+' · '+duration,'换方向连五穿过金痕 +'+factor*Math.min(300,Math.floor(t.points/2))+
        ' 分。收尾正落在交点改为 +'+factor*Math.min(500,t.points)+' 分。']);
    }
    if(Game.tideReady(s)) cards.push(['逐浪初潮','下次连五可反击 +180，借位成功则正常发动绝学。']);
    if(s.wave) cards.push(['逐浪已就绪','下次连五可触发逐浪和回春联动。借位倍率仍须落在白棋腾出的点。']);
    if(s.pendingLock) cards.push(['镇岳已就绪','下次连五至少二连。']);
    if(o) cards.push([Omens.names[o.kind]+(Omens.endless(s)?' · 本境有效':' · 还剩 '+o.left+' 手'),Omens.describe(o)+
      (o.marks.length?'位置 '+o.marks.map(i=>coord(i)).join('、')+'。':'等待白棋清线。')]);
    if(m) cards.push([soulName(m)+(m.i!=null?' · '+coord(m.i):m.slot<3?' · 第 '+(m.slot+1)+' 颗手棋':' · 棋袋中'),
      m.form?Spirit.forms[m.form].description:'让青环棋参与连五。借位觉醒月魂，其次有翻倍棋觉醒赤焰，其他情况觉醒惊雷。灵印随后回到棋袋。']);
    return PathUI.details(s)+cards.map(([title,detail])=>'<div class="sign-info"><strong>'+title+'</strong><p>'+detail+'</p></div>').join('');
  }
  function pairing(id) {
    return s.adventure && s.rulesVersion>=21 && Arts.pairs.find(p=>p.skills.includes(id) && p.skills.every(k=>k===id || own(k)));
  }
  const pairBonus=p=>Game.growth(s)?({
    evergreen:'回收的普通棋中一颗变留场棋。',starfall:'这道金痕的回锋加分翻倍。',
    wager:'若同时发动贪狼，贪狼升至 ×4。',reversal:'回收的普通棋中一颗变封锁棋。'
  })[p.id]:'';
  function duetBook() {
    const rows=Arts.pairs.map(p=>{
      const ready=s.rulesVersion>=21 && p.skills.every(own), found=duetsSeen.has(p.id);
      const times=Number(s.triggers?.[p.id])||0;
      return '<div class="sign-info"><strong>'+(found?'◆ ':'◇ ')+p.name+' · +'+p.bonus+
        (times?'　已触发 '+times+' 次':ready?'　已配齐':'')+'</strong><p>'+p.skills.map(skillName).join(' ＋ ')+
        '。'+p.description+pairBonus(p)+'</p></div>';
    }).join('');
    return '<details><summary>合鸣图鉴 · '+duetsSeen.size+' / '+Arts.pairs.length+'</summary>'+
      '<p class="note">实战触发后点亮。加分在倍率之后结算。</p>'+rows+'</details>';
  }
  function recordTurn(state, black) {
    if (state.intro) return;
    // Persist the single last-move receipt so reopening the result never
    // writes twice or loses an achievement during an animation.
    if (state.over) {
      state.landmark = career.finish(state);
      if(state.adventure) {
        state.finishId=finishId();
        newSets.set(state,wardrobe.record(state));
      }
    }
    const id = Campaign.recordId(state);
    readHigh(id);
    records[id] = Math.max(high(state),state.score);
    save(recordKey(id),records[id]);
    if (!state.adventure) return;
    readProgress();
    const newly = Campaign.unlocked(progress,state.clears);
    progress = Math.max(progress,state.clears);
    save('progress',progress);
    state.unlocks = newly;
    if (!black.points) return;
    if(black.duets?.length) {
      for(const id of black.duets) duetsSeen.add(id);
      save('duets',[...duetsSeen]);
    }
    const hit = findCombos(black);
    for (const id of hit) discoveries.add(id);
    if (hit.length) save('combos',[...discoveries]);
  }
  function collection() {
    const list = Object.entries(combos).map(([id,[name,goal]]) =>
      `<li class="${discoveries.has(id)?'earned':''}">${icon('prize')}<b>${name}</b>${goal}</li>`).join('');
    return `<details><summary>冒险成就 · ${discoveries.size} / ${Object.keys(combos).length}</summary><ul class="trophies">${list}</ul></details>`+duetBook();
  }
  function celebrationText() {
    return [s.unlocks?.length && `解锁棋袋 · ${s.unlocks.filter(n=>Object.values(Campaign.starters).some(t=>t.name===n)).join('、')}`,
      displayBonus(s)].filter(Boolean).map(t=>`<p class="unlock">${t}</p>`).join('');
  }
  // Keep the last gain visible while the player is choosing a reward,
  // even if the animation was shortened or the game was reloaded.
  function rewardReceipt() {
    const r = s.receipt;
    if (!r || r.turn!==s.turn || !Number.isSafeInteger(r.points) || !Number.isInteger(r.i) ||
        !Number.isInteger(r.w) || r.w<7 || r.w>9 || r.i<0 || r.i>=9*r.w) return '';
    const label = [coord(r.i,r.w),r.healGain===1 ? creditedSkill('heal',r) : s.streak>1 && Number(s.streak)+' 连击',
      '回收 '+Number(r.returned)+' 颗'].filter(Boolean).join(' · ');
    const more=[s.event?.reclaimed && '取回押子 +1 颗',s.event?.expired && '奇遇未成，押子已失'].filter(Boolean).join(' · ');
    return `<div class="gain"><span>${label}</span><strong>+${fmt(r.points)} 分</strong></div>`+
      (more?'<p class="unlock">'+more+'</p>':'');
  }

  const updatedRun = () => s.adventure && s.rulesVersion>=2;
  const branches = () => s.adventure && s.rulesVersion>=16 && !s.demo;
  const oldEconomy = () => !s.demo && s.adventure && s.rulesVersion!==Game.rulesVersion;
  const infusionName = state => Object.hasOwn(powers,state.event?.infused) ? names[state.event.infused] : '';
  function supplyPlan() {
    if (!updatedRun() || s.demo) return '';
    const n=Math.max(6,2*Math.ceil((s.clears+1)/2));
    const next=Game.infusion(s,n);
    const focus=branches() ? s.upgrades[1]==='temp' ? '落地生根 · 留场棋参与连五，每手加 90 基础分。' :
      s.upgrades[1]==='edge' ? '开疆拓土 · 改造当手可转化一颗封锁棋。' :
      s.upgrades[1]==='gold' ? '点石成金 · 两次补给都转化翻倍棋。' : '' : '';
    const branch=s.upgrades.length<2 ? '第 4 次连五时的改造决定另一种棋。点石成金、布金脉和引泉眼对应翻倍棋，落地生根对应留场棋，扩盘对应封锁棋。' :
      '本局第 8、12、16…次转成'+names[Game.infusion(s,8)]+'。';
    return (focus?'<p><strong>'+focus+'</strong></p>':'')+'<p><strong>棋袋改造</strong>　从第 6 次连五起，每两次连五就转化一颗普通棋。第 6、10、14…次转成翻倍棋。'+branch+
      ' 优先改造手牌后的第一颗普通棋，没有普通棋则跳过。下次在第 '+n+' 次转成'+names[next]+'。</p>';
  }
  const known = id => allSkills.includes(id);
  const own = id => s.skills?.includes(id);
  const skillPending = () => s.reward && Game.offers(s).length>0;
  const fuseReady = () => !s.demo && !s.fused && !s.over && !s.reward && s.bag.slice(0,3).filter(t=>t==='normal').length>=2;
  const recastPending = () => Game.growth(s) && s.reward && s.clears===21;
  const greedRate = () => Game.growth(s) && own('storm') && s.bag.length<=3 ? 4 : 3;
  const rewardName = () => recastPending() ? '无尽变招' : skillPending() ? '继续选诀' : '选择改造';
  const creditedSkill = (id,p) => id==='heal' && p.healGain!=null && typeof SkillFX!=='undefined'
    ? skillName(id)+' '+SkillFX.value(id,p) : skillName(id);
  const combo = p => p.effects.map(id=>creditedSkill(id,p)).join(' · ');
  function rewardsText(p) {
    return [Payout.boons(p).some(e=>e.tag==='risk') && '取回押子 +1 颗',p.linkBonus===150 && known(p.link) && skillName(p.link)+'联动 +150',p.pivotBonus===90 && '生根 +90',gains(p.tiles)].filter(Boolean).join(' · ');
  }
  // Keep the complete ledger in the turn review and under the skill bar.
  function keyGains(p) {
    const school=Payout.school(p);
    const highlights=[
      p.goldFactor===3 && '双金 ×3',p.greedFactor===4 && '贪狼 ×4',
      p.traceHit?.anchor && '永恒回锋 +'+p.traceBonus,!p.traceHit?.anchor && p.secondHit && p.traceHit && '双痕 +'+p.traceBonus,p.starfall && '星落回锋',
      p.tideBonus && '逐浪初潮 +180',p.relayBonus && '传势 +'+p.relayBonus,p.gold && p.goldFactor!==3 && '翻倍棋',p.borrowFactor>1 && '借位 ×'+p.borrowFactor,
      p.healGain!=null && creditedSkill('heal',p),school?.label,p.lines.length>1 && p.lines.length+' 线',
      p.effects.includes('storm') && '破釜',p.effects.includes('greed') && p.greedFactor!==4 && '贪狼',
      p.tiles.gold>0 && '金脉',p.effects.includes('echo') && '留子',p.streakBonus && p.streak+' 连击'
    ].filter(Boolean);
    if(!highlights.length) highlights.push(Payout.extras(p)[0]?.label || p.effects.map(skillName)[0] || '五子连珠');
    return highlights.slice(0,3).join(' · ');
  }
  function breakdown(p) {
    const lineScore = (p.count ?? p.lines.length) * 100;
    const base = p.flat ? `(${lineScore} + ${p.flat})` : String(lineScore);
    return [base, p.gold && (p.goldFactor===3?'×3 双金':'×2 翻倍'), p.borrowFactor > 1 && '×'+p.borrowFactor+' 借位',p.effects.includes('storm') && '×2 破釜',p.effects.includes('greed') && '×'+(p.greedFactor||2)+' 贪狼', p.streakBonus && '+ '+Number(p.streakBonus)+' 连击',echoText(p)].filter(Boolean).join(' ');
  }
  function describeSkill(id,detail=false) {
    if (Game.growth(s) && id==='spring') return codex[id][1]+' 配合生生不息，回收衰减后发动时多回收 1 颗。';
    if (id==='greed' && Game.routes(s)) return '每境一次，少回收 1 颗，本手倍率 ×3。默认开启，点下方的贪狼可跳过下一次发动。过境恢复，不累积。'+(Game.growth(s)?' 配合破釜，余子不超过 3 颗时升至 ×4。':'');
    if (id==='heal' && Game.renewal(s)) {
      const rule='首次回收多 1 颗。落子前余子不超过 8 颗时，每次都多收 1 颗。';
      if (!detail) return rule;
      const status=own(id) && !s.over ? (Game.healReady(s)?'当前可触发。':'首次加成已用。') : '';
      return rule+status+'移走至少 2 颗黑棋才能触发，每手只加一次。回收衰减后，春回发动时再多返 1 颗。';
    }
    if (updatedRun() && id==='heal') {
      const used=!!s.triggers?.heal;
      if(!detail) return '移走的黑棋按 75% 回收。'+(used?'移走 5 颗返 3。':'首次触发时，移走 5 颗返 4。');
      return '基础回收从 60% 提至 75%，向下取整。只算实际移走的黑棋。移走 4 颗返 3，6 颗返 4，都多 1 颗。'+
        (used?'首次加成已用，移走 5 颗返 3。':'首次触发时，移走 5 颗返 4，之后返 3。')+
        (Game.growth(s)?'回收衰减后，春回发动时再多返 1 颗。':'');
    }
    if (updatedRun() && id==='cross') return '单线连击多回收 1 颗，多线连五多回收 3 颗。两者取高。';
    if (id==='patience') return codex[id][1]+` 已积 ${Math.min(6,s.dry)} / 6 手。`;
    if (id==='revive' && s.revived) return '本局已经触发，补回了 4 颗。';
    if(id==='storm') return `余子 ≤ 8 时连五 ×2，目前 ${s.bag.length} 颗。`;
    return codex[id][1];
  }
  function slotGlow(activated) {
    for (const el of $('inscriptions').querySelectorAll('[data-ability]'))
      el.classList.toggle('triggered',activated.includes(el.dataset.ability));
  }
  // Hints belong to this position only, never to the saved game.
  const requested = new WeakSet(), followUp = new WeakMap();
  const learner = () => coach && !progress && s.adventure && !s.demo && !s.daily &&
    !s.goal && !s.clears && s.turn<3 && !s.over;
  function routeHint() {
    if(!coach || busy || !s.adventure || s.demo || s.over || s.reward) return null;
    return followUp.get(s) || inspect(s).escape;
  }
  function escapeText(h) {
    const end=coord(h.ends[0]);
    return h.kind==='fork' ? '白棋只能挡一头，下一手看 '+h.ends.slice(0,2).map(i=>coord(i)).join(' 或 ')+'。' :
      h.kind==='borrow' ? '让白棋在 '+coord(s.threat)+' 清线，下一手借位补 '+end+'。' :
      h.kind==='forecast' ? '白棋将去 '+coord(s.threat)+' 清线，下一手补 '+end+'。' :
      h.kind==='stop' ? '打断预告，白棋停手。下一手补 '+end+'。' :
      '白棋无法占住 '+end+'，下一手在那里连五。';
  }
  function routeStatus(h) {
    const risk=Paths.risks.find(r=>r.id===h.risk);
    if(h.finish) {
      const p=Game.preview(s,h.i,h.slot);
      const reward=risk ? '完成'+risk.name+'，取回押子' :
        p.borrowFactor>1 ? '借位 ×'+p.borrowFactor : '回收 '+p.returned+' 颗';
      return phase('收尾 · 第 '+(h.slot+1)+' 颗下 '+coord(h.i),reward+'，得 '+fmt(p.points)+' 分。','spark');
    }
    const hand=liveSpirit(s)?.slot===h.slot && h.type==='normal' ? soulName(s.spirit) : names[h.type];
    const move=h.fuse?'先炼封锁棋 −1 · ':hand+' · ';
    return phase((risk?risk.name+' · ':'')+move+coord(h.i),escapeText(h),'hint');
  }
  const crafts=new WeakMap();
  function lockFinish() {
    if(!coach || !fuseReady() || !own('cross') || !own('seal') || !(s.rulesVersion>=21) || s.bag.slice(0,3).includes('lock')) return null;
    if(!crafts.has(s)) {
      const next=Game.fuse(s,'lock');
      const i=next.board.findIndex((_,i)=>Game.preview(next,i,0)?.duets?.includes('reversal'));
      crafts.set(s,i<0?null:coord(i));
    }
    return crafts.get(s);
  }
  function loadout() {
    const skills = s.skills || [];
    signs(s);
    const trainingSkills=s.drill && s.skills?.length;
    $('build').hidden = s.demo && !trainingSkills;
    $('invite').disabled=busy || s.demo;
    $('build').disabled = busy;
    const label=trainingSkills?'查看试炼棋诀':'本局棋诀与得分明细';
    $('build').querySelector('.build-label').innerHTML=SchoolUI.badge(s);
    $('build').setAttribute('aria-label',label+(SchoolUI.title(s)?'，'+SchoolUI.title(s):'')+($('signs').hidden?'':'，'+$('signs').textContent));
    $('build').classList.toggle('await',skillPending());
    $('inscriptions').classList.toggle('compact',skills.length+Number(!!s.path?.legend)>3);
    $('inscriptions').innerHTML = skills.length ?
      skills.map(id => `<span class="charm" data-ability="${id}" title="${skillName(id)}">${sigil(id)}<span>${skillName(id)}</span></span>`).join('') :
      `<span class="empty-skill">${skillPending() ? '现在可选' : s.clears ? '本局暂未习得' : '首次连五后，三选一'}</span>`;
    if(s.path?.legend) $('inscriptions').insertAdjacentHTML('afterbegin',PathUI.charm(s));
    $('fuse').hidden = s.demo && !s.lockTrial && !s.drill;
    if (s.drill) {
      const label=trialDone()?'再试一次':showHints?'收起提示':'看提示';
      $('fuse').innerHTML=icon(trialDone()?'new':'hint')+label;
      $('fuse').setAttribute('aria-label',label);
      $('fuse').title=label;
      $('fuse').disabled=busy;
      $('fuse').classList.remove('ready');
    } else if (s.lockTrial) {
      $('fuse').innerHTML=icon('new')+'换种下法';
      $('fuse').setAttribute('aria-label','换种下法');
      $('fuse').title='重置试炼并更换棋子';
      $('fuse').disabled=busy;
      $('fuse').classList.remove('ready');
    } else {
      $('fuse').innerHTML=icon('fusion')+'炼棋';
      $('fuse').disabled = busy || !!s.over || s.reward;
      $('fuse').classList.toggle('ready',fuseReady());
      $('fuse').title = fuseReady() ? '两颗普通棋合成一颗特殊棋' : s.fused ? '下次连五后恢复' : '需手中有两颗普通棋';
      $('fuse').setAttribute('aria-label','炼棋，'+$('fuse').title);
    }
    const hint=routeHint(), show=hint && requested.has(s), end=finishPlan();
    $('training').classList.toggle('closing',!!end);
    $('training').title=end ? '代下剩余 '+end.length+' 手，保留棋谱，可悔棋' : '';
    $('training').classList.toggle('highlight',s.reward || s.demo || !!parked || !!hint || !!end || learner());
    $('training').querySelector('span').textContent = s.reward ? rewardName() : s.demo || parked ? '返回棋局' :
      end ? '快速收官' : hint ? (show?'收起提示':'破局提示') : learner() ? '教学局' : s.adventure ? '冒险历程' : '借位试炼';
    // Only actionable prompts claim the right-hand shortcut on a phone.
    // The full build is always a tap away in the position summary.
    const prompt = !!(s.reward || s.demo || parked || end || hint || learner());
    $('training').classList.toggle('context-action',prompt);
    $('pocketBuild').hidden=prompt || !skills.length && !s.path?.legend;
    $('pocketBuild').textContent='棋诀 '+(skills.length + Number(!!s.path?.legend));
    $('pocketBuild').disabled=busy;
  }


  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const wait = ms => new Promise(resolve => setTimeout(resolve, reduce.matches ? Math.min(30, ms) : quick ? Math.round(ms/2) : ms));
  const load = (key, fallback) => {
    try {return JSON.parse(localStorage.getItem('yijing.v1.' + key)) ?? fallback} catch {return fallback}
  };
  function save(key, value) {
    try {localStorage.setItem('yijing.v1.' + key, JSON.stringify(value));return true} catch {return false}
  }
  const career = Journey.create(load,save);
  const wardrobe=Wardrobe.create(load,save);
  const newSets=new WeakMap();
  const levels = {
    casual: ['休闲', '白棋偏好进攻，也会防你从两头连五。'],
    standard: ['标准', '白棋会提前拆解交叉进攻，冲四前先判断你能否抢先连五。'],
    expert: ['高手', '白棋还会推演清线后的棋形，防你借位反击、做活四或同时威胁两条线。']
  };
  const standardOpening = state => !state.adventure || state.rulesVersion>=27;
  const levelName = state => state.demo ? '试炼' : state.intro ? '教学' : state.adventure ? state.daily ? '每日' : '冒险' : levels[state.level][0];
  const recordKey = level => level === 'casual' ? 'record' : 'record.' + level;
  const records = Object.fromEntries(Game.levels.map(id => [id, Number(load(recordKey(id),0)) || 0]));
  let progress = 0;
  const discoveries = new Set(), duetsSeen = new Set();
  // A challenge can open in a second tab. Merge milestones before writing.
  function readProgress() {
    progress = Math.max(progress,Number(load('progress',0)) || 0);
    const found = load('combos',[]), seen=load('duets',[]);
    if(Array.isArray(seen)) for(const p of Arts.pairs) if(seen.includes(p.id)) duetsSeen.add(p.id);
    if (Array.isArray(found)) for (const id of found) if (Object.hasOwn(combos,id)) discoveries.add(id);
  }
  readProgress();
  function readHigh(id) {records[id] = Math.max(Number(load(recordKey(id),0))||0,records[id]||0)}
  readHigh('adventure');
  readHigh(Campaign.recordId(Campaign.daily()));
  const preferred = load('level','standard');
  let preference = Game.levels.includes(preferred) ? preferred : 'standard';

  function intro() {
    // Keep the four scripted replies and the lock drill on their original AI.
    let start = Game.create(14793, 'casual', 3);
    for (const [i, slot] of [[24,1],[18,0],[30,0],[12,0]]) start = Game.play(start, i, slot).state;
    start.intro = true;
    return start;
  }
  function validSigns(state) {
    const {trace:t,spirit:m,omen:o}=state;
    const index=i=>Number.isInteger(i) && i>=0 && i<state.board.length;
    const points=a=>Array.isArray(a) && a.every(index);
    const count=(n,max)=>Number.isSafeInteger(n) && n>=1 && n<=max;
    const traceOk=mark=>!mark || count(mark.left,4) && count(mark.points,1e8) && Array.isArray(mark.lines) &&
      mark.lines.length<=4 && mark.lines.every(a=>points(a) && a.length>=5);
    return Game.validLineRun(state) && traceOk(t) && traceOk(state.secondTrace) && (!state.spentWood || points(state.spentWood)) &&
      (!state.echoes || points(state.echoes)) &&
      (!o || Object.hasOwn(Omens.names,o.kind) && count(o.left,Omens.endless(state)?999:6) && points(o.marks) && (!o.fresh || points(o.fresh))) &&
      (!m || (m.i==null || index(m.i)) && (m.slot==null || Number.isInteger(m.slot) && m.slot>=0) &&
        (m.form==null || Object.hasOwn(Spirit.forms,m.form)));
  }
  function valid(state) {
    return state && !state.demo && !state.drill && !state.lockTrial && [state.w,state.h].every(n => Number.isInteger(n) && n >= 7 && n <= 9)
      && (!state.goal || (Number.isSafeInteger(state.goal) && state.goal>0 && state.goal<1e8))
      && Number.isInteger(state.turn) && Number.isInteger(state.score) && Number.isInteger(state.seed)
      && Array.isArray(state.bag) && state.bag.every(t => Object.hasOwn(powers,t))
      && Array.isArray(state.board) && state.board.length === state.w * state.h && validSigns(state) && Paths.valid(state) && Schools.valid(state)
      && state.board.every(t => t === null || Object.hasOwn(names,t))
      && Array.isArray(state.bans) && state.bans.length === state.board.length
      && Array.isArray(state.borrow) && Array.isArray(state.upgrades)
      && Number.isInteger(state.clears) && Number.isInteger(state.lines)
      && (!state.adventure || (Number.isSafeInteger(state.stage) && state.stage>=0 && Object.hasOwn(Campaign.starters,state.starter)
        && Array.isArray(state.terrain) && state.terrain.length===state.board.length
        && state.terrain.every(t=>t===null || t==='gold' || t==='spring') && Array.isArray(state.skills)
        && (!state.daily || Campaign.isDay(state.daily)) && (!state.unlocks || Array.isArray(state.unlocks))))
      && (!state.skills || (Array.isArray(state.skills) && state.skills.every(known)));
  }
  let states = load('history', []);
  if (!Array.isArray(states) || !states.length || !states.every(valid)) {
    states = [Game.adventure()];
    if (load('history', null) === null) save('history',states);
  }
  // A v0.1 continuation retains the board, high score, and undo history.
  // Compute its best move, but don't invent skill choices or retroactive gains.
  let runningPeak = 0;
  states.forEach((state,i) => {
    const gain = state.score - (states[i-1]?.score ?? 0);
    runningPeak = Math.max(runningPeak,gain);
    state.peak = runningPeak;
    // Even a zero-move save keeps its original opponent, including after undo.
    if (!Game.levels.includes(state.level)) state.level = 'casual';
    state.skills ??= [];
    state.triggers ??= {};
    state.fusions ??= 0;
    state.fused ??= false;
  });
  let s = states.at(-1), trialHistory = [], slot = 0, busy = false, mode = '', isMuted = load('mute',false);
  const oldOpponent = () => !s.demo && !s.intro && s.aiVersion!==Game.aiVersion;
  const legacyRun = () => oldEconomy() || oldOpponent();
  const opponentNote = () => oldEconomy() ?
    '<p class="note">本局沿用旧版'+(oldOpponent()?'白棋和':'')+'规则，成绩仅保存在本机。点「同局重试」可体验新规则。</p>' : oldOpponent() ?
    '<p class="note">本局沿用旧版白棋。「同局重试」会从头挑战新版白棋。'+
    (s.adventure?'棋谱可按新版复盘时才能登榜。':'')+'</p>' : '';
  let shapeNotice = null, lastNotice = null, hover = null, focusAt = 24, activePointer = null;
  let quick = load('quick', false) === true, confirmMove = load('confirmMove', false) === true;
  let pendingAt = null, coach = load('coach',true)!==false;
  document.body.classList.toggle('quick',quick);
  const historyList = () => s.demo ? trialHistory : states;
  // Tutorial play needs a full history (including rewards and fusion), but
  // only a real run owns the save slot. A drill can also nest inside it.
  let parked=null;
  const persist = () => { if (!s.demo && !parked) save('history', states); };
  const isOpening = () => s.turn === 4 && s.intro;
  let showHints=true;
  const drillStep = () => s.turn-(Moments.drills[s.drill]?.start??4);
  const trialDone = () => s.demo && (s.drill ? drillStep()>=2 : s.turn >= (s.lockTrial ? 7 : 16));
  const initialSlot = () => s.drill==='school' && !drillStep()?2:
    (['trace','harmony'].includes(s.drill) && !drillStep()) || isOpening() || (s.lockTrial && s.turn===5 && s.tryLock) ? 1 : 0;
  // Only the guided B6 line guarantees a lock in the middle and two white exits.
  // Players may spend that lock on the first five or use fusion instead.
  const lockStep = state => (state?.intro || state?.lockTrial) && state.turn===5 && !state.reward &&
    !state.fused && state.threat===1 && state.bag[1]==='lock';
  let comparedLesson = null;
  const lessonTarget = () => s.bag[slot]==='lock' ? 0 : s.lockTrial || comparedLesson===s ? 1 : null;
  const lessonResult = () => (s.intro || s.lockTrial) && s.turn===6 && !s.reward && lockStep(historyList().at(-2));
  const isTarget = i => s.drill ? showHints && i===drillTarget() : lockStep(s) ? i===lessonTarget() : isOpening() ? i === 36 : s.demo ? (s.turn === 14 ? i === 17 : s.turn===15 && i === 24 && s.borrow.includes(i)) : false;
  readHigh(Campaign.recordId(s));
  slot = initialSlot();
  const board = $('board'), rays = $('rays'), dlg = $('dialog');
  const defaults = {music:50,effects:80};
  const volume = {...defaults};
  for (const key of Object.keys(volume)) {
    const value = load(key+'Volume',defaults[key]);
    if (Number.isInteger(value) && value>=0 && value<=100) volume[key]=value;
  }
  function sound() {
    const silent = isMuted || !(volume.music || volume.effects);
    $('sound').innerHTML = icon(silent ? 'silent' : 'speaker');
    $('sound').title = silent ? '开启声音' : '全部静音';
    $('sound').setAttribute('aria-label',$('sound').title);
  }
  function toggleSound() {
    if (!volume.music && !volume.effects) {
      Object.assign(volume,defaults);
      for (const key of Object.keys(volume)) save(key+'Volume',volume[key]);
      Sfx.levels(volume.music,volume.effects);
      isMuted=false;
    } else isMuted=!isMuted;
    save('mute',isMuted);
    Sfx.set(!isMuted);
    sound();
    if (!isMuted) {Sfx.unlock();Sfx.play('pick')}
  }
  const musicStage = state => state.adventure ? state.stage : 0;
  function syncStageMusic(state) {
    const advance=!!state.adventure && !state.demo && !state.intro && !state.over;
    Sfx.setStage(musicStage(state),advance);
  }
  function mixer() {
    const row = (key,name) => `<label for="${key}Volume">${name}
      <input id="${key}Volume" aria-label="${name}音量" type="range" min="0" max="100" step="1" value="${volume[key]}">
      <output for="${key}Volume">${volume[key]}%</output></label>`;
    return `<section class="mixer" aria-label="声音设置">
      <div><span>${Soundtrack.forStage(musicStage(s)).title} · 8-bit 音效</span><button id="muteAll"></button></div>
      ${row('music','音乐')}${row('effects','音效')}</section>`;
  }
  function bindMixer() {
    function refresh() {
      $('muteAll').textContent=$('sound').title;
      for (const key of Object.keys(volume)) {
        const slider=$(key+'Volume');
        slider.value=volume[key];
        slider.nextElementSibling.value=volume[key]+'%';
        slider.setAttribute('aria-valuetext',volume[key]+'%');
      }
    }
    refresh();
    $('muteAll').onclick=()=>{toggleSound();refresh()};
    for (const key of Object.keys(volume)) {
      const slider=$(key+'Volume');
      slider.oninput=()=>{
        volume[key]=slider.valueAsNumber;
        save(key+'Volume',volume[key]);
        Sfx.levels(volume.music,volume.effects);
        Sfx.unlock();
        sound();refresh();
      };
      if (key==='effects') slider.onchange=()=>Sfx.play('black');
    }
  }
  function phase(title, info, symbol = 'black', danger = false, timed = false) {
    // A move preview, lesson, or explicit instruction always owns both lines.
    $('tactics').hidden = !(timed && !busy && !s.demo && !s.reward && hover===null &&
      (!$('streak').hidden || !$('relay').hidden));
    $('phase').classList.toggle('danger', danger);
    $('phase').innerHTML = (symbol === 'black' ? stone('normal') : icon(symbol)) + '<span></span>';
    $('phase').lastElementChild.textContent = title;
    $('info').textContent = info;
  }
  const coaching = () => s.drill ? showHints : s.demo || coach;
  const shapeTitle = {three:'活三',four:'活四',fork:'双重威胁'};
  const hints = new WeakMap(), endings = new WeakMap();
  function finishPlan() {
    if(busy || mode || !s.adventure || s.demo || s.reward || s.over || s.bag.length>2) return null;
    if(!endings.has(s)) endings.set(s,Endgame.plan(s));
    return endings.get(s);
  }
  function finishRun(plan) {
    // Use a separate checkpoint for each real move. The shortcut neither
    // changes the recorded turn count nor skips white's reply.
    if(!plan || plan!==finishPlan() || dlg.open) return;
    Sfx.unlock();
    for(const move of plan) {
      const next={...move.state,action:Turns.record(move,s.w)};
      delete next.receipt;
      s=next;
      states.push(s);
    }
    s.autoTurns=plan.length;
    recordTurn(s,plan.at(-1).black);
    lastNotice=null; slot=0; focusAt=plan.at(-1).black.i;
    persist();render();endOrPrompt();
  }
  function inspect(state) {
    if(!hints.has(state)) hints.set(state,{holes:Insight.borrow(state),last:Insight.last(state),
      escape:Insight.escape(state),finishes:Insight.whiteFinishes(state)});
    return hints.get(state);
  }
  function whiteForecast(hint,locking,canLock) {
    const view=inspect(s);
    const facts=view.forecast ??= Insight.forecast(s,view.finishes);
    if(!facts.double && !facts.borrow) return false;
    const others=view.finishes.length-1;
    const title='白棋预告 · '+coord(s.threat)+(others>1?' · 另有 '+others+' 处':facts.double?' · 另有一处':'');
    const defense=locking && canLock ? '落青圈让白棋停手。' :
      facts.double ? '只占一处挡不住。' : canLock?'用封锁棋可阻断。':'';
    const counter=hint?.kind==='borrow'?'放行可借位，点「破局提示」。':'放行后可借位反击。';
    phase(title,defense+(facts.borrow?counter:''),'hint',true);
    return true;
  }
  function status() {
    if (mode && mode!=='temp') return phase(...PathUI.status(mode));
    if (mode) return phase('选择留场位置','点一颗带光圈的普通黑棋，使它在下次连五后留场。','spark');
    if (s.drill) return drillStatus();
    if (lockStep(s)) {
      const point=lessonTarget();
      if (point===null) return phase('先点中间的封锁棋','红色虚线指向白棋想下的 B1。','hint');
      if (point===0) return phase('把封锁棋落在 A1','封住旁边的 B1，让白棋停一手。','attempt');
      return phase('把'+names[s.bag[slot]]+'落在 B1','占住预告点，看看白棋会改走哪里。','attempt');
    }
    if (lessonResult()) {
      if (s.reply==='interrupted') return phase('白棋停了一手，你可以再下',
        s.threat===null?'点「换种下法」试试普通棋。':'留意另一端 '+coord(s.threat)+'。','spark');
      if (s.action?.clear) return phase('白棋'+(s.reply==='redirected'?'改走 ':'在 ')+coord(s.replyAt)+' 连五',
        '落子用 1 颗，白棋再扣 '+s.action.cost+' 颗，余 '+s.bag.length+' 颗。','hint',true);
    }
    if (trialDone()) return phase('试炼结束','重试两手棋，或返回原来的对局。','attempt');
    if (s.over) return phase('棋局已结束', '点棋盘看结算，或点「新一局」再战。','prize');
    if (s.reward && parked) return phase('教学局 · 选择奖励','点「'+rewardName()+'」，选好后继续练习。','spark');
    if (s.reward) return phase(lineNotice(s) || (recastPending()?'初入无尽':skillPending()?'领悟新棋诀':'获得一次改造机会'),`点击「${rewardName()}」，选好后继续落子。`,'spark');
    if (s.demo) {
      if (s.turn === 14) return phase('借位试炼 · 第一步','用普通棋下在 D3，让白棋在 F6 连五，腾出 D4。','attempt');
      if (s.borrow.includes(24) && s.lastBlack === 17) return phase('借位试炼 · 第二步',
        s.board[17]==='gold' ? '普通棋落在 D4，激活 D3 的翻倍棋。' : '翻倍棋落在 D4，借位同时连成横竖两线。','spark');
      if (!s.borrow.includes(24)) return phase('借位试炼 · 第二步','这次白棋没有腾出 D4，点「悔棋」再试试。','hint');
      return phase('借位试炼 · 第二步','尝试用翻倍棋在 D4 收线，看看得分差别。','attempt');
    }
    if (isOpening()) return phase('初入弈境 · 你执黑棋',slot === 1 ? '点击 B6 补齐斜线，用翻倍棋拿 200 分。' : '点击 B6 连成五子，试试换用翻倍棋。');
    if (learner() && s.threat===null && !lastNotice) {
      const steps=[
        ['执黑，横竖斜连五得分并回收',confirmMove?'先点预览，再点同一位置落子。':'轻点落子，长按滑动预览，松开不落子。'],
        ['每回合下一颗','三颗任选其一。长按棋盘看地形和收益。'],
        ['试着把棋连成一线','连五经过金脉加 100 分，经过泉眼多返 1 颗。']
      ];
      return phase(...steps[s.turn]);
    }
    const end=finishPlan();
    if(end) return phase('余 '+s.bag.length+' 颗 · 已无法连五',
      '点「快速收官」代下最后 '+end.length+' 手，也可自己下。','attempt');
    const hint=routeHint();
    if(hint && requested.has(s)) return routeStatus(hint);
    if(hint?.risk && !hint.finish) {
      const risk=Paths.risks.find(r=>r.id===hint.risk);
      const target=s.threat!=null?'白棋瞄准 '+coord(s.threat)+'。':risk.goal+'。';
      return phase(risk.name+' · 还剩 '+s.path.risk.left+' 手',target+'点「破局提示」看走法。','hint');
    }
    const {holes,last}=inspect(s), best=holes[0];
    if (last) {
      if (last.kind==='revive') return phase('绝处逢生 · 待命','余子耗尽时补回 4 颗，仍需有空位。','spark');
      if (last.kind==='end') return phase('最后一手 · 无法续局',last.points ?
        '仍可再得 '+fmt(last.points)+' 分。也可悔棋调整。' : '本手无法得分。可悔棋调整，或落子结算。','hint',true);
      return phase('最后一手 · 还有机会',coach ? coord(last.i)+' 可得 '+fmt(last.points)+' 分并续局。' :
        '本手仍有可续局的连五。','hint',true);
    }
    if (coach && best?.points && !(s.threat!=null && s.bag[slot]==='lock' && board.querySelector('.lock-point'))) {
      const pos=coord(best.i), type=liveSpirit(s)?.slot===best.slot?soulName(s.spirit):names[s.bag[best.slot]];
      const next=s.threat!=null?'白棋瞄准 '+coord(s.threat)+'。':'';
      const outcome=Game.preview(s,best.i,best.slot);
      if(outcome?.refill) return phase(pos+' · 补给 +'+outcome.gift,
        type+'连五得 '+fmt(best.points)+' 分。'+next,'spark');
      const hit=outcome?.schoolHit;
      if(hit) return phase(pos+' · '+Schools.info(s).name+(hit.level===3?'大成':'绝学')+' +'+hit.value,
        type+'可得 '+fmt(best.points)+' 分。'+(next || (best.factor>1?'借位 ×'+best.factor+'。':'')),'spark');
      return phase(pos+(best.factor>1?' · 借位 ×'+best.factor:' · 可连五，未借位'),
        type+'可得 '+fmt(best.points)+' 分。'+(next || (best.factor>1?'仅此一手。':'没有连上上一手。')),'spark');
    }
    if (s.threat !== null) {
      const p = coord(s.threat);
      const locking = s.bag[slot]==='lock';
      const canLock = Insight.interrupts(s).length>0;
      if(coach && !s.intro && whiteForecast(hint,locking,canLock)) return;
      const canCraft = !canLock && fuseReady() && Insight.interrupts(Game.fuse(s,'lock')).length>0;
      const tip = locking && canLock ? '下在青色标记处，打断这次连五。' :
        locking ? '封锁棋需留在场上。本手没有阻断位置。' :
        s.bans[s.threat]==='black' ? (canLock ? '这里禁黑。可用封锁棋贴身阻断。' :
          canCraft ? '这里禁黑。可炼封锁棋贴身阻断，余子 −1。' :
          '这里禁黑，无法阻断。留意白棋清线后的空位。') :
        canLock ? '占点让白棋改走，换封锁棋可让它停手。' :
        canCraft ? '占点让白棋改走，也可炼封锁棋，余子 −1。' :
        own('wind') ? '借东风生效，白棋连五不扣余子。' :
        coach ? '试着预览别处，找找清线后能借位的点。' :
        '占住红圈可迫使白棋改走。';
      return phase((s.reply==='interrupted'?'你可再下 · 白棋瞄准 ':'白棋瞄准 ')+p,tip,'hint',true,
        !locking && !canLock && !s.intro && s.bag.length>1);
    }
    if (s.reply==='interrupted' && !lastNotice) {
      const chain=Moments.chain(historyList());
      return phase((chain>1?'连续阻断 ×'+chain:'成功阻断')+' · 再落一子','白棋停一手。下一颗照常消耗余子。','spark');
    }
    if (s.reply==='blocked') return phase('白棋无处可下','本手跳过白棋，轮到你落子。','hint');
    if (Game.tideReady(s) && !lastNotice?.[3]) return phase('逐浪初潮 · 下次连五 +180','借位成功时改为发动绝学。','spark');
    if (s.strongRelay && !lastNotice && !Game.lineStatus(s)?.closed)
      return phase('回锋已蓄势','下次连五 +400','spark',false,true);
    if (s.borrow.length && !lastNotice) return phase('白棋已清线',coach ?
      (holes.length ? '新空位暂不能连五，可以继续布局。' : '新空位都禁黑，试试其他方向。') :
      '在新空位连五并连上上一手，可获借位加倍。','hint');
    if (lastNotice) {
      const [title,detail,symbol]=lastNotice;
      return phase(title,detail,symbol,false,!!s.receipt && !lastNotice[3]);
    }
    if (Game.lineStatus(s)?.closed) return phase('此路势尽','换线连五后恢复，一手多线也可以。','hint');
    if (s.turn === 0 && s.adventure) return phase('你执黑棋 · 连五得分','金脉加 100 分，泉眼多返 1 颗。');
    if (s.turn === 0) return phase(levelName(s)+'局 · 黑棋先行',levels[s.level][1]);
    if (hint && s.dry>=5) return phase('还有机会 · 两手可连五','点「破局提示」看落点，也可以自己找。','spark');
    if (s.bag.length < 6) return phase('余子告急','尽快连五补充棋子。白棋无法扣掉最后一颗。','hint',true);
    const danger = s.defense && s.lastWhite !== null;
    if (danger && s.defense==='read') return phase('白棋 '+coord(s.lastWhite)+' · 提前拆解了连攻','试试从禁白点或封锁棋附近突破。','hint');
    if (danger && s.defense==='counter') return phase('白棋 '+coord(s.lastWhite)+' · 放弃冲四','白棋看到了借位风险，暂时保留阻挡你的棋。','hint');
    const goal = s.clears + 1;
    const next = Game.milestones.includes(goal) ? '选择一门棋诀' : '改造棋子或棋盘';
    const goalHint = s.adventure ? (PathUI.riskCue(s) || nextGoal()) : s.clears < 5 ? `下次连五可${next}${goal === 5 ? '，再补 4 颗' : ''}。` :
      own('storm') && s.bag.length <= 8 ? '破釜已生效，本手连五得分翻倍。' :
      '留意白棋的下一步，借位和翻倍棋可以叠加。';
    const response = {block:'挡住了连五', fork:'抢占了双威胁点', guard:'封住了成五路线',read:'提前拆解了连攻'}[s.defense];
    const piece = liveSpirit(s)?.slot===slot ? soulName(s.spirit) : names[s.bag[slot]];
    phase(response && s.lastWhite !== null ? '白棋 ' + coord(s.lastWhite) + ' · ' + response :
      piece + (s.bag[slot]==='normal' && own('echo') ? ' · 留影生效' : ' · 轮到你了'), goalHint,'black',false,true);
  }

  // All rendering uses a single square coordinate system, including non-square expansions.
  const unit = state => 100 / (Math.max(state.w,state.h) + .84);
  const xy = (i, state = s) => [
    50 + (i % state.w - (state.w - 1)/2) * unit(state),
    50 + (Math.floor(i / state.w) - (state.h - 1)/2) * unit(state)
  ];
  // Feedback is optional. A missing effect asset must never stop a turn.
  function skillCue(args) {
    try {
      if (typeof SkillFX!=='undefined') SkillFX.show({host:$('effects'),state:s,xy,sigil,skillName,marks,quick,reduce:reduce.matches,...args});
    } catch(err) {console.warn('Skill animation skipped',err)}
  }
  const loc = (x,y) => `left:${x}%;top:${y}%`;
  let lastGrid = '';
  function drawGrid(s) {
    const key = s.w + 'x' + s.h;
    if (key === lastGrid) return;
    lastGrid = key;
    const grain = $('grain'), w = 1440;
    grain.width = grain.height = w;
    const ctx = grain.getContext('2d');
    // The wood is independent of the grid. Only the incised lines and
    // star points need redrawing when the board grows.
    const map = i => xy(i,s).map(v => v*w/100);
    const [x0,y0] = map(0), [x1,y1] = map(s.board.length-1);
    // One path per pass keeps the intersections from darkening twice.
    function engrave(offset, color, width) {
      ctx.save();
      ctx.translate(offset,offset);
      ctx.beginPath();
      for(let i=0;i<s.w;i++) {
        const x=map(i)[0];
        ctx.moveTo(x,y0);ctx.lineTo(x,y1);
      }
      for(let i=0;i<s.h;i++) {
        const y=map(i*s.w)[1];
        ctx.moveTo(x0,y);ctx.lineTo(x1,y);
      }
      ctx.lineCap='square';
      ctx.lineWidth=width;
      ctx.strokeStyle=color;
      ctx.stroke();
      ctx.restore();
    }
    engrave(2.7,'#fff5c18a',4.3);
    engrave(0,'#542d17e6',4.2);
    ctx.fillStyle='#502d19';
    for (let x of [1,s.w-2]) for (let y of [1,s.h-2]) {
      ctx.beginPath();ctx.arc(...map(y*s.w+x),9,0,2*Math.PI);ctx.fill();
    }
    if (s.w%2 && s.h%2) {ctx.beginPath();ctx.arc(w/2,w/2,11,0,2*Math.PI);ctx.fill()}
  }
  const cell = i => board.querySelector(`[data-i="${i}"]`);
  function paint(state = s, animate = null, committed = false) {
    // Start decoding when a school is chosen, ahead of its first payout.
    if(state.school && !quick && !reduce.matches && !navigator.connection?.saveData && typeof Radiance!=='undefined') Radiance.prepareSchools?.();
    // One likely sheet as a school forms or the bag empties. Don't make
    // gallery visits, fast play or data-saver phones pay for unused art.
    if(!gallery && !committed && !quick && !reduce.matches && !state.over && !navigator.connection?.saveData) {
      const id=state.drill==='epic'?'gold':state.bag.length<=2?'wood':
        state.school && (!state.school.hits || Schools.master(state))?state.school.id:null;
      if(id)Pageant.prepare({id,grade:4},true);
    }
    rays.classList.remove('muted-threat');
    board.classList.remove('aiming','refill-line');
    const size = unit(state), soul=liveSpirit(state);
    const holes = !committed && state.borrow.length && coaching() ? inspect(state).holes : [];
    const finishes=!committed && !mode && state.threat!=null && coaching() ? inspect(state).finishes : [];
    const rescue=!committed && state===s && requested.has(s) && routeHint();
    const lane=committed || mode || state.over ? null : Game.lineStatus(state);
    // Show both protected ends before the third clear, including on touch screens.
    if (lane && state.rulesVersion>=30 && lane.cells.length===5) {
      const cells=lane.cells, step=cells[1]-cells[0];
      for (const sign of [-1,1]) {
        const end=sign<0?cells[0]:cells[4], i=end+sign*step;
        if (state.board[i]!==null || Math.abs(i%state.w-end%state.w)>1 ||
            state.bans[i]==='black' || Game.legal(state,i,'white')) continue;
        if (![0,1,2,3].every(k=>state.board[end-sign*k*step]==='anchor')) continue;
        if (sign<0) cells.unshift(i); else cells.push(i);
        break;
      }
    }
    let html = '';
    for (let i=0; i<state.w; i++) html += `<span class="axis" style="${loc(xy(i,state)[0],xy(0,state)[1]-.62*size)}">${String.fromCharCode(65+i)}</span>`;
    for (let i=0; i<state.h; i++) html += `<span class="axis" style="${loc(xy(0,state)[0]-.62*size,xy(i*state.w,state)[1])}">${i+1}</span>`;
    state.board.forEach((type,i) => {
      const target = !committed && !mode && (isTarget(i) || (rescue && !rescue.fuse && rescue.i===i && (Game.same(s,slot,rescue.slot))));
      const choose = mode==='temp' ? type==='normal' : !!mode && Paths.can(state,mode,i);
      const banned = state.bans[i], glow = !type && state.borrow.includes(i) && banned!=='black';
      const hole=glow && holes.find(p=>p.i===i);
      const threat = state.threat === i, locked = Game.blocked(state,i);
      const alternate = !threat && finishes.includes(i);
      const resting=lane?.closed && Game.exhausted(state,i);
      const cls = choose ? 'choose' : type ? 'occupied' : resting ? 'exhausted' : banned === 'black' ? 'illegal' : target ? 'goal' : '';
      let title = type ? names[type] : banned === 'black' ? '禁黑' : banned === 'white' ? '禁白' : locked ? '封锁点' : '空位';
      if (resting) title+='，势尽，换线连五后恢复';
      else if (lane?.cells.includes(i)) title+=lane.closed?'，势尽棋路':'，再连一次将势尽';
      if (threat) title += '，白棋预告';
      if (alternate) title += '，白棋也可在此连五';
      if (glow) title += hole?.factor>1 ? '，借位 ×'+hole.factor : hole?.points ? '，可连五，无借位加成' : '，新空位';
      const tile = state.terrain?.[i];
      if (tile) title += '，'+tileName(tile);
      if (target) title += '，推荐落点';
      const marked=state.omen?.marks.includes(i), tagged=soul?.i===i;
      if (marked) title+='，'+Omens.names[state.omen.kind]+'点';
      if (tagged) title+='，'+soulName(soul);
      const seal=PathUI.tag(state,i);
      if(seal) title+=state.path.mark.level?'，化龙待发':'，点睛棋';
      if(choose) title+='，可选';
      if ([state.trace,state.secondTrace].some(t=>t?.lines.some(line=>line.includes(i)))) title+='，回锋金痕';
      const recent = i===state.lastWhite || i===state.lastBlack;
      let inside = type ? stone(type,(i===animate ? 'drop ' : '') + (recent && ['normal','white'].includes(type) ? 'recent' : '') + soulClass(tagged?soul:null)) :
        (banned ? `<i class="ban ${banned}"></i>` : locked ? '<i class="ward"></i>' : '');
      if (threat || alternate) inside += threat ? '<i class="forecast"></i>' : '<i class="alt-threat"></i>';
      if (glow) inside=(hole?.factor>1 ? '<i class="lit multiple">×'+hole.factor+'</i>' :
        '<i class="vacated'+(hole?.points?' finish':'')+'"></i>')+inside;
      if (tile) inside += tileIcon(tile);
      if (resting) inside+='<i class="rest-mark" aria-hidden="true">尽</i>';
      inside+=seal;
      if (marked) inside += '<i aria-hidden="true" class="omen '+state.omen.kind+'">'+
        ({meteor:'✦',twins:state.omen.charged?'◆':'◇',tide:'≈'})[state.omen.kind]+'</i>';
      html += `<button class="intersection ${cls}" tabindex="${i===focusAt?0:-1}" data-i="${i}" ${resting?'aria-disabled="true" ':''}aria-label="${coord(i,state.w)} ${title}" style="${loc(...xy(i,state))};width:${size}%;height:${size}%">${inside}</button>`;
    });
    board.dataset.picking=mode;
    board.innerHTML = html;
    rays.setAttribute('viewBox','0 0 100 100');
    // Keep the trace on the wood. Never draw gold through a piece's inlay.
    const inset=i=>state.board[i] ? .43 : i===state.threat ? .4 : lane?.closed && Game.exhausted(state,i) ? .34 :
      finishes.includes(i) || state.borrow.includes(i) || state.terrain?.[i] ||
      state.bans[i] || Game.blocked(state,i) ? .24 : 0;
    rays.innerHTML = [state.secondTrace,state.trace].flatMap(t=>t?.lines||[]).map(path=>{
      const d=thread(path,state,inset);
      return '<g class="gold-trace"><path d="'+d+'"/><path d="'+d+'"/>'+
        path.map(i=>inset(i)?'':'<circle cx="'+xy(i,state)[0]+'" cy="'+xy(i,state)[1]+'" r=".62"/>').join('')+'</g>';
    }).join('')+(lane ? laneMark(lane.cells,state,inset,lane.closed?'line-ink':'line-warm') : '')+
      (!committed && state.threat !== null ? trace(Game.threatLines(state),'#bf4826','threat') : '');
  }
  // Reuse the trimmed grid segments so neither ink nor gold covers stones.
  function laneMark(cells,state,inset,kind) {
    const d=thread(cells,state,inset);
    return '<g class="'+kind+'"><path d="'+d+'"/><path d="'+d+'"/></g>';
  }
  // Trim each segment in grid units for horizontal, vertical and diagonal lines.
  function thread(line,state,inset) {
    const [x,y]=xy(line[0],state), [u,v]=xy(line[1],state);
    const length=Math.hypot(u-x,v-y)/unit(state);
    if(!length) return '';
    const point=(i,r)=>{
      const [a,b]=xy(i,state);
      return (a+(u-x)*r/length)+' '+(b+(v-y)*r/length);
    };
    return line.slice(1).map((i,k)=>'M'+point(line[k],inset(line[k]))+'L'+point(i,-inset(i))).join('');
  }
  function trace(lines, color, kind = '') {
    return lines.map(arr => `<path d="M${xy(arr[0]).join(' ')} L${xy(arr.at(-1)).join(' ')}" stroke="${color}" stroke-width="${kind==='sweep' ? .9 : .55}" class="${kind}" ${kind==='threat'?'stroke-dasharray="1.4 1.3" opacity=".78"':'pathLength="1"'}/>`).join('');
  }
  // Draw on the same coordinate system as the five-line preview. No wait
  // is added to the turn, and repainting after white removes transient ink.
  function traceShape(shape,preview) {
    const cls=preview?'preview':'shape-pulse';
    const color=shape.kind==='three'?'#75dfc7':'#fff0a2';
    const ends=shape.ends.map(i=>{
      const [x,y]=xy(i);
      return `<circle class="shape-end ${shape.kind} ${cls}" cx="${x}" cy="${y}" r="${unit(s)*.18}"/>`;
    }).join('');
    rays.innerHTML+=trace(shape.lines,color,'shape-line '+cls)+ends;
  }
  // Use the real preview: a lock cleared by its own five cannot interrupt.
  function markLocks() {
    for(const el of board.querySelectorAll('.lock-point')) {
      el.classList.remove('lock-point');
      el.setAttribute('aria-label',el.getAttribute('aria-label').replace('，可阻断',''));
    }
    if(busy || s.threat===null || s.bag[slot]!=='lock' || mode || trialDone()) return 0;
    let hits=0;
    for (const i of Insight.interrupts(s)) {
      const el=cell(i);
      el.classList.add('lock-point');
      el.setAttribute('aria-label',el.getAttribute('aria-label')+'，可阻断');
      hits++;
    }
    return hits;
  }
  function legend() {
    const visible=new Set(s.terrain);
    for(const [i,ban] of s.bans.entries()) {
      if(ban && !s.board[i]) visible.add(ban);
    }
    if(s.threat!=null) visible.add('forecast');
    if(coaching() && s.borrow.length && inspect(s).holes.some(p=>p.factor>1)) visible.add('borrow');
    const strip=$('legend');
    let count=0;
    for(const key of strip.children) {
      key.hidden=!visible.has(key.dataset.key);
      if(!key.hidden) count++;
    }
    strip.classList.toggle('dense',count>4);
  }
  function tactics() {
    const button=$('greedToggle'), relay=$('relay'), streak=$('streak');
    const live=Game.routes(s) && !s.over;
    const ready=Game.greedReady(s);
    button.hidden=!(live && own('greed'));
    button.disabled=busy || s.reward || !ready;
    button.setAttribute('aria-pressed',String(!!ready && !s.holdGreed));
    button.textContent=!ready?'贪狼 · 已使用':s.holdGreed?'贪狼 · 已保留':'贪狼 ×'+greedRate()+' · 少返 1';
    button.title=!ready?'过境后恢复':s.holdGreed?'点击开启贪狼':'点击保留，这次连五不发动';
    const tide=Game.tideReady(s);
    relay.hidden=!(live && (s.relayLeft || tide));
    const strong=!!s.relayLeft && Game.relayValue(s)===400;
    relay.classList.toggle('charged',strong);
    relay.classList.toggle('surge',tide);
    relay.textContent=relay.hidden?'':strong?'传势 下次 +400':tide?'逐浪 下次 +180':Schools.master(s)?'传势 下次 +250':'传势 '+s.relayLeft+' 手内 +250';
    const left = s.adventure && !s.over && Game.streakLeft(s);
    streak.hidden=!left;
    // On phones the streak timer replaces the normal receipt. Keep the
    // extra stone visible here unless a relay also needs the space.
    const credit=relay.hidden && s.receipt?.turn===s.turn && s.receipt?.healGain===1 ?
      creditedSkill('heal',s.receipt)+' · ' : '';
    streak.textContent=left?credit+'连击 '+left+' 手内 +'+Game.streakBonus(s):'';
    $('tactics').hidden=true;
  }
  $('greedToggle').onclick=()=>{
    if(busy || mode || s.reward || s.over || !Game.greedReady(s)) return;
    const armed=pendingAt;
    s={...s,holdGreed:!s.holdGreed};
    states[states.length-1]=s;
    persist(); clearHover(); stats(); status();
    if(armed!==null) showPreview(armed,true);
    else phase(s.holdGreed?'已保留贪狼':'已开启贪狼 ×'+greedRate(),s.holdGreed?'下一次可发动时跳过，随后自动开启。':'连五少返 1 颗，过境恢复。','spark');
  };
  function stockUI(count) {
    const el=$('stock');
    el.textContent=count;
    el.classList.toggle('low',count<=5);
    el.classList.toggle('last',count<=1);
  }
  function paintHand(s,slot,soul) {
    $('hand').innerHTML = Array.from({length:3}, (_,idx) => {
      const type = s.bag[idx], marked=soul?.slot===idx;
      const disabled = !type || s.over || s.reward || trialDone() || busy;
      return `<button class="pick${type==='lock' && s.threat!==null && !disabled?' lock-ready':''}" data-slot="${idx}" aria-pressed="${idx===slot && !!type}" ${disabled ? 'disabled' : ''}>${type ? stone(type,soulClass(marked?soul:null)) + (marked && type==='normal'?soulName(soul):names[type]) : '空'}</button>`;
    }).join('');
  }
  function stats(record=high(s)) {
    tactics();
    legend();
    logbook();
    $('score').textContent = s.score.toLocaleString('en-US');
    stockUI(s.bag.length);
    $('turn').textContent = s.turn + (s.over || trialDone() ? 0 : 1);
    $('clears').textContent = s.clears;
    $('scoreLabel').textContent = (s.adventure && !s.demo?journeyName(s):levelName(s)) + (oldOpponent() && !s.adventure ? '旧局':'得分');
    raceStrip();
    $('record').textContent = s.intro ? '棋手生涯' : '最高 '+fmt(record);
    $('best').setAttribute('aria-label',s.intro ? '棋手生涯' : '最高 '+fmt(record)+' 分，查看棋手生涯');
    $('best').disabled = busy || s.demo;
    stageUI(s);
    $('best').style.visibility = s.demo ? 'hidden' : '';
    const choices=markLocks(), soul=liveSpirit(s);
    paintHand(s,slot,soul);
    const type = s.bag[slot];
    const opportunity=lockFinish();
    $('power').textContent = opportunity?'炼封锁棋 −1 颗，落 '+opportunity+' 触发斗转星移 +140':soul?.slot===slot ?
      (soul.form?soulName(soul)+' · 连五 +'+Spirit.forms[soul.form].bonus+'，'+
        ({moon:'借位',flame:'含翻倍棋',thunder:'多线'})[soul.form]+' +'+Spirit.forms[soul.form].enhanced:'灵棋 · 参与连五觉醒，借位优先，其次翻倍') : choices ? '青色标记可阻断 · 白棋停一手' : s.lockTrial && s.turn===5 ? '点「换种下法」对照两种棋子' :
      type==='anchor' && s.rulesVersion>=30 && s.clears>=10 ? '永久留场 · 放在交点可精准回锋' :
      type==='normal' && own('echo') ? '留影生效，普通棋收尾留场并加 100 分' : powers[type] || '余子耗尽';
    $('undo').disabled = busy || (!mode && (s.reward || historyList().length<2));
    $('undo').innerHTML = icon('back') + (mode ? '返回' : '悔棋');
    loadout();
    $('version').setAttribute('aria-disabled',String(busy));
    for (const id of ['restart','rules','training','rank','runSummary','menu']) $(id).disabled = busy;
    summaryUI(s);
    lessonUI();
  }
  function render() {
    // Also handles undo, saved games, quick finishes and returning from drills.
    syncStageMusic(s);
    if(typeof Realms!=='undefined') Realms.scene(musicStage(s));
    pendingAt = hover = null;
    $('effects').replaceChildren();
    drawGrid(s); paint(); stats(); status();
  }
  // Use the board's own grain and piece markup. The loupe is inert and
  // contains no buttons or data-i attributes, even at the outermost lines.
  const lens=document.createElement('div');
  lens.id='moveLens';
  lens.inert=true;
  lens.setAttribute('aria-hidden','true');
  lens.innerHTML='<div><canvas width="288" height="216"></canvas><div></div></div><b></b>';
  function magnify(i) {
    if (hover!==i || busy || dlg.open) return;
    const target=cell(i).getBoundingClientRect();
    const step=Math.max(48,Math.min(62,target.width*1.24));
    const canvas=lens.querySelector('canvas'), grain=$('grain');
    const scale=grain.width*unit(s)/100/(2*step);
    const [x,y]=xy(i).map(n=>n*grain.width/100);
    const ctx=canvas.getContext('2d'), w=canvas.width, h=canvas.height;
    ctx.clearRect(0,0,w,h);
    ctx.drawImage(grain,x-scale*w/2,y-scale*h/2,scale*w,scale*h,0,0,w,h);
    // Keep the zoomed wood aligned with the grid, including at the edges.
    const surface=canvas.parentElement.style;
    surface.setProperty('--span',grain.width/(scale*2)+'px');
    surface.setProperty('--origin',(w/4-x/(scale*2))+'px '+(h/4-y/(scale*2))+'px');
    let pieces='';
    for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++) {
      const col=i%s.w+dx, row=Math.floor(i/s.w)+dy;
      if(col<0 || col>=s.w || row<0 || row>=s.h) continue;
      const j=row*s.w+col;
      pieces+='<span class="intersection'+(j===i?' under-lens':'')+
        '" style="left:calc(50% + '+dx*step+'px);top:calc(50% + '+dy*step+'px)">'+cell(j).innerHTML+'</span>';
    }
    canvas.nextElementSibling.innerHTML=pieces;
    const detail=Game.exhausted(s,i) ? ' · 势尽' : s.terrain?.[i] ? (s.terrain[i]==='gold'?' · 金脉 +100':' · 泉眼 +1 颗') :
      s.bans[i] ? (s.bans[i]==='white'?' · 禁白':' · 禁黑') : '';
    lens.lastElementChild.textContent=coord(i)+detail;
    lens.style.setProperty('--step',step+'px');
    board.append(lens);
    const v=window.visualViewport, margin=8;
    const left=(v?.offsetLeft||0)+margin, top=(v?.offsetTop||0)+margin;
    const maxLeft=left+(v?.width||innerWidth)-lens.offsetWidth-margin*2;
    const maxTop=top+(v?.height||innerHeight)-lens.offsetHeight-margin*2;
    const above=target.top-lens.offsetHeight-22;
    lens.style.left=Math.max(left,Math.min(maxLeft,target.left+target.width/2-lens.offsetWidth/2))+'px';
    lens.style.top=Math.max(top,Math.min(maxTop,above<top?target.bottom+22:above))+'px';
  }
  function clearHover() {
    lens.remove();
    pendingAt = null;
    if (hover === null || busy) return;
    board.querySelector('.ghost')?.remove();
    board.querySelector('.prepares')?.classList.remove('prepares');
    board.querySelector('.armed')?.classList.remove('armed');
    rays.classList.remove('muted-threat');
    board.classList.remove('aiming','refill-line');
    for(const el of board.querySelectorAll('.project-lock,.win-line,.redirect-target'))
      el.classList.remove('project-lock','win-line','redirect-target');
    for (const el of rays.querySelectorAll('.preview')) el.remove();
    hover = null; slotGlow([]);
    status();
  }
  // Show the same outcome as committing a move, including white's reply,
  // refills, revivals and a full board. Only the engine resolves those rules.
  function previewText(move, label, info, arm) {
    const {black:p,state:next}=move;
    const again=arm?' · 再点落子':'';
    const at=coord(p.i)+' · ';
    if(p.greedFactor) {
      const other=Game.play({...s,holdGreed:!s.holdGreed},p.i,slot);
      const stop=p.points && Game.refill(s,s.clears+1);
      const choice=({state,black})=>(black.greedFactor>=3?'发动':'保留')+' +'+fmt(black.points)+
        (stop && black.gift?' 补给 +'+black.gift:'')+' · 余 '+state.bag.length+
        (state.over?' · 结束':s.bag.length===1 && !stop?' · 可续局':'');
      const note=stop?'':next.event?.advance?' · 提前补 1 颗':next.event?.stage?' · 含过境补给':'';
      return [(stop?'':at)+choice(move),choice(other)+(again||note)];
    }
    if(next.over) info=next.over==='stuck'?'无处落子，本局结束':'余子耗尽，本局结束';
    else if(next.event?.revive) info='可续局 · 绝处逢生补 4 颗';
    else if(p.points && Game.refill(s,s.clears+1)) {
      const eligible=Game.canRefill(p);
      const bonus=p.gift?'补给 +'+p.gift+(next.event.anchor?' · 另获永恒棋':''):'';
      info=bonus || (eligible?'余子充足，无需补给':'留在盘上的棋不计移除 · 试试换线');
      if(!eligible && bonus && next.bag.length<12) info+=' · 换线可争取补足';
    }
    else if(next.event?.advance) info='余势未尽 · 提前补 1 颗';
    else if(next.event?.stage) info=(s.bag.length===1?'可续局 · ':'')+'过境补 '+next.event.stage+' 颗'+
      (next.event.anchor?' · 另获永恒棋':'')+(next.event.land?' · 扩盘补 '+next.event.land+' 颗':'');
    else if(p.schoolFirst) info='首次绝学 · '+info;
    else if(s.bag.length===1) info='可续局 · '+info;
    else if(p.lineStatus?.closed && Game.lineStatus(next)?.closed) info='本手照常得分，之后换线连五';
    else if(Game.lineStatus(s)?.closed) {
      if (p.points) info=(p.lines.length>1?'一手多线':'换线连五')+' · 原路将恢复';
      else if (Game.lineStatus(s).cells.includes(p.i)) info='可在此布局，换线连五后再收这条线';
    }
    const title=at+(p.points?'+'+fmt(p.points):label)+' · 余 '+next.bag.length;
    return [title+again,info];
  }
  function restingHint(i) {
    phase(coord(i)+' · 此路势尽','换线连五后恢复，一手多线也可以。','hint');
  }
  function showPreview(i, arm = false) {
    if (busy || mode || s.reward || s.over || trialDone() || dlg.open || (hover === i && !arm)) return;
    clearHover();
    hover = i;
    const move = Game.play(s,i,slot);
    if (!move) {
      if (Game.exhausted(s,i)) return restingHint(i);
      const t = s.board[i];
      if (t) phase(coord(i) + ' · ' + names[t],s.terrain?.[i] ? tileName(s.terrain[i])+' · '+tileEffect(s.terrain[i]) : powers[t] || '白棋连五会清线，下一手可借位。','hint');
      else phase('禁黑 · '+coord(i),'这里仅允许白棋落子，试试其他交叉点。','hint',true);
      return;
    }
    const p=move.black;
    board.classList.add('aiming');
    cell(i).insertAdjacentHTML('beforeend',stone(p.type,'ghost'+soulClass(liveSpirit(s)?.slot===slot?s.spirit:null)));
    const guidance=coaching() && !p.points && (s.bag.length>1 || inspect(s).last?.kind==='revive');
    const setup=guidance && Insight.setup(s,i,slot);
    const shape=guidance && !setup && Insight.shape(s,i,slot);
    if (p.points) {
      // Reuse the resolved preview (touch hold or confirm), never simulate
      // extra turns just to guess which illustration to fetch.
      if(!quick && !reduce.matches && typeof Pageant!=='undefined'){
        const plan=Payout.plan(p,s);
        if(plan)Pageant.prepare(Pageant.select(plan,Moments.explain(p,s,move.state),s,p),true);
      }
      board.classList.toggle('refill-line',!!p.refill);
      for(const j of new Set(p.lines.flat())) cell(j).classList.add('win-line');
      rays.insertAdjacentHTML('beforeend',p.lines.map(line=>
        '<path class="preview win-ray" d="'+thread(line,s,()=>.38)+'"/>').join(''));
    } else if (shape) traceShape(shape,true);
    let info = s.bans[i] === 'white' ? '禁白点，只有黑棋可以落在这里。' :
      p.length === 4 ? '已连四子，留意两端的空位。' : powers[p.type];
    if (p.points) {
      slotGlow(p.effects);
      info = keyGains(p);
    } else if (s.terrain?.[i]) info = tileName(s.terrain[i])+' · '+tileEffect(s.terrain[i]);
    if (s.threat !== null) {
      const target=coord(s.threat);
      if (p.stops) {
        info='阻断 '+target+'，白棋停手，你可再落一子。';
        rays.classList.add('muted-threat');
      } else if (p.diverts) {
        info=move.state.reply==='blocked' ? '占住最后的白棋落点，白棋无处可下。' :
          move.white?.lines.length ? '白棋改走 '+coord(move.white.i)+' 仍能连五。' : '占住 '+target+'，白棋会改走其他位置。';
        rays.classList.add('muted-threat');
        if(move.white?.lines.length) cell(move.white.i)?.classList.add('redirect-target');
      } else if (p.removed.includes(i) && (i===s.threat || (p.type==='lock' &&
          Math.abs(i%s.w-s.threat%s.w)+Math.abs(Math.floor(i/s.w)-Math.floor(s.threat/s.w))===1))) {
        info='此棋将被回收，白棋仍在 '+target+' 连五。';
      } else if(!p.points) info='白棋将在 '+target+' 连五并清线。';
    }
    if (setup) {
      cell(setup.i)?.classList.add('prepares');
      info='下手用第 '+(setup.slot+1)+' 颗下 '+coord(setup.i)+' 借位 ×'+setup.factor+'，+'+fmt(setup.points);
    } else if (shape && s.threat===null && !s.terrain?.[i]) {
      info=({three:'再补一颗可做活四。',four:'两端都能成五，看看白棋挡哪边。',fork:'一手形成两处威胁，留意白棋的选择。'})[shape.kind];
    } else if (!p.points && s.borrow.includes(i) && s.threat===null && !s.terrain?.[i])
      info='白棋刚腾出这里，这一手还不能成五。';
    if (!p.removed.includes(i) && p.type==='lock') {
      const projected = {...s,board:s.board.slice()};
      projected.board[i]='lock';
      for (const j of [i-1,i+1,i-s.w,i+s.w]) {
        if (Game.legal(s,j,'white') && Game.blocked(projected,j)) cell(j).classList.add('project-lock');
      }
    }
    const help=requested.has(s) && routeHint();
    if(help?.finish && i===help.i && !Game.same(s,slot,help.slot))
      info='试试第 '+(help.slot+1)+' 颗棋，再看这手的收益。';
    if(help && !help.finish && i===help.i && !setup)
      info=help.fuse ? '先点「炼棋」合成封锁棋。会消耗 1 颗余子。' :
        Game.same(s,slot,help.slot) ? escapeText(help) : '切换到第 '+(help.slot+1)+' 颗棋再走这一步。';
    if (arm) {pendingAt = i;cell(i).classList.add('armed')}
    if (s.drill==='peak' && showHints && i===drillTarget() && s.turn===4 && p.type==='gold')
      info='先让白棋在 E2 连五，下一手借 E3 反击。';
    const label=setup?'借位铺垫':shape?shapeTitle[shape.kind]:
      liveSpirit(s)?.slot===slot?soulName(s.spirit):names[p.type];
    phase(...previewText(move,label,info,arm),p.points?'spark':'black',!!move.state.over);
  }


  function burst(ids) {
    if (reduce.matches) return;
    for (const i of new Set(ids)) {
      const [x,y] = xy(i);
      for(let n=0;n<8;n++) {
        const fx = document.createElement('span');
        const a = Math.PI*2*n/8+Math.random(), radius = 18+Math.random()*42;
        fx.className = 'flare';
        fx.style.cssText = loc(x,y)+`;--fx:${Math.cos(a)*radius}px;--fy:${Math.sin(a)*radius}px`;
        $('effects').append(fx);
      }
    }
  }
  // Play the same counted score in normal games, trials and the gallery.
  // The receipt was saved before this starts. A presentation failure must
  // never cancel a legal move, replay it twice, or swallow the white reply.
  async function countScore(before,black,award,options={}) {
    const plan=Payout.plan(black,before);
    if(!plan) return false;
    let skip,controller;
    if((black.points>=10000 || plan.skills.length>=2 || Pageant.select(plan,award,before,black).grade===4 || (award.rescued && plan.returned)) && !options.signal && !reduce.matches) {
      controller=new AbortController();
      skip=document.createElement('button');
      skip.className='skip-epic';
      skip.setAttribute('aria-label','跳过结算');
      skip.onclick=()=>controller.abort();
      // The menu is already disabled while scoring. Borrow its space
      // on small screens so that even the first stone on a rail is visible.
      if(matchMedia('(max-width:860px),(max-height:610px)').matches){
        skip.textContent='跳过';
        $('menu').after(skip);
      }else{
        skip.textContent='跳过结算';
        if(Bloom.side(black,i=>xy(i,before))>50)skip.style.cssText='top:3%;bottom:auto';
        $('effects').parentElement.append(skip);
      }
    }
    try {
      await Bloom.play({before,black,award,plan,signal:controller?.signal,board,host:$('effects'),score:$('score'),
      stock:$('stock'),clears:$('clears'),tray:$('inscriptions'),xy:i=>xy(i,before),
      hand:gallery?null:$('hand'),paid:gallery?null:(title,info)=>phase(title,info,'spark'),
      skillCue:args=>skillCue({...args,state:before,quick:options.quick??quick}),quick,reduce:reduce.matches,...options});
    } finally {skip?.remove()}
    return true;
  }
  async function settle(result, white = false, award = null, record = false) {
    if(!white && award) {
      try {
        if(await countScore(s,result,award,{record})) return;
      } catch(err) {
        console.warn('Using compact settlement',err);
        $('effects').replaceChildren();
      }
    }
    const {lines, removed, points, borrow, gold, returned} = result;
    if (!lines.length) return;
    if (!white) slotGlow(result.effects);
    skillCue({result});
    const rare = !white && s.adventure ? findCombos(result) : [];
    const ribbon = rare.map(id=>combos[id][0]).join(' · ');
    const tiles = rewardsText(result);
    const enhanced = !white && (result.streakBonus || !!tiles || result.effects.length>0 || rare.length>0);
    Sfx.play(white ? 'whiteClear' : award?.tone || (ribbon ? 'rare' : enhanced ? 'resonate' : 'clear'),quick || reduce.matches);
    rays.innerHTML = trace(lines,white ? '#fffbed' : '#fff7aa','sweep');
    for (const j of new Set(lines.flat())) cell(j).querySelector('.stone').classList.add('hit');
    if(award && (award.tone || award.multiplier>1 || result.flat || result.schoolHit)) {
      const pointsCard=!award.tone && !result.schoolHit && result.effects.length===1 ?
        {...award,title:skillName(result.effects[0])} : award;
      const ms=Highlights.show({host:$('effects'),black:result,points:pointsCard,quick,reduce:reduce.matches,xy});
      const exit=reduce.matches?0:quick?125:260;
      if(exit) await new Promise(resolve=>setTimeout(resolve,exit));
      for(const j of removed) cell(j).querySelector('.stone').classList.add('leave');
      await new Promise(resolve=>setTimeout(resolve,ms-exit));
      $('effects').replaceChildren();
      return;
    }
    await wait(220);
    burst(lines.flat());
    const label = white ? '白棋连五' : enhanced ? [result.streakBonus && result.streak+' 连击',ribbon,combo(result)].filter(Boolean).join(' · ') || '五子连珠' :
      [lines.length > 1 ? `${lines.length} 线齐发` : '五子连珠',gold && '翻倍 ×2',borrow && '借位 ×2'].filter(Boolean).join(' · ');
    const msg = white ? (result.cost ? '余子 −1' : own('wind') ? '借东风' : '末子保护') : '+' + points;
    const extra = white ? '清线腾出 '+removed.length+' 个位置' : `${tiles ? tiles+'<br>' : ''}${enhanced ? breakdown(result)+'<br>' : ''}回收 ${returned} 颗棋子${result.decay?' · 已减 '+result.decay+' 颗':''}`;
    if ((ribbon || result.streakBonus) && !reduce.matches) $('effects').insertAdjacentHTML('beforeend','<div class="ripple"></div>');
    $('effects').insertAdjacentHTML('beforeend',`<div class="popup${enhanced?' surge':''}${ribbon?' exceptional':''}">${label}<b>${msg}</b><small>${extra}</small></div>`);
    await wait(115);
    for(const j of removed) cell(j).querySelector('.stone').classList.add('leave');
    await wait(white ? 600 : enhanced ? 890 : 670);
    if (!white && reduce.matches) await new Promise(resolve => setTimeout(resolve,350));
    $('effects').replaceChildren();
  }
  async function play(i, keyboard = false) {
    if (busy || dlg.open) return;
    Sfx.unlock();
    if (mode) {
      if(mode!=='temp') {
        if(Paths.can(s,mode,i)) upgrade(mode,i);
        else phase('此处不能改造',PathUI.status(mode)[1],'hint');
        return;
      }
      if (s.board[i] === 'normal') upgrade('temp',i);
      else phase('请选择普通黑棋','带有光圈的黑棋可以获得一次留场机会。','hint');
      return;
    }
    if(s.reward) return; // 查看盘面时只读，改造选点已在上面处理。
    if(s.over || trialDone()) return checkDialog();
    const move = Game.play(s,i,slot);
    if (!move) {
      if (Game.exhausted(s,i)) return restingHint(i);
      Sfx.play('error');
      const t = s.board[i];
      phase(t ? names[t]+' · 已占用' : '禁黑点',t ? powers[t] || '白棋连五后会腾出位置。' : '划掉黑子的交叉点只能下白棋。','hint');
      return;
    }
    const {state:next,black:b,white:w} = move;
    const reopened=b.points && Game.lineStatus(s)?.closed && !Game.lineStatus(next)?.closed;
    const previousRecord=high(s);
    const peak=!s.demo && !s.intro && b.points ? career.best(Journey.mode(s))?.peak : 0;
    const newPeak=!!peak && b.points>Math.max(peak,s.peak||0);
    if (b.points) {
      next.receipt = {turn:next.turn, i, slot, lineOpened:reopened||undefined, goldFactor:b.goldFactor,secondHit:b.secondHit,starfall:b.starfall,
        forcedStreak:b.forcedStreak,healGain:b.healGain,springBoost:b.springBoost,recovered:b.recovered,wave:b.wave,wood:b.wood,refundType:b.refundType,
        greedFactor:b.greedFactor, gift:b.gift, refill:b.refill, schoolFirst:b.schoolFirst, relayBonus:b.relayBonus, tideBonus:b.tideBonus, boons:b.boons, schoolHit:b.schoolHit, traceBonus:b.traceBonus,traceHit:b.traceHit,duets:b.duets,
        spiritBonus:b.spiritBonus,spiritHit:b.spiritHit,omenBonus:b.omenBonus,omenHit:b.omenHit,extra:b.extra, w:s.w, count:b.lines.length, flat:b.flat, pivotBonus:b.pivotBonus, link:b.link, linkBonus:b.linkBonus, points:b.points,
        gold:b.gold, borrowFactor:b.borrowFactor, effects:b.effects, streakBonus:b.streakBonus,returned:b.returned,tiles:b.tiles,decay:b.decay};
    } else delete next.receipt;
    next.action = Turns.record(move,s.w);
    const before = s;
    const hint=requested.has(s) && routeHint();
    if(hint && !hint.finish && !hint.fuse && hint.i===i && Game.same(s,slot,hint.slot)) {
      const end=Insight.finish(next,hint);
      if(end) {
        followUp.set(next,{finish:true,i:end.cell,slot:end.slot,risk:hint.risk});
        requested.add(next);
      }
    }
    focusAt = i;
    busy = true;
    historyList().push(next);
    if (!s.demo) {
      recordTurn(next,b);
      persist(); // atomic checkpoint before optional animation
    }
    lastNotice = null;
    stats(previousRecord);
    try {
      const placed = {...before,board:before.board.slice(),borrow:[],lastBlack:i,threat:null};
      placed.board[i] = b.type;
      if(liveSpirit(before)?.slot===slot) placed.spirit={...before.spirit,i,slot:null};
      paint(placed,i,true);
      skillCue({piece:b});
      Sfx.play('black',false,xy(i,before).map(v=>v/100));
      if(!quick && !reduce.matches && typeof Radiance!=='undefined')Radiance.prepareArt?.();
      stockUI(before.bag.length - 1);
      if (b.points) {
        const award=Moments.explain(b,before,next);
        const title=b.tideBonus?'逐浪初潮':b.relayBonus===400?'强化传势':award.title;
        lastNotice=[title+' · +'+fmt(b.points),keyGains(b)+' · 返 '+b.returned+' 颗','spark'];
        // Don't reveal the final total in the notice before the last beat.
        phase('连五计分',b.lines.length>1 ? b.lines.length+' 条线 · 交点只回收一次' :
          '连成 '+b.lines[0].length+' 子 · 每条线 100 分','spark');
        await wait(80);
        await settle(b,false,award,newPeak);
        if(next.event?.reclaimed) lastNotice[1]='取回押子 +1 · '+lastNotice[1];
        const cue=lineNotice(next);
        if(cue) lastNotice=[lastNotice[0],cue,'spark',true];
        phase(lastNotice[0],lastNotice[1],lastNotice[2]);
        $('score').textContent = next.score.toLocaleString('en-US');
        if (!reduce.matches) $('score').animate?.([
          {color:'#fffdea',textShadow:'0 0 22px #f8c163',transform:'scale(1.08)'},
          {transform:'scale(1)'}
        ], {duration:400,easing:'ease-out'});
        $('clears').textContent = next.clears;
        stockUI(before.bag.length + b.net + (next.event?.reclaimed||0));
      } else {
        const cue={interrupted:'阻断预告，白棋停一手。',redirected:'预告点被占，白棋正在改走。',blocked:'白棋无处可下。',ended:'余子已尽。'};
        const shape=coaching() && !next.over && !b.stops && Insight.shape(before,i,slot);
        if (shape) {
          traceShape(shape,false);
          Sfx.play(shape.kind,quick || reduce.matches);
          const ends=shape.ends.filter(j=>Game.legal(next,j));
          const finish=ends.find(j=>Game.preview(next,j)?.points);
          if (finish!=null) shapeNotice=lastNotice=[shapeTitle[shape.kind]+' · 机会还在',coord(finish)+' 可连五。','spark'];
          else if (!w?.lines.length) shapeNotice=lastNotice=[coord(i)+' · 落子形成'+shapeTitle[shape.kind],
            next.lastWhite!=null?'白棋应在 '+coord(next.lastWhite)+'，留意新的空位。':'白棋本手未落子。','hint'];
        }
        phase((shape?shapeTitle[shape.kind]:'黑棋')+' · '+coord(i),cue[next.reply] || '白棋正在应手。');
        await wait(next.reply==='interrupted'?110:230);
      }
      const chain=Moments.chain(historyList());
      const indicate = async (to) => {
        const ms=Impact.show({kind:next.reply,from:xy(before.threat,before),to:xy(to,before),
          lines:Game.threatLines(before).map(line=>[xy(line[0],before),xy(line.at(-1),before)]),
          quick,reduce:reduce.matches,chain});
        await new Promise(resolve=>setTimeout(resolve,ms));
      };
      if (next.reply==='interrupted' && !next.over) {
        phase((chain>1?'连续阻断 ×'+chain:'成功阻断')+' · 再落一子','封锁棋打断了 '+coord(before.threat)+' 的预告。','spark');
        await indicate(i);
      }
      if (w) {
        const resolved = move.beforeExpand || next;
        const response = {...resolved, board:resolved.board.slice(),borrow:[],lastWhite:w.i,threat:null};
        for(const j of w.removed) response.board[j] = 'white';
        paint(response,w.i,true);
        if (next.defense && next.reply!=='redirected' && !reduce.matches) {
          cell(w.i).classList.add('counter');
          if (!b.points) phase('白棋应手 · '+coord(w.i),
            ({guard:'封住了一条成五路线。',block:'挡住了你的连五。',fork:'抢到了双威胁交点。',read:'预判你的下一轮进攻。',counter:'放弃冲四，防你借位反击。'})[next.defense],'hint');
        }
        Sfx.play('white',false,xy(w.i,response).map(v=>v/100));
        if(next.reply==='redirected') {
          phase('白棋改走 '+coord(w.i),coord(before.threat)+' 被占，白棋另选了落点。','hint');
          await indicate(w.i);
        }
        if (w.lines.length) {
          phase('白棋连五','清线后，留意新腾出的空位。','spark');
          await wait(135);
          await settle(w,true);
        } else if (next.reply!=='redirected') await wait(145);
      }
      if (next.adventure) {
        if(infusionName(next) && !next.event.stage && lastNotice)
          lastNotice[1]='普通棋转为'+infusionName(next)+' · '+lastNotice[1];
        await celebrate(next,move.beforeExpand,false,b);
        if(next.event.omenRefresh && !next.event.advance && next.omen && lastNotice)
          lastNotice[1]=skyName(next)+' · '+lastNotice[1];
        if (Game.cascade(next) && b.points && next.clears===30 && !next.over)
          lastNotice=['云海初开 · 连五 30 次',lineNotice(next) || (Game.refill(next)?paceText(next):'再连五 5 次，补 2 颗'),'mountain',!!lineNotice(next)];
      }
    } finally {
      if (move.beforeExpand) focusAt = Math.floor(i/before.w)*next.w+i%before.w;
      s = next;
      slot = 0;
      busy = false;
      render();
      if (!next.over && (b.lightsRelay || (!Game.tideReady(before) && Game.tideReady(next)))) {
        const el=$('relay');
        if (!reduce.matches && el.getClientRects().length)
          el.animate([{transform:'scale(.9)',opacity:.4},{transform:'scale(1.08)',offset:.42},{transform:'scale(1)',opacity:1}],{duration:quick?240:470});
      }
      if ((next.defense || next.reply==='redirected') && next.lastWhite!==null && !reduce.matches) cell(next.lastWhite)?.classList.add('counter');
      if (reopened && !s.over && !s.reward && !s.event?.stage) {
        Sfx.play('three',quick);
        if(!reduce.matches) {
          const cells=Game.lineStatus(before).cells;
          rays.insertAdjacentHTML('beforeend',laneMark(cells,s,()=>.43,'line-reopen'));
        }
      }
      endOrPrompt();
      if (keyboard && !dlg.open) cell(focusAt)?.focus({preventScroll:true});
    }
  }

  // Menus use a native modal so the board cannot take background taps.
  function modal(title, html, actions, closable = true) {
    clearHover();
    $('close').hidden = !closable;
    $('dialogTitle').textContent = title;
    $('body').innerHTML = html;
    $('body').onclick = e => {
      const btn = e.target.closest('[data-act]');
      if (!btn || btn.disabled) return;
      Sfx.unlock();
      const fn = actions[btn.dataset.act];
      if (fn) fn();
    };
    if (!dlg.open) dlg.showModal();
    dlg.scrollTop = 0;
    (dlg.querySelector('.primary') || dlg.querySelector('button:enabled:not([hidden])'))?.focus({preventScroll:true});
  }
  const action = (id,text,primary=false) => `<button data-act="${id}" class="${primary?'primary':'secondary'}">${text}</button>`;
  const row = (...buttons) => '<div class="dialog-actions">'+buttons.join('')+'</div>';
  const close = () => dlg.close();
  function newRun(state) {
    close();
    if(state.intro && !state.demo) parked ??= {states,slot:s.demo?0:slot,focusAt:s.demo?24:focusAt};
    else if(!state.demo) parked=null;
    mode = ''; slot = 0; lastNotice = null;focusAt = 24;
    s = state;
    lastSnapshot='';
    readHigh(Campaign.recordId(s));
    if (s.demo) trialHistory = [s]; else states = [s];
    slot = initialSlot();
    persist(); render(); Sfx.play('start');
  }
  function startMatch(seed, level, goal, chase) {
    preference = level;
    save('level',level);
    const match = Game.create(seed,level);
    if (goal) match.goal=goal;
    else if(chase) match.chase=chase;
    newRun(match);
  }
  function randomRun(level = preference) {
    const seed = window.crypto?.getRandomValues?.(new Uint32Array(1))[0] ?? Date.now();
    startMatch(seed, level);
  }
  const randomSeed = () => window.crypto?.getRandomValues?.(new Uint32Array(1))[0] ?? Date.now() >>> 0;
  const starterName = state => Campaign.starters[state.starter]?.name || '平衡';
  const journeyName = state => state.daily ? '每日同盘' : '山海行';
  const high = state => records[Campaign.recordId(state)] || 0;
  function startJourney({seed = randomSeed(), starter = 'plain', daily, goal, planSchool},chase) {
    const base=Game.adventure(seed,starter);
    const state=daily?Festival.open(base,daily):base;
    if (goal) state.goal=goal;
    else if(chase) state.chase=chase;
    if (Schools.list.some(t=>t.id===planSchool)) state.planSchool=planSchool;
    newRun(state);
  }
  function retryRun() {
    if (s.drill) return startDrill(s.drill,s.advanced);
    if (s.adventure) return startJourney(s,Recap.rematch(s));
    if (s.lockTrial) return lockTrial(s.tryLock);
    if (s.demo) return newRun(Game.demo());
    if (s.intro) return newRun(intro());
    startMatch(s.seed, s.level, s.goal,Recap.rematch(s));
  }
  function festivalNote(day,forecast=false) {
    const rule=Festival.rule(day);
    if(!rule) return '';
    return `<div class="festival-note"><small>${forecast?'明日预告':'每日奇局'}</small>
      <b>${rule.name}</b><p>${rule.description}</p>${forecast?'':'<p class="tip">'+rule.tip+'</p>'}</div>`;
  }
  function journeyMenu(request) {
    readProgress();
    if (request) readHigh(Campaign.recordId(request));
    const chosen = request?.starter ?? 'plain';
    const daily = request?.daily;
    let starter = chosen, planSchool;
    const locked = id => id!==chosen && (request?.goal || Campaign.starters[id].need>progress);
    const switchTo = id => {
      starter = id;
      for (const el of $('origins').children) el.setAttribute('aria-pressed',el.dataset.act === id);
      $('originTip').textContent = Campaign.starters[id].description;
    };
    const actions = {week:()=>leaderboard(Standings.week(daily)),begin:()=>startJourney({...request,starter,planSchool}), back:request ? () => {close();checkDialog()} : () => restart()};
    for(const {id} of Schools.list) actions['study-'+id]=()=>{
      planSchool=planSchool===id?undefined:id;
      $('schoolPlan').innerHTML=study.plan(planSchool);
      $('planSummary').textContent=planSchool?'流派偏好 · '+Schools.list.find(d=>d.id===planSchool).name:'流派偏好 · 可选';
      $('schoolPlan').querySelector('[data-act="study-'+id+'"]').focus({preventScroll:true});
    };
    const origins = Object.entries(Campaign.starters).map(([id,entry]) => {
      actions[id] = () => switchTo(id);
      return `<button data-act="${id}" ${locked(id)?'disabled':''}>${stone(entry.piece)}
        ${entry.name}<small>${locked(id)?(request?.goal?'同盘限定':'连五 '+entry.need+' 次'):'已开放'}</small></button>`;
    }).join('');
    const special=Festival.rule(daily);
    const hint = daily ? festivalNote(daily)+`<p>${daily} · 同一棋袋、棋盘和白棋策略。不限重试次数，每天北京时间零点换盘。</p>
      <p>本机最高 <strong>${high(request).toLocaleString('en-US')}</strong>　·　${special?'全服同一开局':'平衡棋袋'}</p>
      <p class="daily-summary" id="dailySummary">${daily===Campaign.day()?'正在读取同盘榜…':'往日同盘仅供练习，成绩不再上榜。'}</p>` :
      `<p>你执黑，连五得分、回收棋子。连五 3 次过境，补 3 颗。</p>
      <div class="level-head origin-title">选择棋袋 <span>单局最多连五 ${progress} 次</span></div>
      <div id="origins">${origins}</div><p id="originTip"></p>
      ${Campaign.starters[chosen].need > progress ? '<p>本次可借用好友的棋袋，不会永久解锁。</p>':''}`;
    const versus = request?.goal ? `<div class="goal-intro">同盘目标 <b>${fmt(request.goal)}</b> 分</div>` : '';
    const tomorrow=daily===Campaign.day()?Standings.shift(daily,1):null;
    const teaser=tomorrow && Festival.rule(tomorrow)?'<details class="tomorrow"><summary>明日奇局 · '+Festival.rule(tomorrow).name+'</summary>'+festivalNote(tomorrow,true)+'</details>':'';
    modal(daily ? '每日同盘' : request ? '同盘挑战 · '+request.seed : '山海行',versus+hint+teaser+
      (daily?'<button class="week-link" data-act="week">七日论剑 · 同盘最高三天计分 ›</button>':'')+
      `<details class="fold opening-plan"><summary id="planSummary">流派偏好 · 可选</summary><div id="schoolPlan">${study.plan()}</div></details>
        ${((s.turn || s.fused) && !s.over) || s.demo?'<p class="new-note">开始后将替换当前对局，保留纪录与已解锁棋袋。</p>':''}`+
      row(action('back',request?'返回原局':'返回'),action('begin',request?'开始挑战':'开始冒险',true)), actions);
    if (!daily) switchTo(starter);
    else if(daily===Campaign.day()) {
      const el=$('dailySummary');
      tables.read(daily).then(data=>{el.textContent='同盘榜 · '+dailySummary(data)})
        .catch(()=>{el.textContent='暂时无法读取同盘榜，可继续挑战。'});
    }
  }
  function closet(back=backToPlay) {
    const {html,actions}=wardrobe.panel();
    modal('棋士收藏',html+row(action('back','完成',true)),{...actions,back});
  }
  function collectionLink(state) {
    const earned=newSets.get(state);
    const text=earned?.length?'新收藏 · '+earned.join('、'):'棋士收藏'+(wardrobe.title()?' · '+wardrobe.title():'');
    return '<button class="kit-link" data-act="closet">'+icon('prize')+'<span>'+text+'</span><i class="inspect"></i></button>';
  }
  function careerPanel(id=Journey.mode(s), back=close) {
    const key=id==='daily'?Campaign.recordId(Campaign.daily()):id;
    readHigh(key);
    readProgress();
    const {html,challenge}=career.panel(id,records[key]);
    const actions={back,closet:()=>closet(()=>careerPanel(id,back)),again:()=>challenge.adventure?journeyMenu(challenge):classicMenu(challenge)};
    for (const name of Object.keys(Journey.labels)) actions[name]=()=>{
      careerPanel(name,back);
      $('body').querySelector('.career-modes [aria-pressed=true]').focus({preventScroll:true});
    };
    modal('棋手生涯',collectionLink(s)+html+(id==='adventure'||id==='daily'?collection():'')+
      row(action('back',back===checkDialog?'返回结算':back===close?'回到棋局':'返回',!challenge),
        challenge?action('again','再战纪录局',true):''),actions);
  }
  function restart() {
    if (busy) return;
    const today = Campaign.daily();
    readHigh(Campaign.recordId(today));
    const entry = (id,symbol,title,desc) => `<button class="option route ${id}" data-act="${id}">${icon(symbol)}<span><strong>${title}</strong>${desc}</span></button>`;
    modal('新一局',
      entry('journey','mountain','山海行','过境补给 · 自动扩盘 · 白棋逐步变强') +
      entry('daily','sun','每日同盘',(Festival.rule(today.daily)?.name||today.daily)+'　最高 '+high(today).toLocaleString('en-US')) +
      entry('classic','grid','自由对局','休闲、标准、高手，固定白棋难度') +
      opponentNote()+
      `<p class="seed-note">当前 · ${s.adventure ? journeyName(s) : levelName(s)+'局'}　种子 ${s.seed}</p>`+
      entry('trials','attempt','两手试炼','棋诀共鸣、借位、封锁 · 不影响原局')+
      row(action('intro','教学局'),action('same','同局重试'),action('back','继续本局')),
      {journey:()=>journeyMenu(),daily:()=>journeyMenu(Campaign.daily()),classic:()=>classicMenu(),
        trials:trialMenu,intro:tutorialMenu,same:()=>s.turn && !s.over && !s.demo ? modal('同局重试',
          opponentNote()+'<p>从同一开局重新挑战，替换当前进度。最高分和已解锁的棋袋会保留。</p>'+
          row(action('back','返回原局'),action('begin','重新开始',true)),
          {back:()=>{close();checkDialog()},begin:retryRun}) : retryRun(),back:()=>{close();checkDialog()}});
  }
  function trialMenu() {
    const option=(id,symbol,title,hint)=>`<button class="option route" data-act="${id}">${icon(symbol)}<span><strong>${title}</strong>${hint}</span></button>`;
    modal('两手试炼','<p>每题两手，随时可以返回原局。试炼不计入纪录、解锁或排名。</p>'+
      option('school','spark','金乌破阵','等白棋腾出空位，一手打出破釜和金乌绝学。')+
      option('harmony','prize','山海同鸣','用最后一次机会化龙、寻宝，借位收下 3,680 分。')+
      option('trace','spark','精准回锋','同一排棋，两端收尾为什么差 400 分？')+
      option('spirit','water','月魂初醒','全是普通棋，怎样多拿 240 分？')+
      option('epic','prize','万象归一','两条斜线，四重倍率，亲手打破一万分。')+
      option('last','attempt','绝境借位','只剩 2 颗，怎样借白棋之手收回 7 颗？')+
      option('link','water','借势回春','只学续航棋诀，也能一手得 1,000 分。')+
      option('tide','water','顺水推舟','同一个落点，为什么能从 200 分变成 800 分？')+
      option('skills','spark','棋诀共鸣','一手触发三门棋诀，看看 1,800 分是怎么算的。')+
      option('peak','spark','一手千钧','借白棋清线，用一颗普通棋拿 1,200 分。')+
      option('chain','attempt','连续阻断','抓住两个预告点，让白棋连续停两手。')+
      option('lock','hint','封锁试炼','试试普通棋和封锁棋有什么区别。')+
      option('borrow','grid','借位试炼','借位补上十字交点，同时连成两线。')+
      row(action('back','返回棋局',true)),{school:()=>startDrill('school'),harmony:()=>startDrill('harmony'),epic:()=>startDrill('epic'),spirit:()=>startDrill('spirit'),trace:()=>startDrill('trace'),last:()=>startDrill('last'),link:()=>startDrill('link'),tide:()=>startDrill('tide'),skills:()=>startDrill('skills'),peak:()=>startDrill('peak'),chain:()=>startDrill('chain'),
        lock:()=>lockTrial(),borrow:()=>newRun(Game.demo()),back:close});
  }
  function startDrill(key,advanced=false) {
    showHints=true;
    const trial=Moments.trial(key);
    if(key==='school' && advanced) trial.advanced=true;
    newRun(trial);
  }
  function drillTarget() {
    if(trialDone()) return null;
    if(s.drill==='school') return !drillStep()?(s.advanced?41:32):s.borrow.includes(9) && Game.legal(s,9)?9:null;
    if(s.drill==='harmony') return !drillStep()?40:s.borrow.includes(8) && s.lastBlack===40?8:null;
    if(s.drill==='epic') return !drillStep()?37:s.borrow.includes(19) && s.lastBlack===37?19:null;
    if(s.drill==='spirit') return !drillStep()?4:s.borrow.includes(18)?18:null;
    if(s.drill==='trace') return !drillStep()?19:s.borrow.includes(15) && [14,19].includes(s.lastBlack)?15:null;
    if(s.drill==='last') return !drillStep() ? 48 : s.lastBlack===48 && s.borrow.includes(50) ? 50 : null;
    if(s.drill==='link') return drillStep()===0 ? 12 : s.borrow.includes(36) && s.lastBlack===12 ? 36 : null;
    if(s.drill==='tide') return drillStep()===0 ? 27 : s.borrow.includes(26) && Game.legal(s,26) ? 26 : null;
    if(s.drill==='skills') return drillStep()===0 ? 17 : s.borrow.includes(24) && s.lastBlack===17 ? 24 : null;
    if(s.drill==='chain') return s.threat;
    return s.turn===4 ? 34 : s.borrow.includes(18) && s.lastBlack===34 ? 18 : null;
  }
  function drillStatus() {
    if (trialDone()) return phase('试炼结束','点「再试一次」重玩，或返回棋局。','attempt');
    const info=Moments.drills[s.drill];
    const title=info.name+' · 第'+(drillStep()===0?'一':'二')+'手';
    if(!showHints) return phase(title,s.advanced?'借位触发金乌绝学，单手拿到 1,700 分。':info.goal+'。','attempt');
    const target=drillTarget();
    if(s.drill==='school') {
      const start=s.advanced?'G6':'E5';
      if(!drillStep()) return phase(s.advanced?'进阶 · 挑战 1,700 分':title,
        s.advanced?'普通棋下 G6，接长斜线，等白棋清线。':'普通棋下 E5，让白棋清线，把余子降到 8 颗。','spark');
      if(target!==9 || (s.advanced && s.lastBlack!==41))
        return phase('再想想第一手','点悔棋，先在 '+start+' 放普通棋，等白棋清线。','hint');
      return phase('金乌成型 · 破釜就绪',s.lastBlack===41?
        '翻倍棋下 C2，连上 G6，借位再翻倍。':'翻倍棋下 C2，斜穿 B1 金脉，发动金乌绝学。','spark');
    }
    if(s.drill==='harmony') {
      if(!drillStep()) return phase(title,s.bag[slot]==='gold'?'翻倍棋下 F6 金脉，下一手用普通棋借位。':'先用普通棋下 F6 金脉，等白棋清线。','spark');
      if(target!==8) return phase('错过借位','点悔棋，先在 F6 的金脉放一颗普通棋。','hint');
      return phase('寻宝 · 最后一手',s.board[40]==='gold'?'翻倍棋已在 F6，用普通棋下 B2 借位化龙。':'翻倍棋下 B2，斜穿 D4 点睛棋和 F6 金脉。','spark');
    }
    if (s.drill==='epic') {
      if(!drillStep()) return phase(title,'先用普通棋下 F5，等白棋腾出 D3。','spark');
      if(target!==19) return phase('差一点','点悔棋，先用普通棋下 F5。','hint');
      if(s.board[37]==='gold') return phase(title,'翻倍棋已在斜线上，普通棋下 D3 即可。','spark');
      return phase(title,s.bag[slot]==='gold'?'把翻倍棋下在 D3，看两条斜线一起结算。':'选择翻倍棋，落在交点 D3。','spark');
    }
    if (s.drill==='spirit') {
      if(!drillStep()) return phase(title,'选第一颗青环灵棋，下 E1 借位觉醒。','spark');
      return s.spirit?.form==='moon' && target===18 ? phase(title,'月魂回到手里了！用它下 E3 再借位。','spark') :
        phase('先唤醒月魂','点悔棋，先用第一颗青环灵棋下 E1。','hint');
    }
    if (s.drill==='trace') {
      if(!drillStep()) return phase(title,s.bag[slot]==='normal'?'普通棋下 F3，等白棋清掉金痕上的 B3。':'先留住翻倍棋，用普通棋下 F3。','spark');
      if(target!==15) return phase('试试另一端','悔棋，用普通棋下 F3，让白棋走 B2。','hint');
      if(s.board[s.lastBlack]==='gold') return phase(title,'翻倍棋已在横线上，普通棋补上 B3。','spark');
      return phase(title,s.bag[slot]==='gold'?'用翻倍棋下 B3，借位和金痕交点都能得分。':'选翻倍棋，下在金痕与横线的交点 B3。','spark');
    }
    if (s.drill==='last') {
      if(!drillStep()) return phase(title,'只剩 2 颗。先下 A7，让白棋在 C6 连五。','attempt');
      return target===50 ? phase(title,'白棋腾出了 C7。用最后一颗棋补上缺口。','spark') :
        phase('再想一手','点「悔棋」，先下 A7，别堵住 C6。','hint');
    }
    if (s.drill==='link') {
      if(!drillStep()) return phase(title,s.bag[slot]==='normal'?'普通棋下 F2，等白棋清空第 6 行。':'先留住翻倍棋，用普通棋下 F2。','spark');
      if(target!==36) return phase('换一种铺法','点悔棋，试着下在 F2。','hint');
      return phase('借势回春 · 第二手',s.bag[slot]==='gold' || s.board[12]==='gold' ?
        '落在 B6，让生生不息的加分也翻倍。':'换翻倍棋下 B6，可得 1,000 分。','spark');
    }
    if (s.drill==='tide') {
      if(drillStep()===0) return phase(title,'先下金脉 G4，放行白棋。也可先堵 F6 作比较。','attempt');
      if(target!==26) return phase('换一种铺法','点悔棋，尝试下 G4。','hint');
      const p=Game.preview(s,26,slot);
      if(!p?.points) return phase('换一种铺法','点悔棋，尝试下 G4。','hint');
      return phase(p.borrow?'F4 · 借位 ×2':'F4 · 只能连五',
        (s.bag[slot]==='gold'?'翻倍棋下 F4，可得 '+p.points+' 分。':'选第三颗翻倍棋，下在 F4。'),'spark');
    }
    if(s.drill==='skills'){
      if(drillStep()===0) return phase(title,s.bag[slot]==='gold'?'翻倍棋下 D3，等白棋腾出 D4。':'先选翻倍棋，再点 D3。','spark');
      if(target===24 && s.board[17]==='gold') return phase('棋诀共鸣 · 第二手','普通棋下 D4，借位连成十字，触发三门棋诀。','spark');
      return phase('换一种铺法','点「悔棋」，试试用翻倍棋下 D3。','hint');
    }
    if(s.drill==='peak'){
      if(s.turn===4) return phase(title,s.bag[slot]==='gold'?'翻倍棋下 G5，让白棋在 E2 连五。':'选第一颗翻倍棋，放在金脉 G5。','spark');
      if(target===18 && s.board[34]==='gold') return phase('借位机会 · E3','普通棋下 E3，串起两处金脉和翻倍棋。','spark');
      if(target===18) return phase(title,'E3 可借位。想破千，悔棋后改用翻倍棋下 G5。','hint');
      return phase('错过了借位','点「悔棋」，试试翻倍棋下 G5。','hint');
    }
    if(s.turn===5 && s.reply!=='interrupted') return phase('白棋已经应手','点「悔棋」，试试用封锁棋阻断 F2。','hint');
    return phase(title,target===null?'预告已消失，悔棋后试试封住 F2。':
      (s.turn===5?'再用封锁棋下 ':'用封锁棋下 ')+coord(target)+'，打断白棋的预告。','attempt');
  }
  function drillResult() {
    const isPeak=s.drill==='peak', count=Moments.chain(trialHistory);
    const items=Moments.list(trialHistory), top=Moments.best(items);
    if(s.drill==='school') {
      const hit=top?.black.schoolHit?.id==='gold';
      const borrowed=hit && top.points===1700 && top.black.borrow;
      const ok=hit && (!s.advanced || borrowed);
      const text=borrowed?'斜线连上了刚下的 G6，借位再翻一倍。金乌绝学在倍率算完后加 100 分。':
        s.advanced?'先用普通棋下 G6，等白棋清线。翻倍棋下 C2 连上 G6，借位多拿 800 分。':
        ok?'流金与破釜让金乌成型。翻倍棋穿过金脉，绝学再加 100 分。换个起点，试试借位多拿 800 分。':
        '普通棋下 E5，等白棋清线。选翻倍棋落 C2，斜穿 B1 金脉。若改用普通棋，只能拿到 400 分。';
      const math=hit && (borrowed || top.points===900)?
        '<div class="review-math"><span>连五 100 ＋ 金脉 100</span><strong><span>× 2 翻倍</span> <span>× 2 破釜</span>'+
        (borrowed?' <span>× 2 借位</span>':'')+' <span>＋ 100 金乌</span> <span>＝ '+fmt(top.points)+' 分</span></strong></div>':'';
      const advance=ok && !borrowed;
      return modal(borrowed?'进阶达成 · 金乌破阵':ok?'试炼成功 · 金乌破阵':'再试一次',
        '<b class="big">'+fmt(s.score)+' 分</b><p>'+text+'</p>'+math+
        bestLink(top)+'<p class="note">取自平衡棋袋 1 号开局。原局和排名不受影响。</p>'+
        row(action('back','返回棋局',borrowed),action('again',advance?'挑战 1,700 分':'再试一次',!borrowed)),
        {back:returnToRun,again:()=>startDrill('school',advance || s.advanced),best:()=>review(items,top,drillResult)});
    }
    if(s.drill==='harmony') {
      const ok=top?.points===3680 && top.black.boons?.length===2;
      return modal(ok?'试炼成功 · 山海同鸣':'再试一次','<b class="big">'+fmt(s.score)+' 分</b><p>'+
        (ok?'D4 化龙，F6 寻宝。最后一手完成奇遇，取回押子。翻倍、借位与贪狼叠到 8 倍。':
          '普通棋落 F6，再用翻倍棋落 B2，借位穿过 D4 与 F6。')+'</p>'+
        (ok?'<div class="review-math"><span>300 × 8 <span>＋ 5 连击 100</span> <span>＋ 流星雨 300</span> <span>＋ 回锋 300</span></span><strong><span>＋ 化龙 180</span> <span>＋ 寻宝 400</span> <span>＝ 3,680 分</span></strong></div>':'')+
        bestLink(top)+'<p class="note">取自长青棋袋 676 号开局。试炼不影响原局和排名。</p>'+
        row(action('again','再试一次',!ok),action('back','返回棋局',ok)),
        {back:returnToRun,again:()=>startDrill('harmony'),best:()=>review(items,top,drillResult)});
    }
    if(s.drill==='epic' || s.drill==='spirit') {
      const epic=s.drill==='epic';
      const ok=epic?top?.points>=10000:top?.black.spiritHit?.form==='moon' && top.black.spiritBonus===240;
      const text=epic?(ok?'两条斜线经过金脉，触发飞星、临渊。翻倍、揽月、破釜与贪狼叠到 24 倍，再加两组合鸣。':
        '先用普通棋下 F5，等白棋在 D2 清线。再用翻倍棋落在 D3，连接两条斜线。'):
        (ok?'E1 借位让灵棋觉醒。E3 再次借位，月魂多得 240 分。灵印已经用完。':
        '两手都选第一颗带环的棋子。先下 E1 唤醒月魂，再下 E3 兑现它。');
      const math=epic?'500 × 24 ＋ 120 ＋ 180 = 12,300 分':'首手 300 ＋ 次手（200 ＋ 25 ＋ 240）= 765 分';
      return modal(ok?'试炼成功 · '+Moments.drills[s.drill].name:'再试一次',
        '<b class="big">'+fmt(s.score)+' 分</b><p>'+text+'</p>'+
        (ok?'<div class="review-math"><strong>'+math+'</strong></div>':'')+
        bestLink(top)+'<p class="note">预设残局，仅供练习。原局与纪录已保留。</p>'+
        row(action('again','再试一次',!ok),action('back','返回棋局',ok)),
        {back:returnToRun,again:()=>startDrill(s.drill),best:()=>review(items,top,drillResult)});
    }
    if(s.drill==='trace') {
      const ok=top?.black.traceHit?.precise && top.points===600;
      return modal(ok?'试炼成功 · 精准回锋':'再试一次',
        '<b class="big">'+fmt(s.score)+' 分</b><p>'+(ok?
        (top.before.lastBlack===19?'收尾选 G3 只能拿 200 分。':'')+'下 B3 借位，再落中金痕，接回上一条线的 200 分。':
        '先用普通棋下 F3，等白棋在 B2 连五清线，再把翻倍棋落在 B3。')+'</p>'+
        (ok?'<div class="review-math"><strong>100 × 2 翻倍 × 2 借位 ＋ 200 回锋 = 600 分</strong></div>':'')+
        bestLink(top)+'<p class="note">取自 63 号开局第 11、12 手。原局已保留。</p>'+
        row(action('again','再试一次',!ok),action('back','返回棋局',ok)),
        {back:returnToRun,again:()=>startDrill('trace'),best:()=>review(items,top,drillResult)});
    }
    if(s.drill==='last') {
      const ok=top?.black.borrow && top.black.returned===7 && top.points===500;
      return modal(ok?'试炼成功 · 绝境借位':'再试一次',
        '<b class="big">'+fmt(s.score)+' 分</b><p>'+(ok?
        '最后一颗棋连成七子。生生不息回收 5 颗，厚积薄发再补 2 颗。':
        '先下 A7。等白棋在 C6 连五、腾出 C7，再下 C7。')+'</p>'+
        (ok?'<div class="review-math"><span>连五 100 ＋ 联动 150</span><strong>250 × 2 借位 = 500 分 · 回收 7 颗</strong></div>':'')+
        bestLink(top)+'<p class="note">取自 1 号开局的第 74、75 手。原局已保留。</p>'+
        row(action('again','再试一次',!ok),action('back','返回棋局',ok)),
        {back:returnToRun,again:()=>startDrill('last'),best:()=>review(items,top,drillResult)});
    }
    if(s.drill==='link') {
      const ok=top?.black.link==='heal' && top.points===1000;
      return modal(ok?'试炼成功 · 借势回春':'再试一次',
        '<b class="big">'+fmt(s.score)+' 分</b><p>'+(ok?
        '永恒棋留在盘上，移走 4 颗。生生不息让回收从 2 颗变成 3 颗，借位触发联动。':'先用普通棋下 F2，白棋清线后，用翻倍棋补 B6。')+'</p>'+
        (ok?'<div class="review-math"><span>连五 100 ＋ 联动 150</span><strong>250 × 2 借位 × 2 翻倍 = 1,000 分</strong></div>':'')+
        bestLink(top)+'<p class="note">第 90 号开局 · 第 18、19 手。原局已保留。</p>'+
        row(action('again','再试一次',!ok),action('back','返回棋局',ok)),
        {back:returnToRun,again:()=>startDrill('link'),best:()=>review(items,top,drillResult)});
    }
    if(s.drill==='tide') {
      const ok=top?.i===26 && top.points===800 && top.black.borrow;
      const blocked=trialHistory[1]?.action?.i===40;
      const reason=ok?'金脉让基础分升到 200。F4 连上 G4，借位和翻倍棋各翻一倍。':
        blocked?'堵住 F6 后，白棋改走 F1。F4 仍能连五，但连不上你的 F6，也没经过 G4 金脉。':
        '先用普通棋下 G4，等白棋腾出 F4，再选第三颗翻倍棋下 F4。';
      return modal(ok?'试炼成功 · 顺水推舟':'再试一次',
        '<b class="big">'+fmt(s.score)+' 分</b><p>'+reason+'</p>'+
        '<div class="tide-compare"><span>堵 F6，再下 F4<b>100 × 2 = 200</b></span><span>铺 G4，再下 F4<b>200 × 2 × 2 = 800</b></span></div>'+
        '<p class="note">两条路线都用翻倍棋收尾。试炼不计入排名，原局已保留。</p>'+bestLink(top)+
        row(action('again',ok?'换种下法':'再试一次',!ok),action('back','返回棋局',ok)),
        {back:returnToRun,again:()=>startDrill('tide'),best:()=>review(items,top,drillResult)});
    }
    if(s.drill==='skills') {
      const ok=top?.black.gold && ['echo','moon','cross'].every(id=>top.black.effects.includes(id));
      const detail=ok ?
        '<strong>留影</strong>　D4 留场，双线 200 分再加 100。<br><strong>揽月</strong>　借位 ×3，叠加翻倍棋 ×2。<br><strong>回天</strong>　多收回 3 颗，共回收 '+top.black.returned+' 颗。<br>（200 + 100）× 2 × 3 = 1,800 分' :
        '先用翻倍棋下 D3。等白棋腾出交点，再用普通棋下 D4，留影、揽月和回天就会一起生效。';
      return modal(ok?'试炼成功 · 棋诀共鸣':'再试一次','<b class="big">'+fmt(top?.points||0)+' 分</b><p>'+detail+'</p>'+
        bestLink(top)+'<p class="note">试炼不计入排行，原局已保留。</p>'+
        row(action('back','返回棋局',ok),action('again','再试一次',!ok),action('other','换试炼')),
        {back:returnToRun,again:()=>startDrill('skills'),other:trialMenu,best:()=>review(items,top,drillResult)});
    }
    const ok=isPeak?s.peak>=1000:count>=2;
    const detail=isPeak ? ok ? '连五 100 分，两处金脉再加 200 分。翻倍棋和借位各乘 2。' :
      '翻倍棋先下 G5，等白棋腾出 E3，再用普通棋补齐斜线。' : ok ?
      '两次封住预告点，白棋连续两手都没能落子。实战中你还能再下一手。' :
      '先用封锁棋打断 F2，再看下一次预告。两手都要让封锁棋留在盘上。';
    modal(ok?'试炼成功':'再试一次',`<b class="big">${isPeak ? fmt(s.peak)+' 分': '阻断 ×'+count}</b>
      <p>${detail}</p>`+bestLink(top)+'<p class="note">第 '+s.seed+' 号开局 · 第 5、6 手。原局和纪录均已保留。</p>'+
      row(action('back','返回棋局'),action('again','再试一次',!ok),action('other',isPeak?'试试连封':'试试破千',ok)),
      {back:returnToRun,again:()=>startDrill(s.drill),other:()=>startDrill(isPeak?'chain':'peak'),best:()=>review(items,top,drillResult)});
  }
  function lessonUI() {
    const choose=lockStep(s) && !mode && !busy && lessonTarget()===null;
    $('hand').classList.toggle('learn-lock',!!choose);
    if (choose) $('hand').querySelector('[data-slot="1"]').setAttribute('aria-label','封锁棋，先选这颗');
    board.classList.toggle('learn-point',!!((s.intro || s.demo) && !busy && board.querySelector('.goal')));
    $('compareLesson').hidden=!(s.intro && lessonResult());
    $('compareLesson').disabled=busy;
  }
  $('compareLesson').onclick=()=>{
    if (!s.intro || busy || dlg.open || !lessonResult()) return;
    // Replay only the last turn. Preserve the exact reward choice, hand and parked game.
    const type=s.reply==='interrupted'?'normal':'lock';
    states.pop();
    s=states.at(-1);
    comparedLesson=s;
    slot=s.bag.indexOf(type);
    focusAt=lessonTarget();
    lastNotice=null;
    render(); Sfx.play('undo');
  };
  function lockTrial(useLock=false) {
    // The same real opening as the tutorial. Practice never writes to saved history.
    const fifth=Game.play(intro(),36,1).state;
    const trial=Game.upgrade(fifth,'echo');
    Object.assign(trial,{demo:true,intro:false,lockTrial:true,tryLock:useLock});
    newRun(trial);
  }
  function compareLock() {
    const first=trialHistory.find(t=>t.turn===6);
    lockTrial(first ? first.action?.type!=='lock' : s.bag[slot]!=='lock');
  }
  function tutorialMenu() {
    modal('教学局','<p>棋盘上已有四颗黑棋。试试用翻倍棋连五，再选一门棋诀。点「返回棋局」或刷新页面就能回到原局，教学不计入纪录。</p>'+
      row(action('back','返回原局'),action('begin','开始教学',true)),
      {back:()=>{close();checkDialog()},begin:()=>newRun(intro())});
  }
  function roadmap() {
    if (!s.adventure || busy) return;
    const route = ['初入松间','听泉','过涧','登峰','问月','无尽'];
    const opponent=rivals[Game.rival(s)];
    const levelsAt = [standardOpening(s)?'标准':'休闲','标准','标准','高手','高手','高手'];
    const rows = [0,3,6,10,15,21].map((at,i) => {
      const current = Math.min(5,s.stage)===i;
      const gift = i ? `补 ${Game.supply({...s,stage:i-1})} 颗${i===2 || i===3 ? ' · 扩盘':''}` : states[0].bag.length+' 颗';
      return `<li class="${current?'here':s.stage>i?'past':''}"><span>${route[i]}</span><span>${i?at+' 次':'开局'}</span>
        <span>${gift}</span><span>${opponent ? rivalName({...s,stage:i===5?Math.max(s.stage,i):i}) : levelsAt[i]}</span></li>`;
    }).join('');
    modal(journeyName(s) + ' · ' + Campaign.stage(s.stage),
      festivalNote(s.daily)+`<p>${s.daily || '种子 '+s.seed}　·　${Festival.rule(s.daily)?.name || starterName(s)+'棋袋'}　·　${s.w} × ${s.h}</p>
      ${opponent?'<p class="opponent"><strong>白棋 · '+opponent[0]+' · '+levels[s.level][0]+'</strong>　'+opponent[1]+'</p>':''}
      <ol class="route-list"><li><span>境界</span><span>连五</span><span>补给</span><span>白棋</span></li>${rows}</ol>
      ${opponent?'<p>每过一境按攻势、截路、稳守轮换。'+(standardOpening(s)?'松间起为标准，听泉起更重封堵':'听泉起升至标准')+'，登峰起为高手。</p>':''}
      <p>下一次补给 · ${giftNote(s)}${s.rulesVersion>=32?'无尽第 23、26 次补给，第 28、31、35 次可补至 12 颗。第 28 次保底 1 颗，第 35 次保底 2 颗。此后每 7 次补给。':Game.cascade(s)?'无尽在第 23、26 次补给，第 28 次提前补 1 颗，第 30 次见云海，第 35 次补 2 颗，此后每 7 次补给。':Game.routes(s)?'进入无尽后，累计连五 23、26、35 次获得补给，之后每 7 次补给一次。':'进入无尽后，每 7 次连五补给一次。'}累计连五 15、21、28 次后，每次回收分别减少 1、2、3 颗。</p>
      <p>每次过境都会补充金脉与泉眼。连五经过金脉，基础分加 100，经过泉眼多拿 1 颗。每处用一次，白棋不消耗。</p>`+
      supplyPlan()+opponentNote()+row(action('share','分享战绩'),action('back','继续本局',true)),{share:shareDialog,back:close});
  }
  const tables=Standings.cache(Rank.list);
  const todayBoard=()=>Standings.ordinary(Campaign.day());
  const rankBoard=()=>s.daily || todayBoard();
  const labelOf=board=>board==='journey'?'历史总榜':board===todayBoard()?'今日榜':board.startsWith('day:')?'往日榜':'每日同盘';
  const compatible=new WeakMap(), posts=Submission.create(load,save);
  const finishId=()=>[Date.now(),randomSeed(),randomSeed()].join('-');
  // Only runs from before submission receipts were introduced may be
  // reconciled with an existing public best. Never infer it for a new run.
  function recognizeOldFinish(board) {
    if(!s.over || !s.adventure || s.finishId || posts.get(s) || board!==rankBoard()) return;
    const data=tables.get(board), mine=data?.mine;
    if(!Standings.valid(mine) || mine.seed!==s.seed || mine.starter!==s.starter ||
       mine.score!==s.score || mine.turn!==s.turn || mine.clears!==s.clears ||
       mine.streak!==s.bestStreak) return;
    s.finishId=finishId();
    persist();
    posts.remember(s,board);
    refreshFinish();
  }
  function eligible() {
    if(s.demo || s.intro || !s.adventure || !s.over || s.score<=0 || (s.daily && s.daily!==Campaign.day())) return false;
    if(oldEconomy()) return false;
    if(!oldOpponent()) return true;
    if(!compatible.has(s)) {
      try {Replay.encode(states);compatible.set(s,true)} catch {compatible.set(s,false)}
    }
    return compatible.get(s);
  }
  const backToPlay = () => {close();checkDialog()};
  const autoName = () => {
    const pref=load('autoRank',null);
    return pref?.enabled===true && Rank.validName(pref.name) ? pref.name:'';
  };
  // A late response from another tab must not re-enable an opt-out.
  const setAuto = name => save('autoRank',{enabled:!!name,name,revision:randomSeed()});
  function dailySummary(data) {
    if(!data) return '查看同盘';
    if(!data.count) return '等你首登';
    const best=data.leaders[0]?.score;
    return fmt(data.count)+' 人'+(Standings.valid(data.leaders[0])?' · 最高 '+fmt(best):'');
  }
  function distance(gap,target) {
    return gap?'距'+target+'差 '+fmt(gap)+' 分':'与'+target+'同分';
  }
  function outlook(board,short=false) {
    const data=tables.get(board), est=Standings.estimate(s,data);
    if (!est) return data?.count ? fmt(data.count)+' 人上榜':data?'等你首登':'查看排名';
    if(est.retained) return '最佳第 '+est.rank+' 名'+(!short?' · 再得 '+fmt(data.mine.score-s.score+1)+' 分破纪录':'');
    if (!est.rank) return est.cutoff!==null ? distance(est.cutoff,'前 30'):'查看排名';
    const bits=['预估第 '+est.rank+' 名'];
    if(est.passed) bits.push('↑'+est.passed);
    if(!short && est.next!==null) bits.push(distance(est.next,'上一名'));
    if(!short && est.top3!==null) bits.push(distance(est.top3,'第三名'));
    return bits.join(' · ');
  }
  let lastSnapshot='';
  function raceStrip() {
    const box=$('duel');
    const race=s.adventure && !s.demo && !s.intro && !s.goal;
    const chase=Recap.chase(s);
    box.classList.toggle('passed',s.score>(s.goal||s.chase));
    box.hidden=!s.goal && !chase;
    if(chase)box.textContent=chase.detail;
    if(!race) {
      if(chase)return;
      if(s.goal && s.adventure && s.over && !s.finishId && !posts.get(s)) {
        const run=s, id=rankBoard();
        tables.read(id).then(()=>{if(s===run) recognizeOldFinish(id)}).catch(()=>{});
      }
      box.textContent=!s.goal?'':s.score>s.goal?'目标 '+fmt(s.goal)+' 分　领先 '+fmt(s.score-s.goal)+' 分':
        s.score===s.goal?'已追平 '+fmt(s.goal)+' 分':'目标 '+fmt(s.goal)+' 分　还差 '+fmt(s.goal-s.score)+' 分';
      return;
    }
    const day=Campaign.day();
    // No per-move requests. Refresh at most once a minute on stage changes.
    const key=[day,s.daily,s.stage].join('/');
    if(key!==lastSnapshot) {
      lastSnapshot=key;
      for(const id of [todayBoard(),day]) {
        tables.read(id).catch(()=>null).then(()=>{
          if(lastSnapshot!==key) return;
          raceStrip();
          recognizeOldFinish(id);
          if(id===rankBoard() && dlg.open && $('finishRank') && !posts.get(s)) {
            const el=$('finishEstimate');
            if(el) el.textContent=tables.get(id)?.count?labelOf(id)+' · '+outlook(id):'';
          }
        });
      }
    }
  }
  function shareRank(board) {
    for(const id of board?[board]:[rankBoard(),'journey']) {
      const data=tables.get(id);
      if(InviteCard.rankText(s,data)) return data;
    }
    return null;
  }
  function receipt(data,history=null,animate=false) {
    if(!Standings.valid(data?.mine)) return '';
    const mine=data.mine, up=Standings.gain(data);
    const crown=data.board===todayBoard() && mine.rank===1 && data.changed && animate;
    const lead=crown?'今日棋圣 · 今日榜':labelOf(data.board);
    const hints=[];
    if(data.changed) hints.push(data.previousRank?'刷新最佳':'首次上榜');
    else hints.push('保留最佳 '+fmt(mine.score)+' 分');
    if(up) hints.push(data.previousRank?'上升 '+up+' 名':'超过 '+up+' 人');
    if(Standings.valid(data.ahead)) hints.push(distance(data.ahead.score-mine.score,'上一名'));
    if(mine.rank>3 && Standings.valid(data.leaders[2])) hints.push(distance(data.leaders[2].score-mine.score,'第三名'));
    if(Standings.valid(history?.mine)) hints.push('历史总榜第 '+history.mine.rank+' 名'+(history.changed?' · 新纪录':' · 保留最佳'));
    return `<div class="rank-receipt ${crown?'crowned':''}"><b>${crown?icon('prize'):''}${lead} 第 ${mine.rank} 名</b>
      <small>${hints.join('　')}</small></div>`;
  }
  function refreshFinish() {
    const el=$('finishRank');
    if(!dlg.open || !el || !s.over) return;
    const focused=el.contains(document.activeElement);
    el.innerHTML=finishRank();
    if(focused) el.querySelector('button:enabled')?.focus({preventScroll:true});
  }
  function finishRank() {
    const info=posts.get(s), board=rankBoard();
    const list=action('rank','在线排行')+(s.daily?action('week','七日论剑'):'');
    if(info?.pending) return '<p class="note">正在复盘核对成绩…</p>'+row(list);
    if(!eligible() && !info?.board) return (s.daily && s.daily!==Campaign.day()?'<p class="note">往日同盘仅供练习，成绩保留在本机。</p>':'')+row(list);
    if(info?.removed) return '<p class="note">已撤下所选榜单的成绩。</p>'+
      row(eligible()?action('post','重新提交'):'',list);
    if(info?.board) {
      const data=tables.get(info.board);
      const text=data?.mine?receipt(data,s.daily?null:tables.get('journey'),false):'';
      return '<p class="submitted">✓ 本局已提交</p>'+text+row(action('rank','查看排行'),s.daily?action('week','七日论剑'):'');
    }
    const tip=info?.error || (tables.get(board)?.count?labelOf(board)+' · '+outlook(board):'');
    return '<p id="finishEstimate" class="note">'+tip+'</p>'+row(action('post','提交成绩'),list);
  }
  // This is the only automatic entry point. Opening a dialog, reloading or
  // reviewing a finished run cannot publish it, even after withdrawal.
  function endOrPrompt() {
    const name=s.over && autoName();
    if(name && eligible() && !posts.get(s)) publish(name,null);
    checkDialog();
  }
  async function publish(name,consent) {
    const run=s, manual=consent!==null, feedback=manual && $('feedback');
    if(!eligible() || !posts.canPost(run)) {
      if(feedback) feedback.textContent=Rank.message(Error(run.daily?'day':'finish'));
      return;
    }
    const revision=load('autoRank',null)?.revision;
    if(!run.finishId) { run.finishId=finishId();persist() }
    posts.begin(run);
    try {
      const all=await Rank.submit(states.slice(),name);
      const data=run.daily?all:all.today;
      if(!Standings.valid(data?.mine) || !Standings.valid(all.mine)) throw Error('network');
      tables.remember(all);
      if(!run.daily) tables.remember(data);
      if(!posts.remember(run,data.board)) throw Error('network');
      let notice='';
      if(manual) {
        save('nickname',name);
        if(consent && revision===load('autoRank',null)?.revision && !setAuto(name)) notice='未能保存自动登榜设置';
      }
      if(s!==run) return;
      raceStrip();
      const here=dlg.open && (manual?feedback.isConnected:$('finishRank'));
      if(here && data.changed && data.mine.rank===1 && data.board===todayBoard()) Sfx.play('rare');
      if(manual && here) {
        leaderboard(data.board,data,'<p class="submitted">✓ 本局已提交</p>'+
          receipt(data,run.daily?null:all,true)+(notice?'<p>'+notice+'</p>':''));
      } else {
        refreshFinish();
        if(here && data.changed && data.mine.rank===1 && data.board===todayBoard()) {
          const block=$('finishRank')?.querySelector('.rank-receipt');
          if(block) block.outerHTML=receipt(data,all,true);
        }
      }
    } catch(err) {
      const error=Rank.message(err);
      if(!posts.get(run)?.pending) return;
      posts.fail(run,error);
      if(manual && feedback.isConnected) {
        feedback.textContent=error;
        for(const el of $('body').querySelectorAll('input,[data-act=post]')) el.disabled=false;
      } else if(s===run) refreshFinish();
    }
  }
  function postScore() {
    if (!eligible() || !posts.canPost(s)) return leaderboard();
    const prior = autoName() || load('nickname','');
    modal('提交成绩',`<p>${s.daily ? s.daily+' · 每日同盘' : '山海行 · 同时参加今日榜和历史总榜'}</p>
      <b class="big">${fmt(s.score)} 分</b><p>${s.turn} 手　连五 ${s.clears} 次　最长 ${Number(s.bestStreak||1)} 连击</p>
      <label class="nickname" for="nickname">公开昵称</label><input id="nickname" autocomplete="off" maxlength="12" placeholder="给自己取个棋名">
      <p id="feedback" role="status">1–12 个汉字、字母、数字、短横线或下划线。同榜重名自动加编号。请勿填写个人联系方式。</p>
      <label class="auto-rank"><input type="checkbox" id="autoRank" ${autoName()?'checked':''}>以后用此昵称自动登榜</label>
      <p class="note">提交会公开昵称、成绩和开局，棋谱仅供服务器复算。每日同盘计入周榜，展示参赛天数、单日最高分和积分。勾选后，本浏览器今后完成山海行和当日同盘时会自动提交，可在排行关闭。各榜独立保留最佳成绩，可分别撤下。清除网站数据后无法管理原纪录。</p>`+
      row(action('back','取消'),action('post','确认登榜',true)),{back:backToPlay,post:()=>{
        const input=$('nickname'), feedback=$('feedback'), name=input.value.trim();
        if(!Rank.validName(name)) {feedback.textContent=Rank.message(Error('name'));input.focus();return}
        const consent=$('autoRank').checked;
        if(!consent && autoName() && !setAuto('')) {
          feedback.textContent=Rank.message(Error('storage'));return;
        }
        for(const el of $('body').querySelectorAll('input,[data-act=post]')) el.disabled=true;
        feedback.textContent='正在复盘核对成绩…';
        publish(name,consent);
      }});
    $('nickname').value=Rank.validName(prior)?prior:'';
    $('nickname').onkeydown=e=>{if(e.key==='Enter' && !e.isComposing) $('body').querySelector('[data-act=post]').click()};
  }
  function rankName(full,self=false) {
    const name=Rank.splitName(full);
    if (!name) return '';
    const tag=name.tag?'<em>'+name.tag+'</em>':'';
    return '<strong class="rank-name"><bdi>'+name.base+'</bdi>'+tag+(self?'<i>我</i>':'')+'</strong>';
  }
  function autoSettings(board) {
    const name=autoName(), back=()=>leaderboard(board);
    modal('登榜设置',(name?`<p>已开启自动登榜 · ${rankName(name)}</p>
      <p>本浏览器完成山海行或当日同盘时将自动提交。关闭后只可手动提交，已上榜的成绩可逐榜撤下。</p>`:
      '<p>当前只手动登榜。终局点「提交成绩」，勾选「以后用此昵称自动登榜」并成功提交，才会开启。</p>')+
      '<p class="note" id="storageNote">山海行一次提交同时参加今日榜和历史总榜。每日同盘同时计入七日论剑，周榜展示参赛天数、单日最高分和积分。公开昵称、成绩和开局，棋谱只用来复盘核分。</p>'+
      row(action('back','返回'),name?action('off','关闭自动登榜',true):''),{back,off:()=>{
        if(setAuto('')) leaderboard(board,null,'<p class="unlock">已关闭自动登榜</p>');
        else $('storageNote').textContent=Rank.message(Error('storage'));
      }});
  }
  function weeklyPanel(data,start,today,actions) {
    const ok=r=>Standings.valid(r) && Rank.splitName(r.name) && Number.isInteger(r.days) &&
      r.days>=1 && r.days<=7 && r.used===Math.min(3,r.days) && Number.isSafeInteger(r.best);
    const me=ok(data.mine)?data.mine:null;
    const days=Standings.calendar(start,today,me);
    const dates=days.map(({date,played,used,future},i)=>{
      const act='weekday'+i;
      if(!future) actions[act]=()=>leaderboard(date);
      const label=future?'未开放':used?'计分':played?'已参加':date===today?'今日':'查看';
      return `<button data-act="${act}" class="${used?'scored':played?'played':''}" ${future?'disabled':''}
        aria-label="${date} ${label}"><small>${'一二三四五六日'[i]}</small><b>${date.slice(8)}</b><small>${label}</small></button>`;
    }).join('');
    const rivals=data.leaders.filter(ok).map(r=>{
      const title=['魁首','榜眼','探花'][r.rank-1] || '';
      return `<div class="rankitem week-row ${me?.rank===r.rank?'mine':''}">
        <b>${r.rank}</b><span>${rankName(r.name,me?.rank===r.rank)}
        <small>${title?'<em>'+title+'</em> · ':''}出战 ${r.days} 天 · 单日最高 ${fmt(r.best)}</small></span>
        <b>${fmt(r.score)}</b></div>`;
    }).join('');
    const gap=me && Standings.valid(data.ahead)?' · '+distance(data.ahead.score-me.score,'上一名'):'';
    const detail=me?`<div class="personal"><span>${rankName(me.name,true)}第 ${me.rank} 名　${fmt(me.score)} 分${gap}
      <small>${me.used} 天计分 · 共 ${me.turn} 手</small></span></div>`:'';
    return `<div class="weekhead"><b>七日论剑</b><span>${start.replaceAll('-','.')} — ${days[6].date.slice(5).replace('-','.')}</span></div>
      <p class="note">每日同盘取最高 3 天相加，参加 1 天即可上榜。北京时间周一换榜。</p>
      <div class="weekdays">${dates}</div>${detail}
      <p class="note">${fmt(data.count)} 人上榜${data.count>30?' · 显示前 30 名':''}　·　同分比计分总手数，再比达成时间。</p>
      ${rivals?'<div class="leaders">'+rivals+'</div>':'<p class="week-empty">这一周还没有同盘成绩</p>'}
      <p class="note">点日期查看同盘榜或撤下该日成绩，周榜会随之重算。</p>`;
  }
  async function leaderboard(board=todayBoard(),cached=null,message='') {
    if(busy) return;
    const today=Campaign.day(), all=board==='journey', weekly=board.startsWith('week:');
    const daily=!all && !weekly && !board.startsWith('day:');
    const date=all?'':daily?board:board.slice(weekly?5:4);
    if(!all && (!Campaign.isDay(date) || date>today)) return;
    const past=!!date && date<(weekly?Standings.monday(today):today), yesterday=Standings.shift(today,-1);
    const select=day=>leaderboard(weekly?Standings.week(day):daily?day:Standings.ordinary(day));
    const tabs=`<div class="ranktabs"><button data-act="today" aria-pressed="${!daily&&!all&&!weekly}">今日榜</button>
      <button data-act="all" aria-pressed="${all}">历史总榜</button>
      <button data-act="day" aria-pressed="${daily}">每日同盘</button>
      <button data-act="week" aria-pressed="${weekly}">七日论剑</button></div>
      <div class="ranktools">${all?'<span>山海行 · 历史最佳</span>':`<input id="rankDate" aria-label="查看日期" type="date" value="${date}" max="${today}">
      <button data-act="flip" class="textbtn">${weekly?past?'回本周':'看上周':past?'回今天':'看昨日'}</button>`}
      <button data-act="settings" class="textbtn">自动登榜 · ${autoName()?'开':'关'}</button></div>`;
    const posted=!!posts.get(s)?.board;
    const controls={back:posted?close:backToPlay,today:()=>leaderboard(),all:()=>leaderboard('journey'),day:()=>leaderboard(Campaign.day()),
      week:()=>leaderboard(Standings.week(daily?date:Campaign.day())),
      flip:()=>select(past?Campaign.day():weekly?Standings.shift(date,-7):yesterday),settings:()=>autoSettings(board),
      refresh:()=>leaderboard(!all && !past?(weekly?Standings.week(Campaign.day()):daily?Campaign.day():todayBoard()):board),post:postScore,
      start:()=>journeyMenu(weekly?Campaign.daily():daily?Campaign.daily(date):null),share:()=>shareDialog(board),
      withdraw:()=>modal('撤下我的成绩',`<p>将从${date?date+' ':''}${labelOf(board)}移除本机的成绩。${daily?'七日论剑将按剩余日期重新计分。':'其他榜单不变。'}当前棋局和本机纪录保留。${autoName()?'自动登榜仍开启，下一局结束时会再次提交。':''}</p>`+
        row(action('no','取消'),action('yes','确认撤下',true))+'<p id="removal" role="status"></p>',
        {no:()=>leaderboard(board),yes:async()=>{
          const run=s, status=$('removal'), btn=$('body').querySelector('[data-act=yes]');
          btn.disabled=true;status.textContent='正在撤下…';
          try {
            const result=await Rank.withdraw(board);
            tables.remember(result);posts.withdraw(run,board);raceStrip();
            if(status.isConnected && dlg.open) leaderboard(board,result,'<p class="unlock">成绩已撤下</p>');
          } catch(err){status.textContent=Rank.message(err);btn.disabled=false}
        }})
    };
    const post=eligible() && !!s.finishId && posts.primary(s) && !weekly && !past && (s.daily?board===s.daily:!daily);
    modal('在线排行',tabs+`<div id="ranking" aria-live="polite"><p class="loading">载入榜单中…</p></div>`+
      row(action('back',posted?'回看棋盘':'返回',posted),action('refresh','刷新'),post?action('post','提交成绩',true):
        action('start',weekly?'挑战今日':daily?past?'练习此盘':'挑战今日':'开始冒险',!posted)),controls);
    if(!all) $('rankDate').onchange=e=>{
      const day=e.target.value;
      if(Campaign.isDay(day) && day<=Campaign.day()) select(day);
      else e.target.value=date;
    };
    const area=$('ranking');
    try {
      const result=cached||await tables.read(board,true);
      if(!area.isConnected || !dlg.open) return;
      if(weekly) {
        area.innerHTML=message+weeklyPanel(result,date,today,controls);
        return;
      }
      recognizeOldFinish(board);
      if(!posted && posts.get(s)?.board) return leaderboard(board,result,message);
      raceStrip();
      const mine=Rank.splitName(result.mine?.name) && Standings.valid(result.mine) ? result.mine : null;
      const leaders=result.leaders.filter(r=>Rank.splitName(r?.name) && Standings.valid(r) && [r.clears,r.seed].every(Number.isSafeInteger)
        && Object.hasOwn(Campaign.starters,r.starter));
      const entries=leaders.map(r=>{
        const act='duel'+r.rank;
        controls[act]=()=>journeyMenu({...(daily?Campaign.daily(board):{adventure:true,seed:r.seed,starter:r.starter}),goal:r.score});
        const crown=r.rank===1 && board===todayBoard();
        return `<button class="rankitem ${mine?.rank===r.rank?'mine':''}" data-act="${act}" aria-label="挑战第 ${r.rank} 名 ${r.name} 的 ${r.score} 分">
          <b>${r.rank}</b><span>${rankName(r.name,mine?.rank===r.rank)}<small>${crown?'<em>今日棋圣</em> · ':''}${Campaign.starters[r.starter].name}　${r.turn} 手 · 连五 ${r.clears} 次</small></span>
          <b>${fmt(r.score)}</b><i class="inspect"></i></button>`;
      }).join('');
      const desc=daily?(Festival.rule(date)?.name||'同一开局 · 平衡棋袋'):all?'山海行 · 所有日期':'山海行 · 北京时间当日提交';
      const empty=past?'这天没有成绩':daily?'今天还没有人完成登榜':'等你来拿第一名';
      const hint=past?'可换个日期查看。':daily?'选择「挑战今日」，终局后提交成绩。':'完成山海行后提交，一次参加今日榜和历史总榜。';
      const preview=!s.over && !past && board===rankBoard() && s.adventure && s.score>0 && result.count;
      area.innerHTML=message+
        (daily?'<button data-act="week" class="week-link">同盘成绩计入七日论剑　查看周榜 ›</button>':'')+
        `<p class="note">${desc}　·　${fmt(result.count)} 人上榜${result.count>30?' · 显示前 30 名':''}</p>`+
        (preview?'<p class="note">本局 · '+outlook(board)+'。以终局核分为准。</p>':'')+
        (mine?`<div class="personal"><span>${rankName(mine.name,true)}第 ${mine.rank} 名　${fmt(mine.score)} 分</span>${shareRank(board)?'<button data-act="share">分享</button>':''}<button data-act="withdraw">撤下</button></div>`:'')+
        (entries?`<div class="leaders">${entries}</div>`:`<div class="vacant">${icon('prize')}<strong>${empty}</strong>
          <span>${hint}</span></div>`)+
        `<p class="note">${past?'往日榜已结算。':daily?'北京时间零点换盘。':all?'':'北京时间零点换榜。'}${entries?'点棋手挑战相同开局。':''}每人保留最佳，同分看手数，再看达成时间。</p>`;
    } catch(err) {
      if(area.isConnected) area.textContent=Rank.message(err);
    }
  }

  function shareDialog(board) {
    if (busy || s.demo) return;
    const best=bestMove(Moments.list(states));
    const site = Campaign.shareSite(location.origin);
    const link = 'https://'+site + (s.intro ? '?tutorial=1' : Campaign.invitation(s));
    const label = s.adventure ? Festival.rule(s.daily)?.name || journeyName(s) : s.intro ? '教学局' : '自由对局';
    const title = '弈境 · ' + label;
    const ranking=shareRank(typeof board==='string'?board:null);
    const caption=InviteCard.rankText(s,ranking);
    const body = [title+(s.daily?' '+s.daily:''),wardrobe.title() && '棋士 · '+wardrobe.title(),s.school && SchoolUI.title(s)+' · 绝学 '+s.school.hits+' 次，累计 +'+s.school.bonus,PathUI.title(s,states),caption,
      fmt(s.score)+' 分　连五 '+s.clears+' 次　单手最高 '+fmt(s.peak||0)+' 分',
      best && best.points===s.peak && '第 '+best.turn+' 手 '+coord(best.i,best.w)+' · '+best.title,
      s.bestStreak>1 && '最长 '+Number(s.bestStreak)+' 连击',
      (s.skills || []).map(skillName).join(' · '),
      s.score && !s.intro ? '同一盘棋，试试能不能超过我？' : '一起来下这盘棋吧！'].filter(Boolean).join('\n');
    const result=body+'\n'+link;
    const copy = async (justLink=false) => {
      const area = $('report'), feedback = $('copied');
      try {
        await navigator.clipboard.writeText(justLink?link:result);
        feedback.textContent = justLink?'同盘邀请链接已复制。':'已复制战绩和同盘链接。';
      } catch {
        $('manual').open=true;
        area.focus();
        area.setSelectionRange(justLink?result.length-link.length:0,result.length);
        feedback.textContent = '已选中文字，可长按或用快捷键复制。';
      }
    };
    const send = async () => {
      const message=$('copied');
      try {
        await navigator.share({title,text:body,url:link});
        message.textContent='分享完成。';
      } catch(err) {if(err.name!=='AbortError') message.textContent='此浏览器无法分享，请复制邀请链接。'}
    };
    const download=async()=>{
      const note=$('copied');
      try {
        const file=await imageReady;
        if(!file) throw Error();
        const a=document.createElement('a');
        a.download='yijing-'+s.seed+'-'+s.score+'.png';a.href=URL.createObjectURL(file);
        a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        note.textContent='已生成战绩图。复制同盘链接，好友就能直接挑战。';
      } catch {note.textContent='图片生成失败，可复制文字邀请。'}
    };
    const tabs=best ? '<div class="ranktabs"><button data-act="live" aria-pressed="true">当前棋盘</button><button data-act="moment" aria-pressed="false">最佳一手</button></div>' : '';
    modal('邀请好友',tabs+`<div class="postcard" id="postcard"></div>
      <p id="copied" role="status">${s.score&&!s.intro?'好友将从相同开局挑战 '+fmt(s.score)+' 分。':'好友打开链接，即可从相同开局挑战。'}</p>
      <div class="card-buttons">${action('link','复制链接')}${action('pic','保存战绩图')}${action('copy','复制战绩')}</div>
      <details id="manual"><summary>查看邀请文字</summary><textarea aria-label="战绩和同盘链接" id="report" rows="5" readonly></textarea></details>` +
      row(action('back','返回'),navigator.share?action('send','分享邀请',true):''),{link:()=>copy(true),pic:download,copy,back:backToPlay,send,live:()=>draw(null),moment:()=>draw(best)});
    $('report').value=result;
    let imageReady;
    function draw(moment) {
      const area=$('postcard');
      try {
        const canvas=InviteCard.draw({...s,mode:label,stage:s.daily || (s.adventure?Campaign.stage(s.stage)+' · '+starterName(s):levels[s.level][0]),
          site,skills:s.skills.map(skillName),moment,ranking});
        canvas.setAttribute('aria-label','战绩图，'+fmt(s.score)+' 分，连五 '+s.clears+' 次'+
          (caption?'，'+caption:'')+(moment?'，最佳一手 '+coord(moment.i,moment.w)+'，得 '+fmt(moment.points)+' 分':'，当前棋盘'));
        canvas.setAttribute('role','img');
        area.replaceChildren(canvas);
        imageReady=InviteCard.blob(canvas).catch(()=>null);
        $('body').querySelector('[data-act=pic]').disabled=false;
        if(best) {
          $('body').querySelector('[data-act=live]').setAttribute('aria-pressed',String(!moment));
          $('body').querySelector('[data-act=moment]').setAttribute('aria-pressed',String(!!moment));
        }
      } catch {
        $('body').querySelector('[data-act=pic]').disabled=true;
        $('manual').open=true;
      }
    }
    draw(null);
  }

  function classicMenu(challenge = null) {
    if (busy) return;
    let selected = challenge?.level ?? (s.adventure || s.intro || s.demo ? preference : s.level);
    const buttons = Game.levels.map(id =>
      `<button data-act="${id}" ${challenge?.goal && id!==selected?'disabled':''} aria-pressed="${id === selected}">${levels[id][0]}</button>`).join('');
    const select = id => {
      selected = id;
      readHigh(id);
      for (const el of $('levels').children) el.setAttribute('aria-pressed',el.dataset.act === id);
      $('levelTip').textContent = levels[id][1];
      $('levelBest').textContent = records[id].toLocaleString('en-US');
    };
    const retry = () => {
      if (s.demo) return newRun(Game.demo());
      if (s.intro) return newRun(intro());
      startMatch(s.seed, selected, selected===s.level?s.goal:undefined);
    };
    const actions = {same:retry, random:()=>randomRun(selected)};
    for (const id of Game.levels) actions[id] = () => select(id);
    const note = challenge
      ? `<p class="new-note">从第 1 手开始，黑棋 24 颗。开局将替换当前进度，最高分保留。返回可继续原局。</p>`
      : `<p class="new-note">随机开局从空盘开始，黑棋 24 颗。开启新局将替换当前进度，最高分保留。</p>
        <p class="new-note">${levelName(s)}局 · 种子 ${s.seed} · ${s.w} × ${s.h}</p>`;
    const controls = challenge
      ? row(action('back','返回原局'),action('challenge','开始挑战',true))
      : row(action('menu','返回'),s.intro || s.adventure || s.demo ? '' : action('same','同盘重开'),action('random','随机开局',true));
    actions.menu = restart;
    if (challenge) {
      actions.challenge = () => startMatch(challenge.seed, selected, challenge.goal);
      actions.back = () => {close();checkDialog()};
    }
    modal(challenge ? '同盘挑战 · ' + challenge.seed : '自由对局',(challenge?.goal?`<div class="goal-intro">同盘目标 <b>${fmt(challenge.goal)}</b> 分</div>`:'')+`<div class="level-head">白棋难度 <span>最高 <b id="levelBest"></b></span></div>
      <div id="levels" role="group" aria-label="白棋难度">${buttons}</div>
      <p id="levelTip" aria-live="polite"></p>` + note + controls, actions);
    select(selected);
  }
  const versionLink = $('version');
  versionLink.textContent='v'+Updates.version;
  versionLink.setAttribute('aria-label','v'+Updates.version+' · 查看更新记录');
  versionLink.classList.toggle('fresh',load('seenVersion','')!==Updates.version);
  function updates(viaRules=false) {
    if (busy) return;
    save('seenVersion',Updates.version);
    versionLink.classList.remove('fresh');
    const watchScene=id=>()=>openShow(id,true,null,()=>updates(viaRules));
    modal('版本更新',Updates.html()+row(action('duet','星落天涯'),action('rescue','绝境续局'))+
      row(action('watch','看本局新高'),action('try','看万分合鸣',true))+
      row(action('back',viaRules?'返回玩法':'返回棋局'),action('closet','棋士收藏')),
      {duet:watchScene('duet'),rescue:watchScene('rescue'),try:watchScene('epic'),
        watch:()=>openShow('personal',true,HighlightLink.decode(PathUI.example),()=>updates(viaRules)),
        back:viaRules?rules:close,closet:()=>closet(()=>updates(viaRules))});
  }
  versionLink.onclick=e=>{
    if(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();updates();
  };
  function rules() {
    if (busy) return;
    modal('弈境 · 玩法',`<button class="release-link" data-act="updates">${icon('journal')}v${Updates.version} · 查看更新记录</button>
    ${collectionLink(s)}<button class="release-link show-link" data-act="show">${icon('spark')}结算演示</button><div class="preferences">
      <label><input id="quick" type="checkbox" ${quick?'checked':''}><span>快节奏<small>缩短应手和结算动画</small></span></label>
      <label><input id="confirmMove" type="checkbox" ${confirmMove?'checked':''}><span>落子确认<small>先预览，再点原位落子</small></span></label>
    </div>
    <label class="coach-option"><input id="coach" type="checkbox" ${coach?'checked':''}> 战术提示 <small>新手引导、借位预演和破局提示</small></label>
    ${mixer()}
    <p>你执黑棋，选一颗手中棋子，点击交叉点落子。横、竖、斜任意方向<strong>连成至少五子</strong>，每条线 100 分。连六也算一条，一手多线可叠加。</p>
    <p>成线后腾出位置，移走的黑棋按 60% 向下取整返还普通棋。普通五连返 3 颗。余子包括手中的棋，用尽且没能补充或无处可下时结束。</p>
    <p>红圈是白棋预告，青色标记可用封锁棋阻断。手机上点左上角查看本局、棋手生涯与最近 8 手。</p>
    ${Game.routes(s) && s.rulesVersion>=32?'<p><strong>补至 12</strong>　金乌大成后第 12、15、18 次连五，各派第 28、31、35 次连五都有机会。'+supplyRule+'先算回收和原有补给，只添差额。长按落点看实数。</p>':''}
    ${Game.routes(s) && s.rulesVersion>=30?'<p><strong>永恒棋</strong>　登峰、问月各赠一颗，最多四颗。登峰后，换向连五穿过上次金痕上的永恒棋，也算精准回锋。同排四子换头仍算同路。</p>':''}
    ${Game.routes(s) && s.rulesVersion>=29?'<p><strong>势尽</strong>　白棋无法封堵的同一条线，连续得分三次后会留下墨痕。换线连五就能恢复，一手多线也可以。</p>':''}
    ${study.manual(s)}
    ${PathUI.manual(s)}
    <details class="manual"><summary>白棋应手、借位与试炼</summary>
    <p><strong>白棋预告</strong>　红色虚线连向白棋预告点。开启战术提示后，小红圈标出其他可连五的位置。用普通棋占住预告点，白棋会另选位置。放行前先长按空位或悬停，看看手里的棋能不能借位反击。</p>
    <p><strong>封锁阻断</strong>　选中封锁棋后，青色标记显示可以阻断的位置。落在预告点或上下左右紧邻点，白棋停一手。若封锁棋随连五被移走，阻断失效。连续落子照常消耗余子。</p>
    <p><strong>借位预演</strong>　悬停或长按看放行后的反击，只用手中已知的棋。白棋清线后，青色空圈是刚腾出的点，金点可连五，金色数字是借位倍率。活三、活四与双重威胁按白棋应手前的棋形提示，不额外加分。</p>
    <p><strong>高光回看</strong>　打开「对局手记」，可回看连五前的棋形、落点与每项加分。战绩图也可以切换到本局最佳一手。</p>
    <div class="dialog-actions trial-actions">`+action('last','绝境借位')+action('link','借势回春')+action('tide','顺水推舟')+action('skills','棋诀共鸣')+action('peak','一手千钧')+action('chain','连续阻断')+action('practice','封锁试炼')+action('demo','借位试炼')+`</div>
    </details><details class="manual"><summary>棋子、地形与冒险成长</summary>
    <div class="help">
    ${['normal','gold','anchor','lock','temp'].map(t => `<div>${stone(t)}<strong>${names[t]}</strong><span>${powers[t]}</span></div>`).join('')}
    <div><i class="ban black"></i>禁黑<i class="ban white"></i>禁白<i class="ward"></i>封锁禁白</div>
    </div>
    <p><strong>山海行</strong>　${standardOpening(s)?'山海行和每日同盘从标准开始，第 3 次连五后白棋更重封堵':'本局从休闲开始，第 3 次连五后升至标准'}，第 10 次后升至高手。第 3、6、10、15、21 次连五会补给，第 6、10 次还会自动扩盘。满 21 次进入无尽。</p>
    <details><summary>冒险新招 · 回锋、合鸣、灵棋与异象</summary>
    <p><strong>回锋</strong>　连五后留下 4 手金痕。下一次连五换方向穿过金痕，加上次得分的一半，最多 300 分。收尾正落在交点则加全额，最多 500 分。回锋加分不会传给下一条线。</p>
    <p><strong>合鸣</strong>　选诀时可看配对提示。点「棋诀」查看四对合鸣和本局印记。特殊奖励都在倍率之后加分。</p>
    <p><strong>灵棋</strong>　青环棋第一次参与连五后觉醒，印记回到棋袋，不增加余子。再次参与连五时兑现一次。借位优先于翻倍。</p>
    ${Object.values(Spirit.forms).map(f=>'<p>'+f.name+' · '+f.condition+'。'+f.description+'</p>').join('')}
    <p><strong>异象</strong>　最初三次过境各有一种，最多 6 手。${s.rulesVersion>=32?'第 21、23、26 次过境时异象再现，本境内有效。第 31 次若盘上没有印记，会再出现一次。':''}</p>
    ${Object.keys(Omens.names).map(kind=>'<p>'+Omens.names[kind]+' · '+Omens.describe({kind})+'</p>').join('')}
    </details>
    <p><strong>连击</strong>　冒险和每日同盘中，连五后 3 手内再连五，额外加 25 分。保持连击，加分升为 50、75、100，此后每次加 100。最后计入，不参与翻倍。炼棋、选诀、白棋应手不消耗连击机会。</p>
    <p><strong>金脉与泉眼</strong>　黑棋连五经过金脉，每处加 100 基础分，经过泉眼，每处多回收 1 颗。触发后消失，过境会补充。白棋不消耗地形。</p>
    <p><strong>贪狼</strong>　新冒险中每境可用一次，少回收 1 颗，倍率 ×3。点贪狼可保留这次机会。无棋可扣时不会消耗，过境恢复。${Game.growth(s)?"配合破釜，余子不超过 3 颗时贪狼升至 ×4。":""}</p>
    <p><strong>传势</strong>　新冒险中触发流派绝学或棋诀共鸣后，4 手内再次连五加 250 分。每局最多两次。${Game.growth(s)?"主修大成时立即开启，此后不限手数和次数。":""}${s.rulesVersion>=32?"大成后每次传势 +400。":""}领取的这一手不再开启传势。</p>
    ${Game.cascade(s)?'<p><strong>回锋传势</strong>　星罗、镇岳大成后，回锋可以点亮传势，下次连五 +400。与普通传势不叠加。</p><p><strong>逐浪初潮</strong>　逐浪成型尚未发动时，白棋连五后，下次连五可反击一次 +180。不占绝学次数，借位成功则优先发动绝学。</p>':''}
    <p><strong>回收衰减</strong>　冒险到达 15、21、28 次连五后，从下一手起回收分别减少 1、2、3 颗，最低为零。连五 28 次后，每手回收还会限制在实际移除数减一以内。过境补给不受影响。</p>
    <p><strong>棋袋</strong>　山海行新局起手有 1 颗特殊棋，其余分批出现。中后盘连续几手全是普通棋，后面也没有特殊棋时，新补的一颗会变成封锁棋，余子总数不变。</p>
    <p><strong>解锁</strong>　冒险单局连五 1、3、6 次，分别解锁流光、守势和长青。每日同盘按北京时间换盘，大家面对相同的奇局规则。点境界进度可重看开局提示。</p>
    </details><details class="manual"><summary>排行、复盘与白棋难度</summary>
    <p><strong>在线排行</strong>　山海行终局提交，同时参加北京时间提交当天的今日榜和历史总榜。每日同盘单独排名，周一到周日取最高三天之和参加七日论剑。默认手动，首次勾选并提交成功后可自动登榜，点排行可关闭。局中名次按最近榜单估算，终局经服务器复盘后确认。同榜重名自动追加编号。各榜保留最佳，同分手数少者在前。可悔棋，服务器复盘最终走法。自由对局只记本机。超出 320 手或 400 个操作的棋局只在本地结算。</p>
    <p><strong>白棋难度</strong>　新局中，休闲会防两头连五，标准会提前拆解交叉进攻，高手还会推演清线后的借位反击。白棋只看公开局面，不看手牌和棋袋。自由对局可换难度「同盘重开」。从手机菜单或桌面最高分查看棋手生涯。教学局固定为休闲，随时可返回原局。教学和试炼均不计入纪录。</p>
    ${supplyPlan()}${opponentNote()}
    <p><strong>重练</strong>　结算复盘发现具体的改进机会时，点「重练」回到当时的棋盘，试试另一种走法。重练保留原局分数和进度，不会登榜。</p>
    <p><strong>手记</strong>　打开「对局手记」，查看最近 8 手。白棋没有合法位置时会自动跳过。</p>
    </details><details class="manual"><summary>棋诀联动、改造与破局</summary>
    <p><strong>借位反击</strong>　白棋连五会消失，扣你 1 颗棋，最后 1 颗受保护。下一手在腾出的空位连五，且你上一手的棋也在这些线上，得分再 ×2。同类倍率不重复。</p>
    <p><strong>棋诀</strong>　第 1、3、5 次连五各选一门，持续到本局结束。冒险在第 ${s.adventure && !Game.growth(s)?8:7}、12、18 次还能再选。自由对局与教学局在第 5 次选定后补 4 颗。点击棋诀栏查看触发次数和分数明细。</p>
    <p><strong>改造</strong>　第 2、4 次连五可强化棋子或定向扩盘。单手多线只算一次结算。新冒险第 4 次选择落地生根后，留场棋参与连五，每手加 90 基础分。若选扩盘，会尝试把一颗普通棋转为封锁棋。</p>
    <p><strong>续航联动</strong>　新冒险中，借位反击或一手多线，同时触发生生不息、春回、回天、厚积薄发中的一门，且实际有回收，加 150 基础分。借东风免扣后立即借位且有回收也可触发。一手只加一次。</p>
    <p><strong>对手风格</strong>　山海行与每日同盘每过一境换一位白棋对手。攻势爱冲四，截路会抢先封堵，稳守会防借位反击。点境界进度看当前对手。</p>
    <p><strong>破局提示</strong>　余子不超过 8 颗或连续 5 手未得分时，冒险会查找两手连五的机会。奇遇剩 2～3 手时，优先找能达成目标的走法。点「破局提示」查看落点，再点收起。需要炼棋时会标明代价。点境界进度仍可查看历程。</p>
    <p><strong>收官</strong>　山海行与每日同盘还剩 1～2 颗、没有待触发的绝处逢生且已无法得分时，可点「快速收官」代下。手数照计，可以悔棋。仍有机会时可继续下，连续未得分不会判负。</p>
    <p><strong>破开僵局</strong>　新冒险中，连续 4 手未得分时，高手白棋更愿意冲四。只剩 2 颗，或剩 3～4 颗且连续 5 手未得分时，破局提示还会查找白棋清线后可借位的落点。</p>
    <p><strong>炼棋</strong>　可用手中两颗普通棋合成一颗特殊棋，不占回合，连五后恢复机会。试炼局使用固定棋谱，暂停成长和炼棋。</p>
    </details>
    <p class="note">默认轻点落子，长按可滑动预览，松开不落子。开启落子确认后，点别处可换预览位置。键盘用 1–3 选棋、方向键移动、回车直接落子。设置和进度保存在当前浏览器。</p>`+
    row(action('close','继续下棋',true)),{closet:()=>closet(rules),updates:()=>updates(true),show:()=>openShow('plain',true),last:()=>startDrill('last'),link:()=>startDrill('link'),tide:()=>startDrill('tide'),skills:()=>startDrill('skills'),peak:()=>startDrill('peak'),chain:()=>startDrill('chain'),practice:()=>lockTrial(),demo:()=>newRun(Game.demo()),close});
    bindMixer();
    $('coach').onchange = e => {
      coach=e.target.checked;
      if (!coach && shapeNotice===lastNotice) lastNotice=null;
      save('coach',coach);
      render();
    };
    $('quick').onchange = e => {
      quick = e.target.checked;
      save('quick',quick);
      document.body.classList.toggle('quick',quick);
    };
    $('confirmMove').onchange = e => {
      confirmMove = e.target.checked;
      save('confirmMove',confirmMove);
      status();
    };
  }
  async function manualEdge(before,state,edge) {
    busy=true;
    try {
      stats();
      // Free play has no adventure event. Its selected edge is still real.
      await celebrate({...state,event:{land:0,...state.event,edge}},before,true);
    } finally {busy=false;render()}
  }
  function upgrade(kind, target, major) {
    const before=s;
    const u = Game.upgrade(s,kind,target,major);
    if (!u) return;
    const directed=kind==='school' || kind==='schoolRisk';
    const learned=kind==='swap'?u.skills.find(k=>!s.skills.includes(k)):directed?u.skills.at(-1):known(kind)?kind:null;
    const active=learned && Schools.info(u);
    const grew=active && (active.id!==s.school?.id || active.level>Schools.info(s).level);
    close(); mode = ''; s = u;
    states[states.length-1] = u;
    lastNotice = {gold:['翻倍棋已备好','下一次补棋时留意手中的金色棋子。','spark'],
      edge:['棋盘已扩张',`当前为 ${s.w} × ${s.h} 棋盘。新边可接长原有棋形。`,'expand'],
      temp:['留场棋已生效','银环棋子参与下一次结算后仍会留在原地。','spark']}[kind];
    if (kind==='temp' && target===undefined) lastNotice=['留场棋已备好','棋袋中一颗普通棋转为留场棋。参与连五加 90 基础分。','spark'];
    if (kind==='edge' && u.event?.prepared==='lock') lastNotice[1]='棋盘扩至 '+s.w+' × '+s.h+'，一颗普通棋转为封锁棋。';
    if (kind==='edge' && u.event?.land) lastNotice[0] += ' · 开源 +2 颗';
    if (learned) lastNotice = [`习得${skillName(learned)}${!s.adventure && s.clears===5?' · 补 4 颗':''}`,describeSkill(learned),'spark'];
    const pair=learned && pairing(learned);
    if(pair) lastNotice=['合鸣就绪 · '+pair.name,pair.description+'加 '+pair.bonus+' 分。'+pairBonus(pair),'spark'];
    if(kind==='refresh') lastNotice=['绝学已补 1 次',Schools.info(s).condition+'时发动。','spark',true];
    if(kind==='keep') lastNotice=['保留原有棋诀','继续挑战无尽。','spark'];
    const notice=PathUI.notice(s,target==='risk'?'risk':kind);
    if(notice) {
      if(target==='risk') notice[0]=skillName(learned)+' · '+notice[0];
      lastNotice=notice;
    }
    if(grew) {
      const risk=target==='risk' || kind==='schoolRisk';
      const master=Schools.master(s);
      const text=master && s.rulesVersion>=32 ? '绝学多 1 次 · 传势 +400'+(active.id==='gold' && !before.goldGift?' · 补两金两普':'') :
        master && s.relayLeft?SchoolUI.mastery(active.id,before)+' · 传势已亮':
        master?SchoolUI.mastery(active.id,before):s.school.hits>=Schools.hitLimit(s)?'本局绝学已用尽。':
        active.level===1?'再学一门同派棋诀即可成型。':s.rulesVersion>=32 && !s.school.hits && !s.tidePaid?'本派棋诀随连五生效，也能带出首次绝学。':active.condition+'，+'+active.bonus*(active.level-1)+' 分。';
      lastNotice=[active.name+SchoolUI.stages[active.level]+' · '+skillName(learned),
        risk?'已押 1 颗 · '+PathUI.notice(s,'risk')[1]:text,'spark',!!master || (s.rulesVersion>=32 && active.level===2)];
    }
    slot = 0;persist();
    if(kind==='edge') return manualEdge(before,u,target);
    render();Sfx.play(kind==='legend' || (grew && active.level>=2)?'rare':'reward');
    if(['inscribe','mine','well'].includes(kind)) {
      const chosen=cell(target);
      chosen?.classList.add('path-chosen');
      if(chosen) {
        cell(focusAt).tabIndex=-1;
        focusAt=target;
        chosen.tabIndex=0;
      }
    }
    if (learned) {
      $('inscriptions').querySelector('[data-ability="'+learned+'"]')?.classList.add('born');
      skillCue({learned});
    }
  }
  const viewBoard='<button data-act="view">看盘</button>';
  const expandedOptions=new WeakSet();
  // Same inventory and next supply as the board, even after a stage change.
  function choicePosition() {
    const cue=lineNotice(s);
    const next=cue?' · '+cue:s.adventure?' · '+paceText(s):'';
    return '<p class="choice-stock">余 '+s.bag.length+' 颗'+next+'</p>';
  }
  function lineNotice(state) {
    if (state.over) return '';
    if (state.receipt?.lineOpened) return '棋势再起，原路已恢复';
    const lane=Game.lineStatus(state);
    return lane ? (lane.closed?'势尽，换线连五后恢复':'此路再连一次将势尽') : '';
  }
  function recastChoice() {
    const {swap,refresh}=Schools.recastOptions(s);
    const school=Schools.info(s);
    const result=swap && Schools.info(Schools.recast(s,'swap'));
    const formed=result && !school ? result.name+'成型 · ' : '';
    const power=school?.level===2 && swap?.incoming===school.next;
    const option=(act,title,desc)=>'<button class="option" data-act="'+act+'">'+icon('spark')+
      '<span><strong>'+title+'</strong>'+desc+'</span></button>';
    const cost=swap && SchoolUI.swapNote(s,swap.out);
    modal('初入无尽 · 变招','<div class="pick-list">'+viewBoard+choicePosition()+
      (swap?option('swap',skillName(swap.out)+' → '+skillName(swap.incoming),
        (cost?'<small class="swap-cost">'+cost+'</small>':'')+
        (power?school.name+'大成 · '+SchoolUI.mastery(school.id,s):formed+offeredSkill(swap.incoming))):'')+
      (refresh?option('refresh',school.name+'绝学 · '+SchoolUI.refreshNote(s),school.condition+'时发动。'):'')+
      row(action('keep','保持原样'))+'</div>',{
        swap:()=>upgrade('swap'),refresh:()=>upgrade('refresh'),keep:()=>upgrade('keep'),view:close
      },false);
  }
  function reward() {
    if (recastPending()) return recastChoice();
    if (skillPending()) return skillChoice();
    const select=kind=>{mode=kind;close();render()};
    const gold = s.bag.includes('normal'), temp = s.board.includes('normal');
    const branch = updatedRun() && s.clears===4;
    const paths=branch && branches();
    const inBag=paths && !temp && gold;
    const extra=PathUI.options(s);
    const option = (id,symbol,title,desc,enabled=true) => `<button class="option" data-act="${id}" ${enabled?'':'disabled'}>${icon(symbol)}<span><strong>${title}</strong>${desc}</span></button>`;
    const note=paths?'第 8、12、16…次连五，按这次选择转化棋子。':'';
    modal('选一项改造','<div class="pick-list">'+viewBoard+choicePosition()+
      option('gold','spark','点石成金',gold?'普通棋变翻倍棋，优先补入手中。':'已无普通棋可改造。',gold)+
      option('temp','attempt','落地生根',temp || inBag ? (inBag?'库存中一颗普通棋变留场棋。':'选一颗普通黑棋，下次连五后留下。')+(paths?' 留场棋参与连五，基础分 +90。':''):'没有可改造的普通黑棋。',temp || inBag)+
      option('edge','expand','开疆拓土','任选一边扩一行或一列。'+(paths && (gold || own('land'))?' 普通棋变封锁棋。':''))+
      (extra?'<details class="fold"><summary>更多改造 · '+(s.clears===2?'画龙点睛':'布金脉 / 引泉眼')+'</summary>'+extra+'</details>':'')+
      (note?'<p class="pick-note">'+note+' 生根转留场棋，扩盘转封锁棋，其他转翻倍棋。</p>':'')+
      rewardReceipt()+'</div>',{
        inscribe:()=>select('inscribe'),mine:()=>select('mine'),well:()=>select('well'),
        gold:()=>upgrade('gold'),
        temp:()=>{if(inBag) return upgrade('temp');mode='temp';close();render()},
        edge:()=>modal('选择扩张方向',`<p>当前棋盘 ${s.w} × ${s.h}，原有棋形和禁入点保留。</p>`+
          row(...['向上','向下','向左','向右'].map((v,i)=>Game.canExpand(s,'NSWE'[i]) ? action('NSWE'[i],v) : `<button disabled>${v} · 已满</button>`))+
          row(action('back','返回改造')),
          {N:()=>upgrade('edge','N'),S:()=>upgrade('edge','S'),W:()=>upgrade('edge','W'),E:()=>upgrade('edge','E'),back:reward}),
        view:close
      },false);
    const more=$('body').querySelector('.pick-list details');
    if(more) {
      const pending=s;
      more.open=expandedOptions.has(pending);
      more.ontoggle=()=>more.open ? expandedOptions.add(pending) : expandedOptions.delete(pending);
    }
  }
  // Resolve a genuine tie before spending either the reward or its stake.
  function learnSkill(id,risk,studyId,back) {
    const majors=Schools.choices(s,id,studyId);
    const finish=major=>studyId?upgrade(risk?'schoolRisk':'school',studyId,major):
      upgrade(id,risk?'risk':undefined,major);
    if(majors.length<2) return finish(majors[0]);
    const actions={back};
    const options=majors.map(key=>{
      actions['major-'+key]=()=>finish(key);
      return study.major(s,id,key);
    }).join('');
    modal('选择主修','<div class="pick-list">'+choicePosition()+'<p>习得「'+skillName(id)+'」后，保留全部棋诀，选一派发动绝学。'+
      (risk?'同时押 1 颗接下奇遇。':'')+'</p>'+options+row(action('back','返回选诀'))+'</div>',actions);
  }
  function schoolChoice(risk) {
    const rest=SchoolUI.missing(s,Game.offers(s));
    if(!rest.length) return skillChoice();
    const actions={back:skillChoice};
    const choices=rest.map(d=>{
      actions['learn-'+d.id]=()=>learnSkill(d.next,risk,d.id,()=>schoolChoice(risk));
      return study.directed(s,d,describeSkill);
    }).join('');
    const left=2-(s.school?.uses||0);
    modal('定向研习','<div class="pick-list">'+choicePosition()+'<p>改学下列一门，占本次选诀。定向剩 '+left+' 次。'+
      (risk?'同时押 1 颗接下奇遇。':'')+'</p>'+choices+row(action('back','返回选诀'))+'</div>',actions);
  }
  function offeredSkill(id) {
    if(id==='greed' && Game.routes(s)) return '每境一次，本手 ×3，少返 1 颗。可保留。';
    if(id==='moon') return '白棋刚腾出的点连五 ×2，连上上一手则 ×3。';
    if(id==='revive' && !s.revived) return '本局首次用尽余子时，补 4 颗。';
    return describeSkill(id);
  }
  function skillChoice() {
    const options=Game.offers(s);
    const stake=()=>!!$('takeRisk')?.checked;
    const actions={view:close,study:()=>schoolChoice(stake()),legend:()=>upgrade('legend')};
    const choices=options.map(id=>{
      const tip=study.hint(s,id);
      const pair=pairing(id);
      const hint=PathUI.skillHint(s,id);
      const link=pair && !tip?'<small class="link-tip">配成「'+pair.name+'」 · +'+pair.bonus+' 分'+(pairBonus(pair)?'。'+pairBonus(pair):'')+'</small>':'';
      actions[id]=()=>learnSkill(id,stake(),undefined,skillChoice);
      const tag=id==='greed' && Game.routes(s)?'冲分':codex[id][2];
      const school=tip && s.clears!==1?'':SchoolUI.affiliation(s,id);
      const label=school ? school+' · '+(hint||tag) : hint||tag;
      return `<button class="option art" data-act="${id}">${sigil(id)}<span><strong>${skillName(id)} <em${hint?' class="skill-hint"':''}>${label}</em></strong>${offeredSkill(id)}${tip||link}</span></button>`;
    }).join('');
    const gifts=!s.adventure && s.clears===5?'选定后补 4 颗普通棋。':
      s.clears===1?(Schools.enabled(s)?'本局持续生效。同派两门自动成型。':'本局持续生效。'):'';
    const extra=PathUI.offer(s);
    modal('选一门棋诀','<div class="pick-list skill-sheet">'+viewBoard+choicePosition()+
      (gifts?'<p class="pick-note">'+gifts+'</p>':'')+(s.clears===3?extra:'')+choices+
      (s.clears===3?'':extra)+'<div class="choice-foot">'+study.offer(s,options)+rewardReceipt()+'</div>'+
      celebrationText()+'</div>',actions,false);
    PathUI.bindRisk(s,$('takeRisk'));
  }
  function pastChoices() {
    const statuses = (s.skills || []).map(id => `<div class="skill-stat">${sigil(id)}
      <div><strong>${skillName(id)}</strong><span>触发 ${Number(s.triggers?.[id])||0} 次</span><p>${describeSkill(id,true)}</p></div></div>`).join('');
    const old = states.filter(({receipt:r, turn}) => r && r.turn===turn &&
      [r.i,r.w,r.count,r.flat,r.points,r.borrowFactor,r.returned].every(Number.isInteger) &&
      r.i>=0 && r.w>=7 && r.w<=9 && r.i<r.w*9 && r.count>=1 && r.count<=4 &&
      Array.isArray(r.effects) && r.effects.every(known));
    const seen = new Set();
    const items = old.reverse().filter(n=> {
      if(seen.has(n.turn)) return false;
      seen.add(n.turn); return true;
    }).map(state=>{
      const r = state.receipt;
      return `<div class="receipt"><strong>第 ${r.turn} 手　${coord(r.i,r.w)} <b>+${r.points}</b></strong>
        <div>${breakdown(r)}</div>${rewardsText(r) ? `<div>${rewardsText(r)}</div>` : ''}<div>${combo(r)}${r.effects.length?' · ':''}返 ${r.returned} 颗${r.decay ? ' · 已减 '+Number(r.decay)+' 颗':''}</div></div>`;
    }).join('');
    return `<div class="summary"><span>单手最高 <b>${s.peak || 0}</b></span><span>炼棋 <b>${Number(s.fusions)||0}</b></span>${s.adventure ? '<span>最长连击 <b>'+Number(s.bestStreak||0)+'</b></span>' : '<span>改造 <b>'+s.upgrades.length+'</b></span>'}</div>` +
      (statuses || `<p>第 ${(s.adventure ? Game.milestonesFor(s) : Game.milestones).join('、')} 次连五各领悟一门棋诀。第 2、4 次可以改造棋子或棋盘。</p>`) +
      (items ? `<details><summary>连五明细 · ${seen.size} 手</summary>${items}</details>` : '');
  }
  function showBuild() {
    if (busy) return;
    if (s.drill && !$('build').hidden) {
      const arts=s.skills.map(id=>`<div class="skill-stat">${sigil(id)}<div><strong>${skillName(id)}</strong><p>${describeSkill(id)}</p></div></div>`).join('');
      return modal('试炼棋诀',study.details(s)+currentSigns()+arts+row(action('close','继续试炼',true)),{close});
    }
    if (s.demo) return;
    if (recastPending()) return recastChoice();
    if (skillPending()) return skillChoice();
    const items=Moments.list(states), top=bestMove(items);
    modal('本局棋诀',study.details(s)+currentSigns()+bestLink(top)+supplyPlan()+pastChoices() + (s.adventure ? collection() : '') +
      row(action('all','棋诀图鉴'),action('share','分享战绩'),action('close','返回棋局',true)),{all:allArts,share:shareDialog,best:()=>review(items,top,showBuild),close});
  }
  function allArts() {
    const list = (s.adventure ? allSkills : Game.skills).map(id => `<div class="skill-stat">${sigil(id)}<div><strong>${skillName(id)}</strong><span>${own(id)?'已习得':codex[id][2]}</span><p>${describeSkill(id,true)}</p></div></div>`);
    modal('棋诀图鉴',`<p>每次选一门，本局最多${s.adventure ? '六' : '三'}门。同一棋诀在一手中只触发一次，先加基础分，再计算倍率。</p>${s.adventure?study.manual(s)+duetBook():''}${list.join('')}`+row(action('back','本局棋诀'),action('close','返回棋局',true)),{back:showBuild,close});
  }
  function fuseDialog() {
    if(s.demo || s.reward || s.over || busy) return;
    const count = s.bag.slice(0,3).filter(t=>t==='normal').length;
    const can = fuseReady();
    const hint=requested.has(s) && routeHint();
    const intro = s.fused ? '本次已炼棋，下次连五后可再次使用。' : count < 2 ?
      `手中只有 ${count} 颗普通棋，凑够 2 颗就能炼棋。` : `炼成后余子从 ${s.bag.length} 变为 ${s.bag.length-1}，仍由你落子。`;
    const choices = ['gold','lock','temp'].map(t => `<button class="option craft" data-act="${t}" ${can?'':'disabled'}>${stone(t)}<span><strong>${names[t]}</strong>${powers[t]}</span></button>`).join('');
    modal('炼棋',`<p>用手中 <strong>2 颗普通棋</strong> 炼成 1 颗特殊棋。每次连五后恢复一次机会，不能累积。</p>
      <p class="craft-cost">${intro}${lockFinish()?' 封锁棋落 '+lockFinish()+'，斗转星移 +140。':''}${hint?.fuse?' 破局可选封锁棋，落在 '+coord(hint.i)+'。':''}</p>`+choices+row(action('close','返回棋局')),
      {gold:()=>fuse('gold'),lock:()=>fuse('lock'),temp:()=>fuse('temp'),close});
  }
  function fuse(type) {
    const next = Game.fuse(s,type);
    if (!next) return;
    if(type==='lock' && requested.has(s) && routeHint()?.fuse) {
      followUp.set(next,{...routeHint(),fuse:false}); requested.add(next);
    }
    close();s=next;states.push(s);slot=0;
    lastNotice=['炼成 · '+names[type],'余子 −1。下次连五后可再次炼棋。','fusion'];
    persist();render();Sfx.play('fuse');
    $('hand').firstElementChild.classList.add('born');
  }

  function returnToRun() {
    close(); mode='';lastNotice=null;
    const resume=!s.demo && parked;
    if(resume) { states=resume.states; parked=null; }
    s=states.at(-1);slot=resume ? resume.slot : initialSlot();focusAt=resume ? resume.focusAt : 24;
    render();checkDialog();
  }
  function checkDialog() {
    if (trialDone()) {
      if (s.drill) return drillResult();
      if (s.lockTrial) {
        const first = trialHistory[1].action;
        const interrupted=first.reply==='interrupted';
        const detail=Turns.describe(first).detail;
        return modal(interrupted?'成功阻断':'封锁试炼',`<p>${detail}</p>
          <p>${interrupted?'试试用普通棋占住 B1，观察白棋的新落点。':'换封锁棋下在 A1，比较两种下法。'}</p>
          <p class="note">试炼不会替换你的原局。</p>`+row(action('back','返回棋局'),action('again','换种下法',true)),
          {back:returnToRun,again:compareLock});
      }
      const success = s.score>=900;
      Sfx.play(success?'reward':'pick');
      modal(success?'借位反击成功':'试炼结束',`<b class="big">${s.score} 分</b>
        <p>${success ? 'D3 铺垫，D4 连成两线。两线 200 分，翻倍棋 ×2，借位再 ×2，单手拿到 800 分。' :
        '试试先用普通棋下 D3。让白棋清掉 D4，再用翻倍棋补上十字交点，就能一手拿到 800 分。'}</p><p>试炼不计入最高分，原局已保留。</p>`+
        row(action('again','再试一次',!success),action('back','返回棋局',success)),{again:()=>newRun(Game.demo()),back:returnToRun});
    } else if (s.over) {
      Sfx.play('over');
      const items=Moments.list(states),top=bestMove(items),recap=Recap.report(states,{primary:!parked});
      const retry=!parked && recap.lesson;
      const gap=s.adventure?Game.target(s)-s.clears:0;
      const goal=Recap.nextStop(s) || (gap>0?'差 '+gap+' 次连五进入'+Campaign.stage(s.stage+1):'');
      const next=goal?'<p class="crossing-gap">'+goal+'</p>':'';
      const main=parked?action('resume','返回棋局',true):retry?'':action('new','再来一局',true);
      const summary=[s.goal && (s.score>s.goal?'超越目标 '+fmt(s.score-s.goal)+' 分':s.score===s.goal?'与目标同分':'距目标还差 '+fmt(s.goal-s.score)+' 分'),
        Recap.chase(s)?.result,
        s.adventure && Campaign.stage(s.stage),Game.cascade(s) && s.clears>=30 && '云海',
        s.turn+' 手','连五 '+s.clears+' 次',s.school && SchoolUI.title(s).replace(' · ','')].filter(Boolean)
        .map(part=>'<span>'+part+'</span>').join(' · ');
      const record=[s.adventure && journeyName(s),s.daily,Festival.rule(s.daily)?.name,s.lines+' 条线','种子 '+s.seed].filter(Boolean).join(' · ');
      const automatic=[1,2].includes(s.autoTurns) ? s.autoTurns : 0;
      const stats='<details class="fold end-stats"><summary>本局详情与收藏</summary><p>'+record+'</p>'+
        study.details(s,true)+PathUI.summary(s,states)+pastChoices()+
        (s.adventure?collectionLink(s)+collection():'')+'</details>';
      modal(s.over === 'empty' ? '余子已尽' : '无处落子',
        `<div class="finish-sheet"><div class="finish-head"><p>${summary}</p><b class="big">${fmt(s.score)} 分</b>${next}</div>`+
        (automatic?`<p class="finish-note">已代下最后 ${automatic} 手，可悔棋。</p>`:'')+
        recap.summary+bestLink(top)+(retry?recap.guidance:row(main))+
        row(action('same',Recap.rematch(s)?'同局追分':'同局重试'),retry?action('new','再来一局'):'',action('share','分享战绩'))+
        (retry?'':recap.guidance)+
        (s.intro?'<p class="note">教学局不计入生涯纪录。</p>':
          `<button class="career-line" data-act="career"><span id="landmark">${levelName(s)}最高分 ${fmt(high(s))}</span><span>棋手生涯<i class="inspect"></i></span></button>`)+
        (legacyRun() && s.adventure && compatible.get(s)===false ?
          '<p class="note">旧局无法按新版规则复盘，成绩保留在本机。同局重试可挑战新版。</p>' : opponentNote())+
        (s.adventure ? '<div id="finishRank" role="status">'+finishRank()+'</div>' : '')+
        stats+row(action('close','回看棋盘'))+'</div>',
        {rehearse:()=>Practice.open(recap.lesson,{modal,stone,tileIcon,xy,unit,coord,names,liveSpirit,soulName,soulClass,back:checkDialog}),
          resume:returnToRun,week:()=>leaderboard(Standings.week(s.daily)),closet:()=>closet(checkDialog),career:()=>careerPanel(Journey.mode(s),checkDialog),best:()=>review(items,top,checkDialog),same:retryRun,new:restart,post:postScore,rank:()=>leaderboard(rankBoard()),share:shareDialog,close});
      if (!s.intro && typeof s.landmark==='string' && s.landmark) {
        $('landmark').textContent=s.landmark;
        $('landmark').classList.add('surpassed');
      }
    } else if(s.reward) { Sfx.play('reward'); reward() }
  }
  function undo() {
    if (busy || dlg.open) return;
    if (mode) {mode='';render();reward();return}
    if (s.reward) return;
    const list = historyList();
    if (list.length<2) return;
    list.pop();
    s = list.at(-1);slot = initialSlot();lastNotice=null;focusAt=24;
    persist(); render();Sfx.play('undo');
  }
  function pick(k, keyboard = false) {
    if (busy || s.reward || s.over || trialDone() || !s.bag[k] || dlg.open) return;
    clearHover();
    slot=k;
    Sfx.play('pick');
    if(keyboard && isOpening()) focusAt=36;
    if(keyboard && lockStep(s)) focusAt=lessonTarget() ?? focusAt;
    if(lockStep(s) || s.drill || requested.has(s)) paint();
    stats();status();
    if(!s.demo && !s.intro && !requested.has(s) && s.threat===null && s.bag.length>1 && !finishPlan()){
      const soul=liveSpirit(s);
      const title=soul?.slot===slot?soulName(soul):names[s.bag[slot]];
      phase(title,$('power').textContent);
    }
    if(keyboard) {
      cell(focusAt)?.focus({preventScroll:true});
      showPreview(focusAt);
    }
  }
  $('hand').onclick = e => {
    const b = e.target.closest('[data-slot]');
    if (b) pick(+b.dataset.slot);
  };
  $('best').onclick = () => careerPanel();
  $('build').onclick = showBuild;
  $('pocketBuild').onclick = showBuild;
  $('runSummary').onclick = positionSheet;
  $('menu').onclick = gameMenu;
  $('route').onclick = () => s.drill ? trialMenu() : roadmap();
  $('logbook').onclick = viewLog;
  $('fuse').onclick = () => {
    if(!s.drill) return s.lockTrial ? compareLock() : fuseDialog();
    if(trialDone()) return startDrill(s.drill,s.advanced);
    showHints=!showHints;
    render();
  };
  $('undo').onclick = undo;
  $('rules').onclick = rules;
  $('invite').onclick=shareDialog;
  $('rank').onclick = () => leaderboard();
  window.addEventListener('pagehide',()=>Sfx.visibility(false));
  window.addEventListener('pageshow',()=>Sfx.visibility(!document.hidden));
  window.addEventListener('online',Sfx.retryMusic);
  document.addEventListener('visibilitychange',()=>{
    Sfx.visibility(!document.hidden);
    if(!document.hidden && !busy && !lastSnapshot.startsWith(Campaign.day()+'/')) raceStrip();
  });
  $('restart').onclick = () => restart();
  $('training').onclick = () => {
    if (s.reward) {mode='';render();reward()}
    else if(s.demo || parked) returnToRun();
    else if(finishPlan()) finishRun(finishPlan());
    else if(routeHint()) {
      if(requested.has(s)) requested.delete(s);
      else requested.add(s);
      render();
    }
    else if(learner()) tutorialMenu();
    else if(s.adventure) roadmap();
    else newRun(Game.demo());
  };
  $('close').onclick = close;
  dlg.onclick = e => {if(e.target === dlg && !$('close').hidden) close()};
  $('sound').onclick = toggleSound;
  // Touch browsers may grant audio only on the click following pointerdown.
  function activateSound(e) {
    if (!e.target.closest('#sound,#muteAll')) Sfx.unlock();
  }
  document.addEventListener('pointerdown',activateSound,{passive:true});
  document.addEventListener('click',activateSound,true);
  const pointAt = e => e.target.closest('[data-i]');
  board.addEventListener('pointermove', e => {
    const btn = pointAt(e);
    if (e.pointerType==='mouse') {
      if(btn) showPreview(+btn.dataset.i); else clearHover();
    }
  });
  board.addEventListener('pointerleave',e=>{
    if (pendingAt===null || e.pointerType==='mouse') clearHover();
  });
  // Short touches use native click. A long press previews without committing.
  function inspectTouch(btn) {
    if(!btn || !board.contains(btn)) return clearHover();
    const i=+btn.dataset.i;
    if(hover===i && lens.isConnected) return;
    showPreview(i);
    magnify(i);
  }
  board.addEventListener('pointerdown',e=>{
    const btn = pointAt(e);
    if (!btn || busy || e.pointerType==='mouse' || !e.isPrimary) return;
    clearTimeout(activePointer?.timer);
    activePointer = {x:e.clientX,y:e.clientY,preview:false,id:e.pointerId};
    activePointer.timer = setTimeout(()=>{
      if (activePointer) { activePointer.preview=true;activePointer.held=true;inspectTouch(btn) }
    },310);
  });
  board.addEventListener('pointermove',e=>{
    if (!activePointer || e.pointerId!==activePointer.id) return;
    if (activePointer.held) {
      const point=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-i]');
      inspectTouch(point);
      return;
    }
    if (Math.hypot(e.clientX-activePointer.x,e.clientY-activePointer.y)>12) {
      clearTimeout(activePointer.timer);activePointer.preview=true;
    }
  });
  board.addEventListener('pointercancel',()=>{clearTimeout(activePointer?.timer);activePointer=null;clearHover()});
  board.addEventListener('pointerup',e=>{
    if (!activePointer || activePointer.id!==e.pointerId) return;
    clearTimeout(activePointer?.timer);
    if (activePointer?.preview) {clearHover();activePointer.ended=performance.now()}
  });
  board.oncontextmenu = e=>e.preventDefault();
  board.onclick = e => {
    const btn = pointAt(e);
    const skip = activePointer?.preview && performance.now()-activePointer.ended<500;
    activePointer=null;
    if (!btn || skip || busy) return;
    const i = +btn.dataset.i;
    if (confirmMove && e.detail!==0 && !mode && !s.reward && !s.over && !trialDone() && pendingAt!==i)
      return showPreview(i,true);
    play(i,e.detail===0);
  };
  board.addEventListener('focusin',e=>{
    const b = pointAt(e);
    if (b?.matches(':focus-visible')) showPreview(+b.dataset.i);
  });
  board.onfocusout = e=>{
    if(pendingAt!==null && e.relatedTarget===$('greedToggle')) return;
    clearHover();
  };
  document.addEventListener('keydown',e=>{
    if(gallery) {
      if(e.key==='Escape') leaveShow();
      return;
    }
    if(busy && e.key==='Escape') document.querySelector('.skip-epic')?.click();
    if(dlg.open || e.ctrlKey || e.metaKey || e.altKey || busy) return;
    if(e.key==='Escape' && mode){undo();return}
    if(e.key==='Escape') {clearHover();return}
    if(!/^[123]$|^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
    e.preventDefault();Sfx.unlock();
    if(/^[123]$/.test(e.key)) return pick(+e.key-1,true);
    const b = e.target.closest('[data-i]');
    const i = b ? +b.dataset.i : focusAt;
    const dx = Number(e.key==='ArrowRight') - Number(e.key==='ArrowLeft');
    const dy = Number(e.key==='ArrowDown') - Number(e.key==='ArrowUp');
    const j = i + dx + s.w*dy;
    if (i%s.w+dx < 0 || i%s.w+dx>=s.w || !cell(j)) return;
    cell(focusAt).tabIndex=-1;focusAt=j;cell(j).tabIndex=0;
    cell(j).focus({preventScroll:true});
  });
  // The gallery borrows only the board and its HUD. Keep s, undo history,
  // tutorials, reward prompts and progression completely separate.
  let gallery=null;
  const packs=[Showcase.list,Showcase.special,Showcase.wonders];
  const scenes=packs.flat();
  const packOf=item=>packs.findIndex(pack=>pack.includes(item));
  function showURL(id) {
    if(id==='personal') return;
    try {
      const url=new URL(location.href);
      url.searchParams.delete('highlight');
      if(id) url.searchParams.set('showcase',id);
      else url.searchParams.delete('showcase');
      history.replaceState(null,'',url);
    } catch { /* Local previews may disallow history changes. */ }
  }
  function showBoard(item) {
    const {before:original,move}=item.replay||Showcase.scene(item.id), b=move.black;
    const before={...original,score:0,skills:original.skills||[]};
    // Warm just this replay's finish while the player studies the board.
    if(!reduce.matches && gallery?.speed!=='quick' && typeof Radiance!=='undefined' && Bloom.finale) {
      const plan=Payout.plan(b,before);
      if(plan) {
        const award=Moments.explain(b,before,move.state);
        const show=Pageant.select(plan,award,before,b);
        if(show.grade>=4)Pageant.prepare(show);
        else {
          Radiance.prepareArt?.();
          Radiance.prepareFinish?.(Bloom.finale(plan,award));
        }
        if(show.grade>=3)Currents.warm();
      }
    }
    $('signs').hidden=true;
    const placed={...before,board:before.board.slice(),lastBlack:b.i,threat:null,borrow:[]};
    placed.board[b.i]=b.type;
    if (b.spiritHit?.i===b.i) placed.spirit={...before.spirit,i:b.i,slot:null};
    $('effects').replaceChildren();
    drawGrid(before);paint(placed,null,true);
    $('scoreLabel').textContent='本手得分';
    $('score').textContent='0';
    stockUI(before.bag.length);
    $('clears').textContent=before.clears;
    $('turn').textContent=before.turn+1;
    $('build').hidden=false;
    $('build').disabled=true;
    $('build').setAttribute('aria-label','演示棋诀');
    $('build').querySelector('.build-label').innerHTML=SchoolUI.badge(before);
    $('build').classList.remove('await');
    $('inscriptions').classList.toggle('compact',before.skills.length+Number(!!before.path?.legend)>3);
    $('inscriptions').innerHTML=before.skills.length ? before.skills.map(id=>
      '<span class="charm" data-ability="'+id+'">'+sigil(id)+'<span>'+skillName(id)+'</span></span>').join('') :
      '<span class="empty-skill">本手无棋诀加成</span>';
    if(before.path?.legend) $('inscriptions').insertAdjacentHTML('afterbegin',PathUI.charm(before));
    $('sceneNumber').textContent=coord(b.i,before.w)+' 落子';
    $('sceneNote').textContent=item.caption;
    const target=cell(b.i);
    target.classList.add('show-target');
    for(const id of new Set(b.lines.flat())) cell(id).classList.add('show-line');
    return {placed,move,before};
  }
  function showReady(item) {
    gallery.item=item;
    showURL(item.id);
    for(const btn of $('sceneList').children)
      btn.setAttribute('aria-pressed',String(btn.dataset.scene===item.id));
    showBoard(item);
    $('watch').innerHTML=icon('spark')+'播放结算';
    $('showSpeed').textContent=reduce.matches?'静态':gallery.speed==='normal'?'常速':gallery.speed==='slow'?'慢放':'快速';
    $('showSpeed').disabled=reduce.matches;
  }
  function setScenes(index) {
    const items=packs[index];
    $('sceneGroup').textContent=['奇遇五局 ⇄','山海五局 ⇄','基础五局 ⇄'][index];
    $('sceneList').innerHTML=items.map(({id,title},idx)=>
      '<button data-scene="'+id+'"><small>0'+(idx+1)+'</small><span>'+title+'</span></button>').join('');
  }
  function openShow(id,autoplay=false,replay=null,back=null) {
    if(busy || gallery) return;
    const item=replay?{id,replay,caption:'第 '+(replay.before.turn+1)+' 手 · '+names[replay.move.black.type]+
      ' · '+fmt(replay.move.black.points)+' 分'}:scenes.find(x=>x.id===id);
    if(!item) return;
    close();clearHover();
    gallery={item,mode,back,speed:quick?'quick':'normal',controller:null};
    mode='';busy=true;
    document.body.classList.add('showtime');
    $('theater').hidden=$('leaveShow').hidden=false;
    board.inert=true;
    $('sceneGroup').hidden=$('sceneList').hidden=!!replay;
    $('sceneTitle').textContent=replay?'高光回放 · 第 '+(replay.before.turn+1)+' 手':'结算演示';
    $('leaveShow').textContent=back?'返回':'返回棋局';
    if(!replay) setScenes(packOf(item));
    showReady(item);
    $('watch').focus({preventScroll:true});
    if(autoplay) playShow();
  }
  async function playShow() {
    if(!gallery || gallery.controller) return;
    const controller=gallery.controller=new AbortController();
    const {signal}=controller, {item,speed}=gallery;
    const {placed,before,move}=showBoard(item), b=move.black;
    const plan=Payout.plan(b,before);
    $('watch').innerHTML=icon('cancel')+'停止播放';
    $('showSpeed').disabled=true;
    $('sceneNote').textContent=item.caption;
    paint(placed,b.i,true);
    stockUI(before.bag.length-1);
    Sfx.play('black',false,xy(b.i,before).map(v=>v/100));
    try {
      await wait(80);
      if(signal.aborted) return;
      const award=Moments.explain(b,before,move.state);
      const played=await countScore(before,b,award,{signal,slow:speed==='slow',quick:speed==='quick',hold:true});
      if(signal.aborted) return;
      if(!played) throw Error('Missing breakdown');
      // Freeze the scoring position without advancing white or saving a move.
      for(const i of new Set(b.lines.flat())) cell(i).classList.add('show-line');
      // The held banner names the biggest jump. Keep a single equation and
      // separate returned stones from a reclaimed stake below it.
      const formula=plan.multiplier>1 || plan.bonus ?
        fmt(plan.base)+(plan.multiplier>1?' × '+plan.multiplier:'')+
        (plan.bonus?' + '+fmt(plan.bonus):'')+' = '+fmt(b.points) : fmt(b.points)+' 分';
      $('sceneNote').textContent=[formula,'回收 '+b.returned+' 颗',
        move.state.event?.reclaimed && '取回押子 +1'].filter(Boolean).join(' · ');
      $('watch').innerHTML=icon('new')+'再次播放';
    } catch(err) {
      console.warn('Could not show scoring',err);
      if(!signal.aborted) {
        $('sceneNote').textContent='演示未完成，请重新播放。';
        $('watch').textContent='重新播放';
      }
    } finally {
      if(!signal.aborted) {
        gallery.controller=null;
        $('showSpeed').disabled=reduce.matches;
      }
    }
  }
  async function stopShow() {
    const previous=gallery;
    if(!previous?.controller) return;
    previous.controller.abort();
    previous.controller=null;
    // Let the shared animation clean up its nodes before restoring the HUD.
    await Promise.resolve();
  }
  async function leaveShow() {
    if(!gallery) return;
    await stopShow();
    mode=gallery.mode;
    const back=gallery.back;
    gallery=null;
    document.body.classList.remove('showtime');
    $('theater').hidden=$('leaveShow').hidden=true;
    board.inert=false;
    busy=false;showURL(null);
    render();
    if(back) return back();
    checkDialog();
    if(!dlg.open) $('rules').focus({preventScroll:true});
  }
  $('leaveShow').onclick=leaveShow;
  $('sceneGroup').onclick=async()=>{
    await stopShow();
    const next=(packOf(gallery.item)+1)%packs.length;
    setScenes(next);
    showReady(packs[next][0]);
  };
  $('sceneList').onclick=async e=>{
    const item=scenes.find(x=>x.id===e.target.closest('button')?.dataset.scene);
    if(!item) return;
    await stopShow();
    showReady(item);playShow();
  };
  $('watch').onclick=async()=>{
    if(!gallery.controller) return playShow();
    await stopShow();showReady(gallery.item);
  };
  $('showSpeed').onclick=()=>{
    gallery.speed=({normal:'slow',slow:'quick',quick:'normal'})[gallery.speed];
    showReady(gallery.item);playShow();
  };

  // Carry existing, completed career milestones forward without inventing
  // online scores or retroactively submitting anything.
  for(const id of ['adventure','daily']) {
    const b=career.best(id);
    if(b) wardrobe.record({...b,adventure:true,daily:id==='daily',bestStreak:b.streak,over:'empty'});
  }
  if(s.over) wardrobe.record(s);
  wardrobe.apply();
  Sfx.visibility(!document.hidden);
  Sfx.levels(volume.music,volume.effects);
  Sfx.set(!isMuted);
  sound();render();
  window.render_game_to_text = () => JSON.stringify({
    mode:gallery?.item.id || (s.demo?'trial':s.adventure?'adventure':'classic'),
    dialog:dlg.open ? $('dialogTitle').textContent : null,
    turn:$('turn').textContent, score:$('score').textContent, busy,
    stock:$('stock').textContent,
    settlement:$('effects').querySelector('.bloom') ? {
      title:$('effects').querySelector('.bloom-kicker').innerText,
      points:$('effects').querySelector('.bloom-gain').textContent,
      multiplier:$('effects').querySelector('.bloom-mult').textContent,
      skills:Array.from($('effects').querySelectorAll('.bloom-art'),el=>el.textContent),
      benefits:Array.from($('effects').querySelectorAll('.bloom-art'),el=>el.dataset.gain),
      focus:$('effects').querySelector('.bloom-dial')?.innerText || null,
      paid:!!$('effects').querySelector('.bloom.paid')
    } : null,
    phase:$('phase').textContent, info:$('tactics').hidden?$('info').textContent:$('tactics').innerText,
    stage:$('runSummary').textContent, hand:s.bag.slice(0,3), slot:slot+1,
    board:'A1 at top left, columns right, rows down',
    stones:Array.from(board.querySelectorAll('.intersection.occupied'),b=>b.getAttribute('aria-label')),
    sound:{muted:isMuted,...volume}, musicTitle:Soundtrack.forStage(musicStage(s)).title
  });
  // A shared position only opens a prompt. Refresh should resume the run.
  const params = new URLSearchParams(location.search);
  const request = Campaign.fromQuery(params);
  const updatesLink=params.get('updates')==='1';
  const careerLink=params.get('career')==='1', kitLink=params.get('wardrobe')==='1';
  const demoLink = ['1','lock','peak','chain','borrow','skills','link','tide','last','trace','spirit','epic','harmony','school'].includes(params.get('tutorial'));
  const rankLink = ['journey','daily','today','yesterday','week'].includes(params.get('rank'));
  if(params.has('highlight')) {
    const scene=HighlightLink.decode(params.get('highlight'));
    if(scene) openShow('personal',true,scene);
    else {
      showURL(null);
      modal('回放无法打开','<p>链接不完整，或棋谱来自其他规则版本。当前对局已保留。</p>'+
        row(action('back','返回棋局',true)),{back:backToPlay});
    }
  }
  else if(scenes.some(x=>x.id===params.get('showcase'))) openShow(params.get('showcase'));
  else if (request || demoLink || params.get('mode')==='adventure' || rankLink || updatesLink || careerLink || kitLink) {
    if (request?.adventure) journeyMenu(request);
    else if (request) classicMenu(request);
    else if (demoLink && params.get('tutorial')==='lock') lockTrial();
    else if (demoLink && params.get('tutorial')==='borrow') newRun(Game.demo());
    else if (demoLink && params.get('tutorial')!=='1') startDrill(params.get('tutorial'));
    else if (demoLink) tutorialMenu();
    else if (rankLink) leaderboard({daily:Campaign.day(),week:Standings.week(Campaign.day()),journey:'journey',today:todayBoard(),
      yesterday:Standings.ordinary(Standings.shift(Campaign.day(),-1))}[params.get('rank')]);
    else if (updatesLink) updates();
    else if (kitLink) closet();
    else if (careerLink) careerPanel();
    else journeyMenu();
    for (const key of ['seed','level','mode','daily','starter','tutorial','goal','rank','updates','career','wardrobe']) params.delete(key);
    try {
      history.replaceState(null, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
    } catch { /* Local files can disallow History API changes. */ }
  } else checkDialog();
})();
