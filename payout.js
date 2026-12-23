// A read-only breakdown of one black clear. Coordinates belong to the
// placement board, before the white reply and any automatic expansion.
const Payout = (() => {
  'use strict';
  const G = typeof Game !== 'undefined' ? Game : require('./engine.js');
  const A = typeof Arts !== 'undefined' ? Arts : require('./arts.js');
  const S = typeof Spirit !== 'undefined' ? Spirit : require('./spirit.js');
  const O = typeof Omens !== 'undefined' ? Omens : require('./omens.js');
  // Receipts can come from browser storage. Only known rewards can appear
  // in the score banner or in HTML, and each can pay once per placement.
  function boons(b) {
    if (!Array.isArray(b.boons) || !b.boons.length) return [];
    const {labels}=typeof Paths !== 'undefined' ? Paths : require('./paths.js');
    const out=[];
    for (const item of b.boons) {
      if (!item) continue;
      const {id:tag,label,value,i}=item;
      if (typeof tag!=='string' || !Object.hasOwn(labels,tag) || !labels[tag].includes(label) ||
          !Number.isSafeInteger(value) || value<1 || !Number.isInteger(i) || i<0 || i>=81 ||
          out.some(e=>e.tag===tag)) continue;
      out.push({tag,label,value,i});
    }
    return out;
  }
  // A school can coincide with all three path rewards. Keep it out of
  // boons so that learning a school never counts towards 山海同鸣.
  function school(b) {
    if (!b.schoolHit || !Number.isInteger(b.i) || b.i<0 || b.i>=81) return null;
    const {id,level,value}=b.schoolHit;
    const {list}=typeof Schools !== 'undefined' ? Schools : require('./schools.js');
    const art=list.find(s=>s.id===id);
    if (!art || ![2,3].includes(level) || value!==art.bonus*(level-1)) return null;
    return {tag:'school',school:id,level,label:art.name+(level===3?'大成':'绝学'),value,i:b.i};
  }
  function extras(b) {
    const out=[];
    function add(tag,label,value,i,skills) {
      if (Number.isSafeInteger(value) && value>0) out.push({tag,label,value,i,skills});
    }
    for (const p of A.pairs) if (Array.isArray(b.duets) && b.duets.includes(p.id))
      add('duet',p.name,p.bonus,b.i,p.skills);
    const spirit=b.spiritHit, omen=b.omenHit;
    if (spirit && Object.hasOwn(S.forms,spirit.form)) add('spirit',S.forms[spirit.form].name,b.spiritBonus,spirit.i);
    if (omen && Object.hasOwn(O.names,omen.kind)) {
      const name=omen.kind==='meteor' && omen.count===3 ? '三星连珠' :
        omen.kind==='twins' && b.omenBonus===75 ? '双生蓄力' : O.names[omen.kind];
      add('omen',name,b.omenBonus,omen.i);
    }
    // Both traces share one receipt and one beat. Either can hit on its own.
    const trace=b.traceHit || b.secondHit;
    if (trace) {
      const label=b.traceHit && b.secondHit ? (b.starfall?'星落双回锋':'双线回锋') :
        b.starfall?'星落回锋':b.secondHit?'星罗回锋':trace.anchor?'永恒回锋':trace.precise?'精准回锋':'回锋';
      add('trace',label,b.traceBonus,trace.i);
    }
    out.push(...boons(b));
    const hit=school(b);
    if (hit) out.push(hit);
    if(b.tideBonus===180) out.push({tag:'school',school:'tide',level:2,label:'逐浪初潮',value:180,i:b.i});
    if(b.relayBonus===400) add('relay','强化传势',400,b.i);
    else if(b.relayBonus===250) add('relay','传势',250,b.i);
    return out;
  }
  const names = {
    echo:'留影', slant:'飞星', root:'长生', seal:'镇山', edgewise:'临渊',
    heal:'生生不息', spring:'春回', patience:'厚积薄发', cross:'回天', wind:'借东风'
  };

  function recovery(b) {
    const has = id => b.effects.includes(id);
    const groups = [
      {label:'基础回收',count:Math.floor(b.removed.length*3/5)},
      {label:'泉眼',count:b.tiles.spring}
    ];
    for (const [skill,count] of [['heal',b.healGain ?? b.healBonus],['spring',b.recovered?2:1],['patience',2],['cross',b.crossBonus]]) {
      if (has(skill) && count) groups.push({label:names[skill],skill,count});
    }
    // The engine deducts from the combined pool. For presentation, absorb
    // reductions in the base first, so a surviving skill can still light up.
    // Never animate a stone that was actually lost to greed, decay or a cap.
    const gross = groups.reduce((n,g)=>n+g.count,0);
    const greed = Number(has('greed') && gross>0);
    // Clipped bonuses appear in both gross recovery and deductions. Exclude
    // both sides, then preserve each stone the engine credited to a skill.
    let loss = greed + b.decay - Number(!!b.springBoost && !b.recovered) - Number(b.healGain===0);
    for (const group of groups) {
      const keep = group.skill==='heal' ? b.healGain ?? 0 : Number(group.skill==='spring' && !!b.recovered);
      const spent = Math.min(group.count-keep,loss);
      group.count -= spent;
      loss -= spent;
    }
    return {returns:groups.filter(g=>g.count>0),returned:b.returned,
      forge:has('forge'),greed,decay:b.decay};
  }

  function plan(b,before) {
    if (!b?.points || !b.lines?.length) return null;
    const steps = [];
    let base = 0, multiplier = 1, bonus = 0;
    function push(kind,label,value,detail) {
      if (kind==='multiply') multiplier *= value;
      else if (kind==='bonus') bonus += value;
      else base += value;
      steps.push({kind,label,value,...detail,base,multiplier,bonus,total:base*multiplier+bonus});
    }

    // Each line contributes 100 even when it has more than five stones.
    // Round the cumulative amount so every line lands on exactly 100. A
    // crossing is visited per line, but removals always use the engine's set.
    for (const [line,path] of b.lines.entries()) {
      const label = b.lines.length>1 ? '第 '+(line+1)+' 线' : path.length>5 ? '长连' : '五子连珠';
      let paid = 0;
      for (const [k,i] of path.entries()) {
        const subtotal = Math.floor(100*(k+1)/path.length);
        push('stone',label,subtotal-paid,{i,line,lineEnd:k===path.length-1});
        paid = subtotal;
      }
    }

    const cells = [...new Set(b.lines.flat())];
    const piece = i => i===b.i ? b.type : before?.board?.[i];
    const find = (...types) => cells.find(i=>types.includes(piece(i))) ?? b.i;
    const veins = cells.filter(i=>before?.terrain?.[i]==='gold');
    for (let k=0;k<b.tiles.gold;k++) push('add','金脉',100,{i:veins[k] ?? b.i});
    if (b.pivotBonus) push('add','落地生根',b.pivotBonus,{i:find('temp')});
    for (const skill of b.effects) {
      if (!G.bonuses[skill]) continue;
      let i = b.i;
      if (skill==='root') i = b.wood ?? find('anchor','temp');
      if (skill==='seal') i = find('lock');
      if (skill==='edgewise' && before) {
        const {w,h} = before;
        i = cells.find(j=>j<w || j>=w*(h-1) || j%w===0 || j%w===w-1) ?? i;
      }
      push('add',names[skill],G.bonuses[skill],{skill,i});
    }
    if (b.linkBonus) push('add',b.wave?'逐浪回春':names[b.link]+'联动',b.linkBonus,{skill:b.link,i:b.i});
    if (b.gold && b.goldFactor===3) {
      const goldCells=cells.filter(i=>piece(i)==='gold');
      push('multiply','金乌双金',3,{i:goldCells[0]??b.i,goldCells});
    } else if (b.gold) push('multiply','翻倍棋',2,{i:find('gold')});
    if (b.borrowFactor>1) {
      const moon = b.effects.includes('moon');
      push('multiply',moon?'揽月借位':'借位',b.borrowFactor,moon?{i:b.i,skill:'moon'}:{i:b.i});
    }
    if (b.effects.includes('storm')) push('multiply','破釜',2,{i:b.i,skill:'storm'});
    if (b.effects.includes('greed')) push('multiply','贪狼',b.greedFactor===4?4:b.greedFactor===3?3:2,{i:b.i,skill:'greed'});
    if (b.streakBonus) push('bonus',b.forcedStreak?'镇岳二连':b.streak+' 连击',b.streakBonus);

    for (const {label,value,...detail} of extras(b)) push('bonus',label,value,detail);

    // Only the black receipt is authoritative here. Stage gifts, revival,
    // land expansion and the white tax have their own later animations.
    const stock = recovery(b);
    if (base*multiplier+bonus!==b.points || stock.returns.reduce((n,g)=>n+g.count,0)!==b.returned) return null;
    const reclaimed=Number(steps.some(e=>e.tag==='risk'));
    // Only actual black triggers count. A duet can relight a pair and a
    // wind link can refer to the previous turn without firing again.
    const skills=[...new Set(b.effects)];
    return {steps,base,multiplier,bonus,total:b.points,reclaimed,skills,...stock};
  }
  return Object.freeze({plan,extras,boons,school});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Payout;
