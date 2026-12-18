// A daily challenge is identified by its Beijing calendar date. Its opening
// modifies a fresh plain bag, never the shared turn rules or the RNG stream.
const Festival = (() => {
  'use strict';
  const S = typeof Spirit !== 'undefined' ? Spirit : require('./spirit.js');
  const first = '2026-12-19';
  const rotations = [
    {id:'diamond', name:'四象金阵', description:'C3、E3、C5、E5 各有一处金脉。',
      tip:'沿对角线穿过两处金脉，再用翻倍棋收尾。'},
    {id:'heart', name:'长青一子', description:'天元 D4 已有一颗永恒棋，棋袋剩 23 颗。',
      tip:'围绕天元准备两条线，第一条收完就换方向。'},
    {id:'springs', name:'四泉归流', description:'开局 22 颗棋，四处泉眼环绕天元，每用一处多回收一颗。',
      tip:'让连五穿过 D3 和 D5，或 C4 和 E4，一次补两颗。'},
    {id:'gold', name:'流金双至', description:'两颗普通棋变成翻倍棋，第一颗就在起手。',
      tip:'同一手的翻倍棋只翻一次，分开用能多赚一手。'},
    {id:'gates', name:'四门禁白', description:'B2、F2、B6、F6 都禁白，天元 D4 多一处金脉。',
      tip:'把禁白点留到最后收线。斜线畅通时，试着穿过天元。'},
    {id:'frontier', name:'东境初开', description:'开局向东多出一列，棋盘从 8 × 7 起步，一颗普通棋换成留场棋。',
      tip:'在右边线布局，让留场棋做两条线的交点。'}
  ].map(Object.freeze);
  const valid = d => typeof d==='string' && /^20\d\d-\d\d-\d\d$/.test(d) &&
    Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
  function rule(d) {
    if (!valid(d) || d<first) return null;
    const days=(Date.parse(d)-Date.parse(first))/86400000;
    return rotations[days%rotations.length];
  }
  function open(base,date) {
    if (!valid(date) || !base?.adventure || base.turn!==0 || base.fused || base.starter!=='plain' ||
        base.seed!==Number(date.replaceAll('-','')) || base.daily)
      throw RangeError('Invalid daily opening');
    const variant=rule(date);
    if (!variant) return {...base,daily:date};
    const s={...base,daily:date,board:base.board.slice(),terrain:base.terrain.slice(),
      bans:base.bans.slice(),bag:base.bag.slice()};
    // Make room for a formation without deleting other terrain, changing
    // the number of black bans or accidentally overlapping two effects.
    function place(layer,type,points,extra=false) {
      if (!extra) s[layer]=s[layer].map(v=>v===type?null:v);
      for (const i of points) {
        const site=s.bans[i]?'bans':s.terrain[i]?'terrain':null;
        if (site) {
          const j=s.board.findIndex((_,k)=>k!==24 && !points.includes(k) && !s.bans[k] && !s.terrain[k]);
          s[site][j]=s[site][i];
          s[site][i]=null;
        }
        s[layer][i]=type;
      }
    }
    switch (variant.id) {
      case 'diamond': place('terrain','gold',[16,18,30,32]);break;
      case 'heart':
        place('board','anchor',[24]);
        s.bag.splice(s.bag.indexOf('anchor'),1);
        break;
      case 'springs':
        place('terrain','spring',[17,23,25,31]);
        for(let n=0;n<2;n++) s.bag.splice(s.bag.lastIndexOf('normal'),1);
        break;
      case 'gates':
        place('bans','white',[8,12,36,40]);
        place('terrain','gold',[24],true);
        break;
      case 'gold':
        s.bag.splice(s.bag.indexOf('normal'),1);
        s.bag.unshift('gold');
        s.bag[s.bag.indexOf('normal',8)]='gold';
        break;
      case 'frontier':
        for (const layer of ['board','terrain','bans']) {
          for(let row=7;row>0;row--) s[layer].splice(row*7,0,null);
        }
        s.w=8;
        s.bag[s.bag.indexOf('normal',4)]='temp';
        break;
    }
    s.spirit=S.start(s);
    return s;
  }
  return Object.freeze({rule,open});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Festival;
