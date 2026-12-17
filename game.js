/* UI, audio sequencing and persistence. The engine owns every move. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
  const coord = (i, w = s.w) => String.fromCharCode(65 + i % w) + (1 + Math.floor(i / w));
  const glyph = {
    gold: '<path d="m6 16 10 10m0-10L6 26M21 17q1-5 6-5 6 0 6 5c0 4-5 6-11 11h12"/>',
    anchor: '<path d="M20 20q-5-8-9-8a8 8 0 0 0 0 16q4 0 9-8t9-8a8 8 0 0 1 0 16q-4 0-9-8Z"/>',
    lock: '<path d="m20 8 12 12-12 12L8 20zM20 2v6m0 24v6M2 20h6m24 0h6"/><circle cx="20" cy="20" r="3" fill="currentColor"/>',
    temp: '<path d="m16 16 5-5v18m-6 0h12"/>',
  };
  const names = {normal:'普通棋',white:'白棋',anchor:'永恒棋',gold:'翻倍棋',lock:'封锁棋',temp:'留场棋'};
  const powers = {
    normal:'同色连成五子，得分并回收棋子',
    gold:'参与连五，整手得分 ×2',
    lock:'在场时，白棋不能落在上下左右相邻点',
    anchor:'每次连五后都留在原位，可反复使用',
    temp:'下次连五后留在原位，随后变为普通棋'
  };
  const stone = (type, cls = '') => `<span aria-hidden="true" class="stone ${type} ${cls}">${glyph[type] ?
    `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${glyph[type]}</svg>` : ''}</span>`;
  // All numbers used for play come from the engine. Descriptions and artwork live here.
  const codex = {
    echo: ['留影',`普通棋收尾，基础分加 ${Game.bonuses.echo}。这颗棋留在原位，不计入回收。`,'留子',
      'M6 20a8 8 0 1 0 16 0a8 8 0 1 0-16 0M17 8a8 8 0 1 1 8 13M10 20h8m-4-4v8'],
    slant: ['飞星',`斜线连五，基础分加 ${Game.bonuses.slant}。`,'斜线',
      'M7 25 18 14M11 28l9-9M4 19l10-10M23 2q0 8 7 9-7 1-7 9-1-8-8-9 7-1 8-9Z'],
    forge: ['流金','每次有回收时，将其中一颗变成翻倍棋，优先补入手中。','回收',
      'M17 3c0 9-8 9-5 15-3-1-4-4-4-6C0 22 7 29 16 29S31 21 24 11q0 5-3 6 3-8-4-14ZM12 24l4-5 4 5-4 4Z'],
    root: ['长生',`永恒棋或留场棋参与连五，基础分加 ${Game.bonuses.root}。`,'留场',
      'M16 28V13Q5 14 5 4q10-1 11 9 1-10 11-9 0 10-11 9m0 7-10 7m10-7 10 7M8 19l-4 2m20-2 4 2'],
    moon: ['揽月','借白棋刚腾出的点连五就得 ×2，连上上一手则提升至 ×3。','借位',
      'M23 24A12 12 0 0 1 11 4 13 13 0 1 0 28 21l-5 3ZM22 4q0 6 6 7-6 0-6 6-1-6-6-6 5-1 6-7Z'],
    seal: ['镇山',`封锁棋参与连五，基础分加 ${Game.bonuses.seal}。`,'封锁',
      'M2 24 13 6l7 13 4-6 6 11H2ZM9 13l4 3 4-3M7 28h18'],
    edgewise: ['临渊',`连五的黑棋中有一颗位于棋盘最外圈，基础分加 ${Game.bonuses.edgewise}。`,'边线',
      'M4 5h24v23M6 12h15v15M5 19h9v9M23 5l5 5M18 5l10 10'],
    storm: ['破釜','落子前余子不超过 8 颗，本手连五得分 ×2。','残局',
      'M19 2 6 18h9l-2 12 13-17H16Z']
  };
  const marks = {echo:'#8be4cc',root:'#c7b6ff',slant:'#ffce86',moon:'#a6daff',forge:'#ffe293',
    seal:'#91e2cd',edgewise:'#ffbd98',storm:'#ff9d81'};
  function sigil(id) {
    return `<i class="sigil" style="--tone:${marks[id]}" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="${codex[id][3]}"/></svg></i>`;
  }
  const skillName = id => codex[id][0];
  const known = id => Game.skills.includes(id);
  const own = id => s.skills?.includes(id);
  const skillPending = () => s.reward && Game.offers(s).length>0;
  const fuseReady = () => !s.demo && !s.fused && !s.over && !s.reward && s.bag.slice(0,3).filter(t=>t==='normal').length>=2;
  const rewardName = () => skillPending() ? '选择棋诀' : '选择改造';
  const combo = p => p.effects.map(skillName).join(' · ');
  function breakdown(p) {
    const lineScore = (p.count ?? p.lines.length) * 100;
    const base = p.flat ? `(${lineScore} + ${p.flat})` : String(lineScore);
    return [base, p.gold && '×2 翻倍', p.borrowFactor > 1 && '×'+p.borrowFactor+' 借位',p.effects.includes('storm') && '×2 破釜'].filter(Boolean).join(' ');
  }
  function describeSkill(id) {
    if(id==='storm') return `余子 ≤ 8 时连五 ×2，目前 ${s.bag.length} 颗。`;
    return codex[id][1];
  }
  function slotGlow(activated) {
    for (const el of $('inscriptions').querySelectorAll('[data-ability]'))
      el.classList.toggle('triggered',activated.includes(el.dataset.ability));
  }
  function loadout() {
    const skills = s.skills || [];
    $('build').hidden = s.demo;
    $('build').disabled = busy;
    $('build').classList.toggle('await',skillPending());
    $('inscriptions').innerHTML = skills.length ?
      skills.map(id => `<span class="charm" data-ability="${id}">${sigil(id)}${skillName(id)}</span>`).join('') :
      `<span class="empty-skill">${skillPending() ? '现在可选' : s.clears ? '本局暂未习得' : '首次连五后，三选一'}</span>`;
    $('fuse').hidden = s.demo;
    $('fuse').disabled = busy || !!s.over || s.reward;
    $('fuse').classList.toggle('ready',fuseReady());
    $('fuse').title = fuseReady() ? '两颗普通棋合成一颗特殊棋' : s.fused ? '下次连五后恢复' : '需手中有两颗普通棋';
    $('fuse').setAttribute('aria-label','炼棋，'+$('fuse').title);
    $('training').classList.toggle('highlight',s.reward || s.demo);
    $('training').querySelector('span').textContent = s.reward ? rewardName() : s.demo ? '返回棋局' : '借位试炼';
  }


  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const wait = ms => new Promise(resolve => setTimeout(resolve, reduce.matches ? Math.min(30, ms) : ms));
  const load = (key, fallback) => {
    try {return JSON.parse(localStorage.getItem('yijing.v1.' + key)) ?? fallback} catch {return fallback}
  };
  function save(key, value) {
    try {localStorage.setItem('yijing.v1.' + key, JSON.stringify(value))} catch { /* still playable without storage */ }
  }
  const levels = {
    casual: ['休闲', '白棋偏好进攻，留出更多空间练习连五。'],
    standard: ['标准', '白棋会拆活三、堵跳三，抢占两条线的交点。'],
    expert: ['高手', '白棋会提前推演你的反击，也会防范借位得分。']
  };
  const levelName = state => state.demo ? '试炼' : state.intro ? '教学' : levels[state.level][0];
  const recordKey = level => level === 'casual' ? 'record' : 'record.' + level;
  const records = Object.fromEntries(Game.levels.map(id => [id, Number(load(recordKey(id),0)) || 0]));
  const preferred = load('level','standard');
  let preference = Game.levels.includes(preferred) ? preferred : 'standard';

  function intro() {
    let start = Game.create(14793, 'casual');
    for (const [i, slot] of [[24,1],[18,0],[30,0],[12,0]]) start = Game.play(start, i, slot).state;
    start.intro = true;
    return start;
  }
  function valid(state) {
    return state && !state.demo && [state.w,state.h].every(n => Number.isInteger(n) && n >= 7 && n <= 9)
      && Number.isInteger(state.turn) && Number.isInteger(state.score) && Number.isInteger(state.seed)
      && Array.isArray(state.bag) && state.bag.every(t => Object.hasOwn(powers,t))
      && Array.isArray(state.board) && state.board.length === state.w * state.h
      && state.board.every(t => t === null || Object.hasOwn(names,t))
      && Array.isArray(state.bans) && state.bans.length === state.board.length
      && Array.isArray(state.borrow) && Array.isArray(state.upgrades)
      && Number.isInteger(state.clears) && Number.isInteger(state.lines)
      && (!state.skills || (Array.isArray(state.skills) && state.skills.every(known)));
  }
  let states = load('history', []);
  if (!Array.isArray(states) || !states.length || !states.every(valid)) states = [intro()];
  // A v0.1 continuation retains the board, high score, and undo history.
  // Compute its best move, but don't invent skill choices or retroactive gains.
  let runningPeak = 0;
  states.forEach((state,i) => {
    const gain = state.score - (states[i-1]?.score ?? 0);
    runningPeak = Math.max(runningPeak,gain);
    state.peak = runningPeak;
    // Old saves keep their original opponent and record, even after undo.
    if (!Game.levels.includes(state.level)) state.level = 'casual';
    state.skills ??= [];
    state.triggers ??= {};
    state.fusions ??= 0;
    state.fused ??= false;
  });
  let s = states.at(-1), trialHistory = [], slot = 0, busy = false, mode = '', isMuted = load('mute',false);
  let lastNotice = null, hover = null, focusAt = 24, activePointer = null;
  const historyList = () => s.demo ? trialHistory : states;
  const persist = () => { if (!s.demo) save('history', states); };
  const isOpening = () => s.turn === 4 && s.intro;
  const trialDone = () => s.demo && s.turn >= 16;
  const startGold = () => isOpening() ? 1 : 0;
  const isTarget = i => isOpening() ? i === 36 : s.demo ? (s.turn === 14 ? i === 17 : s.turn===15 && i === 24 && s.borrow.includes(i)) : false;
  slot = startGold();
  const board = $('board'), rays = $('rays'), dlg = $('dialog');
  function sound() {
    Sfx.set(!isMuted);
    $('sound').innerHTML = icon(isMuted ? 'silent' : 'speaker');
    $('sound').title = isMuted ? '开启音效' : '关闭音效';
    $('sound').setAttribute('aria-label',$('sound').title);
  }
  function phase(title, info, symbol = 'black', danger = false) {
    $('phase').classList.toggle('danger', danger);
    $('phase').innerHTML = (symbol === 'black' ? stone('normal') : icon(symbol)) + '<span></span>';
    $('phase').lastElementChild.textContent = title;
    $('info').textContent = info;
  }
  function status() {
    if (mode) return phase('选择留场位置','点一颗带光圈的普通黑棋，使它在下次连五后留场。','spark');
    if (trialDone()) return phase('试炼结束','重试两手棋，或返回原来的对局。','attempt');
    if (s.over) return phase('棋局已结束', '点「新一局」再战，或悔棋重新布局。','prize');
    if (s.reward) return phase(skillPending()?'领悟新棋诀':'获得一次改造机会',`点击「${rewardName()}」，选好后继续落子。`,'spark');
    if (s.demo) {
      if (s.turn === 14) return phase('借位试炼 · 第一步','用普通棋下在 D3，让白棋在 F6 连五，腾出 D4。','attempt');
      if (s.borrow.includes(24) && s.lastBlack === 17) return phase('借位试炼 · 第二步',
        s.board[17]==='gold' ? '普通棋落在 D4，激活 D3 的翻倍棋。' : '翻倍棋落在 D4，借位同时连成横竖两线。','spark');
      if (!s.borrow.includes(24)) return phase('借位试炼 · 第二步','这次白棋没有腾出 D4，点「悔棋」再试试。','hint');
      return phase('借位试炼 · 第二步','尝试用翻倍棋在 D4 收线，看看得分差别。','attempt');
    }
    if (isOpening()) return phase('初入弈境 · 你执黑棋',slot === 1 ? '点击 B6 补齐斜线，用翻倍棋拿 200 分。' : '点击 B6 连成五子，试试换用翻倍棋。');
    if (s.bag.length === 1) return phase('最后一手','本手连五并回收棋子才有机会继续。','hint',true);
    if (s.threat !== null) {
      const p = coord(s.threat);
      if (s.bans[s.threat] === 'black') return phase('白棋即将在 ' + p + ' 连五','预告点禁黑。用封锁棋贴身拦截，或准备借位。','hint',true);
      return phase('白棋即将在 ' + p + ' 连五',s.intro && s.turn === 5 && p==='B1' && s.bag.includes('lock') && s.bag.indexOf('lock')<3 ? '试试将封锁棋放在 A1，让白棋停一手。' : s.borrow.length ? '金色借位点只留本手。也可封住下一条白线。' :
        '占住预告点可让白棋停一手。放行会扣 1 颗，也能借位。','hint',true);
    }
    if (s.borrow.length) return phase('借位机会 · 仅此一手',own('moon') ? '揽月生效，金点连五 ×2，连上上一手 ×3。' : '在金点连五，连上你上一手的黑棋，得分再翻倍。','spark');
    if (lastNotice) return phase(...lastNotice);
    if (s.turn === 0) return phase(levelName(s)+'局 · 黑棋先行',levels[s.level][1]);
    if (s.bag.length < 6) return phase('余子告急','尽快连五补充棋子。白棋无法扣掉最后一颗。','hint',true);
    const goal = s.clears + 1;
    const next = Game.milestones.includes(goal) ? '选择一门棋诀' : '改造棋子或棋盘';
    const hint = s.clears < 5 ? `下次连五可${next}${goal === 5 ? '，再补 4 颗' : ''}。` :
      own('storm') && s.bag.length <= 8 ? '破釜已生效，本手连五得分翻倍。' :
      '留意白棋的下一步，借位和翻倍棋可以叠加。';
    const response = {block:'挡住了连五', fork:'抢占了双威胁点', guard:'封住了成五路线'}[s.defense];
    phase(response && s.lastWhite !== null ? '白棋 ' + coord(s.lastWhite) + ' · ' + response : '轮到你了 · 执黑', hint);
  }

  // All rendering uses a single square coordinate system, including non-square expansions.
  const unit = state => 100 / (Math.max(state.w,state.h) + .84);
  const xy = (i, state = s) => [
    50 + (i % state.w - (state.w - 1)/2) * unit(state),
    50 + (Math.floor(i / state.w) - (state.h - 1)/2) * unit(state)
  ];
  const loc = (x,y) => `left:${x}%;top:${y}%`;
  let lastGrid = '';
  function drawGrid() {
    const key = s.w + 'x' + s.h;
    if (key === lastGrid) return;
    lastGrid = key;
    const grain = $('grain'), w = 1440;
    grain.width = grain.height = w;
    const ctx = grain.getContext('2d');
    const rand = (() => {let r = 82; return () => (r = r*16807%2147483647)/2147483647})();
    // Fine, wavy kaya grain. Repaint only when the dimensions change.
    for (let a = -20; a < w+20; a += .25+rand()*1.85) {
      const shade = .018 + rand()**4*.16;
      ctx.strokeStyle = `rgba(132,72,27,${shade})`;
      ctx.lineWidth = .5 + rand() * 2;
      ctx.beginPath();
      for (let y = 0; y <= w; y+=8) {
        const dx = 3*Math.sin(a*.019+y*.005)+4*Math.cos(a*.012+y*.009)+Math.sin(y*.035+a*.12)*.6;
        ctx.lineTo(y, a + dx + rand()*.65);
      }
      ctx.stroke();
    }
    const map = i => xy(i).map(v => v*w/100);
    const [x0,y0] = map(0), [x1,y1] = map(s.board.length-1);
    function line(x,y,xx,yy,outer) {
      ctx.lineWidth = outer ? 4.1 : 2.65;
      ctx.strokeStyle = outer ? '#5c351a' : '#815432';
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(xx,yy);ctx.stroke();
    }
    for(let i=0;i<s.w;i++) line(map(i)[0],y0,map(i)[0],y1,i === 0 || i === s.w-1);
    for(let i=0;i<s.h;i++) line(x0,map(i*s.w)[1],x1,map(i*s.w)[1],i===0 || i===s.h-1);
    ctx.fillStyle = '#4b2813';
    for (let x of [1,s.w-2]) for (let y of [1,s.h-2]) {
      ctx.beginPath();ctx.arc(...map(y*s.w+x),9,0,2*Math.PI);ctx.fill();
    }
    if (s.w%2 && s.h%2) {ctx.beginPath();ctx.arc(w/2,w/2,11,0,2*Math.PI);ctx.fill()}
  }
  const cell = i => board.querySelector(`[data-i="${i}"]`);
  function paint(state = s, animate = null, committed = false) {
    const size = unit(state);
    let html = '';
    for (let i=0; i<state.w; i++) html += `<span class="axis" style="${loc(xy(i,state)[0],xy(0,state)[1]-.62*size)}">${String.fromCharCode(65+i)}</span>`;
    for (let i=0; i<state.h; i++) html += `<span class="axis" style="${loc(xy(0,state)[0]-.62*size,xy(i*state.w,state)[1])}">${i+1}</span>`;
    state.board.forEach((type,i) => {
      const target = !committed && !mode && isTarget(i);
      const choose = mode === 'temp' && type === 'normal';
      const banned = state.bans[i], glow = state.borrow.includes(i);
      const threat = state.threat === i, locked = Game.blocked(state,i);
      const cls = choose ? 'choose' : type ? 'occupied' : banned === 'black' ? 'illegal' : target ? 'goal' : '';
      let title = type ? names[type] : banned === 'black' ? '禁黑' : banned === 'white' ? '禁白' : locked ? '封锁点' : '空位';
      if (threat) title += '，白棋预告';
      if (glow && !banned) title += '，可借位';
      if (target) title += '，推荐落点';
      const recent = i===state.lastWhite || i===state.lastBlack;
      let inside = type ? stone(type,(i===animate ? 'drop ' : '') + (recent && ['normal','white'].includes(type) ? 'recent' : '')) :
        (glow && !banned ? '<i class="lit"></i>' : threat ? '<i class="forecast"></i>' :
        banned ? `<i class="ban ${banned}"></i>` : locked ? '<i class="ward"></i>' : '');
      html += `<button class="intersection ${cls}" tabindex="${i===focusAt?0:-1}" data-i="${i}" aria-label="${coord(i,state.w)} ${title}" style="${loc(...xy(i,state))};width:${size}%;height:${size}%">${inside}</button>`;
    });
    board.innerHTML = html;
    rays.setAttribute('viewBox','0 0 100 100');
    rays.innerHTML = !committed && state.threat !== null ? trace(Game.threatLines(state),'#bf4826','threat') : '';
  }
  function trace(lines, color, kind = '') {
    return lines.map(arr => `<path d="M${xy(arr[0]).join(' ')} L${xy(arr.at(-1)).join(' ')}" stroke="${color}" stroke-width="${kind==='sweep' ? .9 : .55}" class="${kind}" ${kind==='threat'?'stroke-dasharray="1.4 1.3" opacity=".78"':'pathLength="1"'}/>`).join('');
  }
  function stats() {
    $('score').textContent = s.score.toLocaleString('en-US');
    $('stock').textContent = s.bag.length;
    $('stock').classList.toggle('low', s.bag.length <= 5);
    $('turn').textContent = s.turn + (s.over || trialDone() ? 0 : 1);
    $('clears').textContent = s.clears;
    $('scoreLabel').textContent = levelName(s) + '得分';
    $('record').textContent = records[s.level].toLocaleString('en-US');
    $('best').style.visibility = s.demo ? 'hidden' : '';
    $('hand').innerHTML = Array.from({length:3}, (_,idx) => {
      const type = s.bag[idx];
      const disabled = !type || s.over || s.reward || trialDone() || busy;
      return `<button class="pick" data-slot="${idx}" aria-pressed="${idx===slot && !!type}" ${disabled ? 'disabled' : ''}>${type ? stone(type) + names[type] : '空'}</button>`;
    }).join('');
    const type = s.bag[slot];
    $('power').textContent = type==='normal' && own('echo') ? '留影生效，普通棋收尾留场并加 100 分' : powers[type] || '余子耗尽';
    $('undo').disabled = busy || (!mode && historyList().length<2);
    $('undo').innerHTML = icon('back') + (mode ? '返回' : '悔棋');
    loadout();
    for (const id of ['restart','rules','training']) $(id).disabled = busy;
  }
  function render() {
    hover = null;
    $('effects').replaceChildren();
    drawGrid(); paint(); stats(); status();
  }
  function clearHover() {
    if (hover === null || busy) return;
    board.querySelector('.ghost')?.remove();
    for(const el of board.querySelectorAll('.project-lock')) el.classList.remove('project-lock');
    for (const el of rays.querySelectorAll('.preview')) el.remove();
    hover = null; slotGlow([]);
    status();
  }
  function showPreview(i) {
    if (busy || s.reward || s.over || trialDone() || dlg.open || hover === i) return;
    clearHover();
    hover = i;
    const p = Game.preview(s,i,slot);
    if (!p) {
      const t = s.board[i];
      if (t) phase(coord(i) + ' · ' + names[t],powers[t] || '白棋连五后整线移除，给你留下一回合的借位点。','hint');
      else phase('禁黑 · '+coord(i),'这里仅允许白棋落子，试试其他交叉点。','hint',true);
      return;
    }
    cell(i).insertAdjacentHTML('beforeend',stone(p.type,'ghost'));
    if (p.points) rays.innerHTML += trace(p.lines,'#fff1ac','preview');
    let info = p.stops ? '占住或封锁预告点，白棋本回合停手。' :
      s.threat === i ? '连五后这里会重开，白棋仍可在此连五。' :
      s.bans[i] === 'white' ? '禁白点，只有黑棋可以落在这里。' :
      p.length === 4 ? '已连四子，留意两端的空位。' : powers[p.type];
    if (p.points) {
      slotGlow(p.effects);
      if (!p.stops && s.threat!==i) info = breakdown(p) + (p.effects.includes('echo') ? ' · 留子' : '');
    }
    if (!p.points && s.threat !== null && !p.stops)
      info = '白棋将在 ' + coord(s.threat) + ' 连五。可以放行，也可阻止。';
    if (!p.points && p.type==='lock') {
      const projected = {...s,board:s.board.slice()};
      projected.board[i]='lock';
      for (const j of [i-1,i+1,i-s.w,i+s.w]) {
        if (Game.legal(s,j,'white') && Game.blocked(projected,j)) cell(j).classList.add('project-lock');
      }
    }
    if (s.bag.length === 1 && !p.returned) info = '最后一颗棋，落下后本局结束。';
    phase(coord(i) + ' · ' + (p.points ? `+${p.points} 分 · 返 ${p.returned} 颗` : names[p.type]),info,p.points ? 'spark' : 'black');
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
  async function settle(result, white = false) {
    const {lines, removed, points, borrow, gold, returned} = result;
    if (!lines.length) return;
    if (!white) slotGlow(result.effects);
    const enhanced = !white && result.effects.length > 0;
    Sfx.play(white ? 'whiteClear' : borrow || lines.length > 1 ? 'borrow' : enhanced ? 'resonate' : 'clear');
    rays.innerHTML = trace(lines,white ? '#fffbed' : '#fff7aa','sweep');
    for (const j of new Set(lines.flat())) cell(j).querySelector('.stone').classList.add('hit');
    await wait(220);
    burst(lines.flat());
    const label = white ? '白棋连五' : enhanced ? combo(result) :
      [lines.length > 1 ? `${lines.length} 线齐发` : '五子连珠',gold && '翻倍 ×2',borrow && '借位 ×2'].filter(Boolean).join(' · ');
    const msg = white ? (result.cost ? '余子 −1' : '末子保护') : '+' + points;
    const extra = white ? '下一手可借位' : `${enhanced ? breakdown(result)+'<br>' : ''}回收 ${returned} 颗棋子`;
    $('effects').insertAdjacentHTML('beforeend',`<div class="popup${enhanced?' surge':''}">${label}<b>${msg}</b><small>${extra}</small></div>`);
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
      if (s.board[i] === 'normal') upgrade('temp',i);
      else phase('请选择普通黑棋','带有光圈的黑棋可以获得一次留场机会。','hint');
      return;
    }
    if(s.over || trialDone() || s.reward) return checkDialog();
    const move = Game.play(s,i,slot);
    if (!move) {
      Sfx.play('error');
      const t = s.board[i];
      phase(t ? names[t]+' · 已占用' : '禁黑点',t ? powers[t] || '白棋连五后会腾出位置。' : '划掉黑子的交叉点只能下白棋。','hint');
      return;
    }
    const {state:next,black:b,white:w} = move;
    if (b.points) {
      next.receipt = {turn:next.turn, i, w:s.w, count:b.lines.length, flat:b.flat, points:b.points,
        gold:b.gold, borrowFactor:b.borrowFactor, effects:b.effects, returned:b.returned};
    } else delete next.receipt;
    const before = s;
    focusAt = i;
    busy = true;
    historyList().push(next);
    if (!s.demo) {
      records[s.level] = Math.max(records[s.level],next.score);
      save(recordKey(s.level),records[s.level]);
      persist(); // atomic checkpoint before optional animation
    }
    lastNotice = null;
    stats();
    try {
      const placed = {...before,board:before.board.slice(),borrow:[],lastBlack:i,threat:null};
      placed.board[i] = b.type;
      paint(placed,i,true);
      Sfx.play('black');
      $('stock').textContent = before.bag.length - 1;
      if (b.points) {
        lastNotice = [b.borrow ? '借位反击 · +' + b.points : '五子连珠 · +' + b.points,
          `移走 ${b.removed.length} 颗，回收 ${b.returned} 颗。${b.lines.flat().some(j => placed.board[j] === 'anchor') ? '永恒棋仍在场。' : '轮到你继续布局。'}`,'spark'];
        if (b.effects.length) lastNotice = [`${combo(b)} · +${b.points}`,breakdown(b)+`，返 ${b.returned} 颗。`,'spark'];
        phase(...lastNotice);
        await wait(100);
        await settle(b);
        $('score').textContent = next.score.toLocaleString('en-US');
        $('clears').textContent = next.clears;
        $('stock').textContent = before.bag.length + b.net;
      } else {
        phase('黑棋 · ' + coord(i),b.stops ? '封住预告点，白棋停一手。' : '白棋正在应手。');
        if (b.stops) lastNotice = ['封住预告点','白棋本回合停手，轮到你继续落子。','hint'];
        await wait(230);
      }
      if (w) {
        const response = {...next, board:next.board.slice(),borrow:[],lastWhite:w.i,threat:null};
        for(const j of w.removed) response.board[j] = 'white';
        paint(response,w.i,true);
        Sfx.play('white');
        if (w.lines.length) {
          phase('白棋连五','留意腾出的金色落点。','spark');
          await wait(135);
          await settle(w,true);
        } else await wait(145);
      }
    } finally {
      s = next;
      slot = 0;
      busy = false;
      render();
      checkDialog();
      if (keyboard && !dlg.open) cell(i)?.focus({preventScroll:true});
    }
  }

  // Menus use a native modal so the board cannot take background taps.
  function modal(title, html, actions, closable = true) {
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
    mode = ''; slot = 0; lastNotice = null;focusAt = 24;
    s = state;
    if (s.demo) trialHistory = [s]; else states = [s];
    slot = startGold();
    persist(); render(); Sfx.play('pick');
  }
  function startMatch(seed, level) {
    preference = level;
    save('level',level);
    newRun(Game.create(seed, level));
  }
  function randomRun(level = preference) {
    const seed = window.crypto?.getRandomValues?.(new Uint32Array(1))[0] ?? Date.now();
    startMatch(seed, level);
  }
  function restart(challenge = null) {
    if (busy) return;
    let selected = challenge?.level ?? preference;
    const buttons = Game.levels.map(id =>
      `<button data-act="${id}" aria-pressed="${id === selected}">${levels[id][0]}</button>`).join('');
    const select = id => {
      selected = id;
      for (const el of $('levels').children) el.setAttribute('aria-pressed',el.dataset.act === id);
      $('levelTip').textContent = levels[id][1];
      $('levelBest').textContent = records[id].toLocaleString('en-US');
    };
    const retry = () => {
      if (s.demo) return newRun(Game.demo());
      if (s.intro) return newRun(intro());
      startMatch(s.seed, selected);
    };
    const actions = {intro:()=>newRun(intro()), same:retry, random:()=>randomRun(selected)};
    for (const id of Game.levels) actions[id] = () => select(id);
    const note = challenge
      ? `<p class="new-note">从第 1 手开始，黑棋 24 颗。开局将替换当前进度，最高分保留。返回可继续原局。</p>`
      : `<p class="new-note">随机开局从空盘开始，黑棋 24 颗。开启新局将替换当前进度，最高分保留。</p>
        <p class="new-note">${levelName(s)}局 · 种子 ${s.seed} · ${s.w} × ${s.h}</p>`;
    const controls = challenge
      ? row(action('back','返回原局'),action('challenge','开始挑战',true))
      : row(action('intro','教学局'),s.intro ? '' : action('same',s.demo ? '重试试炼' : '同盘重开'),action('random','随机开局',true));
    if (challenge) {
      actions.challenge = () => startMatch(challenge.seed, selected);
      actions.back = () => {close();checkDialog()};
    }
    modal(challenge ? '同盘挑战 · ' + challenge.seed : '新一局',`<div class="level-head">白棋难度 <span>最高 <b id="levelBest"></b></span></div>
      <div id="levels" role="group" aria-label="白棋难度">${buttons}</div>
      <p id="levelTip" aria-live="polite"></p>` + note + controls, actions);
    select(selected);
  }
  function rules() {
    if (busy) return;
    modal('弈境 · 玩法 v0.2.1',`<p>你执黑棋，选一颗手中棋子，点击交叉点落子。横、竖、斜任意方向<strong>连成至少五子</strong>，每条线 100 分。连六也算一条，一手多线可叠加。</p>
    <p>成线后腾出位置，移走的黑棋按 60% 向下取整返还普通棋。普通五连返 3 颗。余子包括手中的棋，用尽且没能补充或无处可下时结束。</p>
    <div class="help">
    ${['normal','gold','anchor','lock','temp'].map(t => `<div>${stone(t)}<strong>${names[t]}</strong><span>${powers[t]}</span></div>`).join('')}
    <div><i class="ban black"></i>禁黑<i class="ban white"></i>禁白<i class="ward"></i>封锁禁白</div>
    </div>
    <p><strong>白棋难度</strong>　新一局可选休闲、标准或高手。普通对局可切换难度后「同盘重开」，沿用相同棋子顺序和禁入点。教学局固定为休闲，与休闲共用纪录。试炼不计分。</p>
    <p><strong>白棋预告</strong>　白棋将连五时，红色虚线标示目标。占住或封锁目标能让白棋停一手。若你的棋结算后移走，白棋仍能落在此处。</p>
    <p><strong>借位反击</strong>　白棋连五会消失，扣你 1 颗棋，最后 1 颗受保护。下一手在腾出的金点连五，且你上一手的棋也在这些线上，得分再 ×2。同类倍率不重复。</p>
    <p><strong>棋诀</strong>　第 1、3、5 次连五各选一门，持续到本局结束。第 5 次选定后补 4 颗普通棋。点击棋诀栏查看触发次数和分数明细。</p>
    <p><strong>改造</strong>　第 2、4 次连五可强化棋子或定向扩盘。单手多线只算一次结算。</p>
    <p><strong>炼棋</strong>　可用手中两颗普通棋合成一颗特殊棋，不占回合，连五后恢复机会。试炼局使用固定棋谱，暂停成长和炼棋。</p>
    <p>手机轻点落子，长按仅预览。键盘用 1–3 选棋、方向键移动、回车落子。进度保存在当前浏览器。</p>`+
    row(action('demo','借位试炼'),action('close','继续下棋',true)),{demo:()=>newRun(Game.demo()),close});
  }
  function upgrade(kind, target) {
    const u = Game.upgrade(s,kind,target);
    if (!u) return;
    const learned = known(kind);
    close(); mode = ''; s = u;
    states[states.length-1] = u;
    lastNotice = {gold:['翻倍棋已备好','下一次补棋时留意手中的金色棋子。','spark'],
      edge:['棋盘已扩张',`当前为 ${s.w} × ${s.h} 棋盘。新边可接长原有棋形。`,'expand'],
      temp:['留场棋已生效','银环棋子参与下一次结算后仍会留在原地。','spark']}[kind];
    if (learned) lastNotice = [`习得${skillName(kind)}${s.clears===5?' · 补 4 颗':''}`,codex[kind][1],'spark'];
    slot = 0;persist();render();Sfx.play('reward');
    if (learned) $('inscriptions').lastElementChild.classList.add('born');
  }
  function reward() {
    if (skillPending()) return skillChoice();
    const gold = s.bag.includes('normal'), temp = s.board.includes('normal');
    const option = (id,symbol,title,desc,enabled=true) => `<button class="option" data-act="${id}" ${enabled?'':'disabled'}>${icon(symbol)}<span><strong>${title}</strong>${desc}</span></button>`;
    modal('选择一次改造',`<p>完成了 ${s.clears} 次连五结算。保留当前棋局，选择一项强化。</p>`+
      option('gold','spark','点石成金',gold ? '将一颗普通棋升为翻倍棋，优先补入手中。' : '库存中已没有普通棋。',gold)+
      option('temp','attempt','落地生根',temp ? '选一颗在场普通黑棋，让它在下次连五后留下。' : '场上没有可改造的普通黑棋。',temp)+
      option('edge','expand','开疆拓土','选一个方向，向外增加一整行或一整列。')+
      row(action('view','看看盘面')),{
        gold:()=>upgrade('gold'),
        temp:()=>{mode='temp';close();render()},
        edge:()=>modal('选择扩张方向',`<p>当前棋盘 ${s.w} × ${s.h}，原有棋形和禁入点保留。</p>`+
          row(...['向上','向下','向左','向右'].map((v,i)=>action('NSWE'[i],v)))+
          row(action('back','返回改造')),
          {N:()=>upgrade('edge','N'),S:()=>upgrade('edge','S'),W:()=>upgrade('edge','W'),E:()=>upgrade('edge','E'),back:reward}),
        view:close
      });
  }
  function skillChoice() {
    const options = Game.offers(s);
    const gifts = s.clears===5 ? '<strong>选定后补充 4 颗普通棋。</strong>' : '本局持续生效，能与其他棋诀叠加。';
    const actions = {view: close};
    const choices = options.map(id => {
      actions[id] = () => upgrade(id);
      return `<button class="option art" data-act="${id}">${sigil(id)}<span><strong>${skillName(id)} <em>${codex[id][2]}</em></strong>${codex[id][1]}</span></button>`;
    }).join('');
    modal('领悟棋诀',`<p>第 ${s.clears} 次连五，选一项。${gifts}</p>` + choices +
      row(action('view','看看盘面')), actions);
  }
  function pastChoices() {
    const statuses = (s.skills || []).map(id => `<div class="skill-stat">${sigil(id)}
      <div><strong>${skillName(id)}</strong><span>触发 ${Number(s.triggers?.[id])||0} 次</span><p>${describeSkill(id)}</p></div></div>`).join('');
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
        <div>${breakdown(r)}</div><div>${r.effects.map(skillName).join(' · ')}${r.effects.length?' · ':''}返 ${r.returned} 颗</div></div>`;
    }).join('');
    return `<div class="summary"><span>单手最高 <b>${s.peak || 0}</b></span><span>炼棋 <b>${Number(s.fusions)||0}</b></span><span>改造 <b>${s.upgrades.length}</b></span></div>` +
      (statuses || '<p>第 1、3、5 次连五各领悟一门棋诀。第 2、4 次可以改造棋子或棋盘。</p>') +
      (items ? `<details><summary>连五明细 · ${seen.size} 手</summary>${items}</details>` : '');
  }
  function showBuild() {
    if (busy || s.demo) return;
    if (skillPending()) return skillChoice();
    modal('本局棋诀',pastChoices() + row(action('all','棋诀图鉴'),action('close','返回棋局',true)),{all:allArts,close});
  }
  function allArts() {
    const list = Game.skills.map(id => `<div class="skill-stat">${sigil(id)}<div><strong>${skillName(id)}</strong><span>${own(id)?'已习得':codex[id][2]}</span><p>${codex[id][1]}</p></div></div>`);
    modal('棋诀图鉴',`<p>每次选一门，本局最多三门。同一棋诀在一手中只触发一次，先加基础分，再计算倍率。</p>${list.join('')}`+row(action('back','本局棋诀'),action('close','返回棋局',true)),{back:showBuild,close});
  }
  function fuseDialog() {
    if(s.demo || s.reward || s.over || busy) return;
    const count = s.bag.slice(0,3).filter(t=>t==='normal').length;
    const can = fuseReady();
    const intro = s.fused ? '本次已炼棋，下次连五后可再次使用。' : count < 2 ?
      `手中只有 ${count} 颗普通棋，凑够 2 颗就能炼棋。` : `炼成后余子从 ${s.bag.length} 变为 ${s.bag.length-1}，仍由你落子。`;
    const choices = ['gold','lock','temp'].map(t => `<button class="option craft" data-act="${t}" ${can?'':'disabled'}>${stone(t)}<span><strong>${names[t]}</strong>${powers[t]}</span></button>`).join('');
    modal('炼棋',`<p>用手中 <strong>2 颗普通棋</strong> 炼成 1 颗特殊棋。每次连五后恢复一次机会，不能累积。</p>
      <p class="craft-cost">${intro}</p>`+choices+row(action('close','返回棋局')),
      {gold:()=>fuse('gold'),lock:()=>fuse('lock'),temp:()=>fuse('temp'),close});
  }
  function fuse(type) {
    const next = Game.fuse(s,type);
    if (!next) return;
    close();s=next;states.push(s);slot=0;
    lastNotice=['炼成 · '+names[type],'余子 −1。下次连五后可再次炼棋。','fusion'];
    persist();render();Sfx.play('fuse');
    $('hand').firstElementChild.classList.add('born');
  }

  function returnToRun() {
    close(); mode='';lastNotice=null;s=states.at(-1);slot=startGold();focusAt=24;
    render();checkDialog();
  }
  function checkDialog() {
    if (trialDone()) {
      const success = s.score>=900;
      Sfx.play(success?'reward':'pick');
      modal(success?'借位反击成功':'试炼结束',`<b class="big">${s.score} 分</b>
        <p>${success ? 'D3 铺垫，翻倍棋落在 D4。一手双线 200 分，翻倍棋 ×2，借位再 ×2，单手拿到 800 分。' :
        '试试先用普通棋下 D3。让白棋清掉 D4，再用翻倍棋补上十字交点，就能一手拿到 800 分。'}</p><p>试炼不计入最高分，原局已保留。</p>`+
        row(action('again','再试一次',!success),action('back','返回棋局',success)),{again:()=>newRun(Game.demo()),back:returnToRun});
    } else if (s.over) {
      Sfx.play('over');
      modal(s.over === 'empty' ? '余子已尽' : '无处落子',`<b class="big">${s.score.toLocaleString('en-US')} 分</b><p>共下 ${s.turn} 手，连五 ${s.clears} 次，共 ${s.lines} 条线。</p>${pastChoices()}<p>${levelName(s)}最高分 ${records[s.level]}　·　种子 ${s.seed}</p>`+
        row(action('same','同局重试'),action('new','再来一局',true)) + row(action('close','回看棋盘')),
        {same:()=>newRun(s.intro?intro():Game.create(s.seed, s.level)),new:()=>randomRun(),close});
    } else if(s.reward) { Sfx.play('reward'); reward() }
  }
  function undo() {
    if (busy || dlg.open) return;
    if (mode) {mode='';render();reward();return}
    const list = historyList();
    if (list.length<2) return;
    list.pop();
    s = list.at(-1);slot = startGold();lastNotice=null;focusAt=24;
    persist(); render();Sfx.play('pick');
  }
  function pick(k, keyboard = false) {
    if (busy || s.reward || s.over || trialDone() || !s.bag[k] || dlg.open) return;
    clearHover();slot=k;Sfx.play('pick');stats();status();
    if(keyboard) cell(focusAt)?.focus({preventScroll:true});
  }
  $('hand').onclick = e => {
    const b = e.target.closest('[data-slot]');
    if (b) pick(+b.dataset.slot);
  };
  $('build').onclick = showBuild;
  $('fuse').onclick = fuseDialog;
  $('undo').onclick = undo;
  $('rules').onclick = rules;
  $('restart').onclick = () => restart();
  $('training').onclick = () => {
    if (s.reward) {mode='';render();reward()}
    else if(s.demo) returnToRun();
    else newRun(Game.demo());
  };
  $('close').onclick = close;
  dlg.onclick = e => {if(e.target === dlg && !$('close').hidden) close()};
  $('sound').onclick = () => {
    isMuted = !isMuted; save('mute',isMuted);sound();
    if (!isMuted) {Sfx.unlock();Sfx.play('pick')}
  };
  document.addEventListener('pointerdown',()=>Sfx.unlock(),{passive:true});
  const pointAt = e => e.target.closest('[data-i]');
  board.addEventListener('pointermove', e => {
    const btn = pointAt(e);
    if (e.pointerType==='mouse') {
      if(btn) showPreview(+btn.dataset.i); else clearHover();
    }
  });
  board.addEventListener('pointerleave',clearHover);
  // Short touches use native click. A long press previews without committing.
  board.addEventListener('pointerdown',e=>{
    const btn = pointAt(e);
    if (!btn || busy || e.pointerType==='mouse' || !e.isPrimary) return;
    activePointer = {x:e.clientX,y:e.clientY,preview:false};
    activePointer.timer = setTimeout(()=>{
      if (activePointer) { activePointer.preview=true; showPreview(+btn.dataset.i) }
    },310);
  });
  board.addEventListener('pointermove',e=>{
    if (!activePointer || e.pointerType==='mouse') return;
    if (Math.hypot(e.clientX-activePointer.x,e.clientY-activePointer.y)>12) {
      clearTimeout(activePointer.timer);activePointer.preview=true;
    }
  });
  board.addEventListener('pointercancel',()=>{clearTimeout(activePointer?.timer);activePointer=null;clearHover()});
  board.addEventListener('pointerup',()=>{
    clearTimeout(activePointer?.timer);
    if (activePointer?.preview) {clearHover();activePointer.ended=performance.now()}
  });
  board.oncontextmenu = e=>e.preventDefault();
  board.onclick = e => {
    const btn = pointAt(e);
    const skip = activePointer?.preview && performance.now()-activePointer.ended<500;
    activePointer=null;
    if (btn && !skip) play(+btn.dataset.i,e.detail===0);
  };
  board.addEventListener('focusin',e=>{
    const b = pointAt(e);
    if (b?.matches(':focus-visible')) showPreview(+b.dataset.i);
  });
  board.onfocusout = clearHover;
  document.addEventListener('keydown',e=>{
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
  sound();render();
  // A shared position only opens a prompt. Refresh should resume the run.
  const params = new URLSearchParams(location.search);
  const seed = params.get('seed'), level = params.get('level');
  if (/^\d{1,10}$/.test(seed) && Number(seed) <= 0xffffffff) {
    restart({seed:Number(seed), level:Game.levels.includes(level) ? level : 'standard'});
    params.delete('seed');
    params.delete('level');
    try {
      history.replaceState(null, '', location.pathname + (params.size ? '?' + params : '') + location.hash);
    } catch { /* Local files can disallow History API changes. */ }
  } else checkDialog();
})();
