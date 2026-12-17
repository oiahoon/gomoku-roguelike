/* Describe resolved moves independently of hover, rewards and the next forecast.
   Coordinates refer to the position at play time, even after a north/west upgrade. */
const Turns = (() => {
  'use strict';
  const pieces={normal:'普通棋',lock:'封锁棋',gold:'翻倍棋',anchor:'永恒棋',temp:'留场棋'};
  const defense={block:'挡住了你的连五',fork:'抢占了两条进攻路线的交点',
    guard:'封住了一条成五路线',read:'提前拆掉了你的连攻机会',
    counter:'放弃冲四，防你在它清线后借位得分'};
  const point=(i,w)=>String.fromCharCode(65+i%w)+(1+Math.floor(i/w));
  function record(move, width) {
    const {black:b,white:w}=move, r=move.beforeExpand || move.state;
    return {turn:r.turn,width,i:b.i,type:b.type,points:b.points,reply:r.reply,
      aim:r.aim,at:r.replyAt,clear:!!w?.lines.length,cost:w?.cost||0,wind:!!w?.wind,
      ...(Object.hasOwn(defense,r.defense) ? {defense:r.defense} : {})};
  }
  function describe(t) {
    if(!t || !Number.isSafeInteger(t.turn) || !Number.isInteger(t.width) || t.width<7 || t.width>9 ||
      !Object.hasOwn(pieces,t.type) || !Number.isSafeInteger(t.points)) return null;
    const valid=i=>Number.isInteger(i) && i>=0 && i<t.width*9;
    if (!valid(t.i)) return null;
    const pos=i=>point(i,t.width);
    const black=pieces[t.type]+' '+pos(t.i)+(t.points?'  +'+t.points:'');
    const base={turn:t.turn,black,kind:t.reply};
    if(t.reply==='ended') return {...base,short:'余子耗尽 · 对局结束',detail:'黑棋结算后余子耗尽，白棋无需应手。'};
    if(t.reply==='blocked') return {...base,short:'白棋无处落子',detail:'余下的交叉点都不可供白棋落子，本手跳过。'};
    if(t.reply==='interrupted' && valid(t.aim)) return {...base,
      short:'阻断 '+pos(t.aim)+' · 白棋停手',
      detail:'封锁棋挡住了 '+pos(t.aim)+' 的预告。白棋本回合停手。'};
    if(!valid(t.at)) return null;
    const reroute=t.reply==='redirected' && valid(t.aim);
    if(!reroute && t.reply!=='played') return null;
    const place=pos(t.at);
    const cost=t.cost?'余子 −1':t.wind?'借东风免扣':'末子保护';
    const short=(reroute?'白棋改走 ':'白棋 ')+place+(t.clear?' · 连五'+(t.cost?' −1':''):'');
    const reason=Object.hasOwn(defense,t.defense)?'，'+defense[t.defense]:'';
    const detail=(reroute?'预告点 '+pos(t.aim)+' 被占，白棋改走 '+place:'白棋落在 '+place)+
      (t.clear?' 连五清线，'+cost+'。':reason+'。');
    return {...base,short,detail,clear:t.clear};
  }
  function recent(states,limit=8) {
    const rows=[];
    for(let k=states.length-1;k>=0 && rows.length<limit;k--) {
      const state=states[k];
      if(state.turn===rows.at(-1)?.turn || state.turn!==state.action?.turn) continue;
      const item=describe(state.action);
      if(item) rows.push(item);
    }
    return rows;
  }
  return Object.freeze({record,describe,recent});
})();
if (typeof module !== 'undefined' && module.exports) module.exports=Turns;
