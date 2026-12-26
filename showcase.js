// Each replay starts from a fresh position and plays the first visible stone.
// The engine supplies every point, return, trigger and white reply.
const Showcase = (() => {
  'use strict';
  const G = typeof Game !== 'undefined' ? Game : require('./engine.js');
  const M = typeof Moments !== 'undefined' ? Moments : require('./moments.js');
  // The recorded slots and upgrades use the original v24 bag order.
  const opening = seed => G.adventure(seed,'plain',24);

  const examples = [
    {id:'plain', title:'五子连珠', caption:'五颗普通棋连成一线，回收 3 颗。', trial:'tide', path:[0], end:26},
    {id:'cross', title:'双线齐发', caption:'竖线和斜线同时连五，交点只收一次。', seed:4, path:[10,36,38,12,17,30,31,18], end:24},
    {id:'skills', title:'棋诀共鸣', caption:'留影加分，揽月放大借位，回天多收 3 颗。', trial:'skills', path:[17], end:24},
    {id:'peak', title:'一手千钧', caption:'连过两处金脉，翻倍与借位相乘。', trial:'peak', path:[34], end:18},
    {id:'rescue', title:'绝境续局', caption:'最后一颗借位连成七子，回收 7 颗。', trial:'last', path:[48], end:50}
  ];
  // Frozen routes from four real plain-bag adventures. Each tuple records
  // the board index, the chosen slot and an optional post-clear upgrade.
  const features = [
    {id:'trace', title:'精准回锋', caption:'金线还剩一手，借位命中交点，回锋再得 200 分。', seed:63, end:15,
      path:[[10,2],[4,0],[16,2],[22,1],[15,2],[29,2],[8,2],[1,0,'spring'],[17,1],[18,1],[19,1]]},
    {id:'duet', title:'星落天涯', caption:'一条斜线连到边缘，飞星与临渊合鸣。', seed:5, end:41,
      path:[[31,2],[17,0],[24,0],[38,2],[45,0,'edgewise'],[19,0],[37,0],[25,2],[43,0,'gold'],
        [37,2],[43,0],[19,1,'slant'],[19,0],[24,0],[17,0],[10,0],[9,0],[33,0],[26,0],[5,0]]},
    {id:'spirit', title:'月魂借位', caption:'觉醒的月魂再次借位，额外获得 240 分。', seed:75, end:25,
      path:[[32,1],[18,1],[25,1],[11,2],[4,1,'forge'],[4,1],[2,1],[3,1],[1,2],[5,1,'gold'],[33,1],
        [17,1],[9,1],[10,2],[11,2],[12,1],[8,0,'greed'],[19,1],[16,1],[10,1],[9,1]]},
    {id:'omen', title:'三星连珠', caption:'流星雨中，一条斜线穿过三颗星，额外获得 800 分。', seed:25, end:8,
      path:[[24,0],[32,1],[16,0],[8,0],[40,0,'slant'],[30,0],[18,0],[36,0],[42,0,'gold'],
        [16,0],[40,0],[8,1,'edgewise'],[16,1],[40,2],[31,0],[30,0]]},
    {id:'epic', title:'万象归一', caption:'双斜线借位，四重倍率叠加，两组合鸣同时触发。', end:19}
  ];
  const menu = items => Object.freeze(items.map(({id,title,caption}) => Object.freeze({id,title,caption})));
  const list=menu(examples), special=menu(features);

  function feature({id,seed,path}) {
    if (id==='epic') return G.play(M.trial('epic'),37).state;
    let s=opening(seed);
    for (const [i,slot,choice] of path) {
      s=G.play(s,i,slot).state;
      if (choice) s=G.upgrade(s,choice);
    }
    return {...s,demo:true,drill:id,score:0,peak:0};
  }

  const tableaux=[
    {id:'dragon',title:'苍龙入海',caption:'双线交汇，借位三倍，苍龙潜入最后落子处。',source:'skills'},
    {id:'summit',title:'镇岳落印',caption:'封手棋连五，镇岳大成，山印落定。'},
    {id:'stars',title:'星罗天河',caption:'斜线直抵边缘，飞星、临渊合鸣，五子连成星宿。',source:'duet'},
    {id:'spring',title:'青木逢春',caption:'末子续局，收回一颗开一朵花，七子归来。',source:'rescue'},
    {id:'phoenix',title:'凤凰浴火',caption:'双斜线交会，四重倍率，两组合鸣，一手破万。',source:'epic'}
  ];
  const wonders=menu(tableaux);
  // A v31 lock run. Rebuild the board expansion, rewards and school
  // from the original moves so the seal lands on a genuine guard mastery.
  function summit() {
    let s=G.adventure(937112,'lock',31);
    for(const [i,slot,kind,side] of [
      [32,1],[18,1],[15,2],[16,1],[29,1],[33,0],[30,0],[31,1,'heal'],[39,0],[32,2],[22,0],
      [38,2],[36,0],[29,0],[43,0,'gold'],[40,0],[41,0],[37,1,'patience'],[26,1],[28,0],[30,0],
      [20,0],[34,0],[17,1],[14,0,'edge','E'],[43,0],[50,2,'cross'],[20,0],[35,0],[33,0],
      [18,0],[29,0],[43,0],[45,1],[54,1],[27,0,'seal'],[37,0],[35,0],[21,0],[19,0],[18,2],[45,0]
    ]) {
      s=G.play(s,i,slot).state;
      if(kind)s=G.upgrade(s,kind,side);
    }
    const before={...s,score:0,peak:0};
    return {before,move:G.play(before,34,2)};
  }

  function scene(id) {
    if(id==='summit')return summit();
    id=tableaux.find(t=>t.id===id)?.source || id;
    const extra = features.find(item=>item.id===id);
    if (extra) {
      const before=feature(extra);
      return {before,move:G.play(before,extra.end)};
    }
    const example = examples.find(item => item.id === id);
    if (!example) return null;
    const {trial,seed,path,end} = example;
    let before = trial ? M.trial(trial) : {...opening(seed),demo:true};
    for (const i of path) before = G.play(before,i).state;
    return {before,move:G.play(before,end)};
  }
  return Object.freeze({list,special,wonders,scene});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Showcase;
