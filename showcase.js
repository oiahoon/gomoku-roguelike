// Each replay starts from a fresh position and plays the first visible stone.
// The engine supplies every point, return, trigger and white reply.
const Showcase = (() => {
  'use strict';
  const G = typeof Game !== 'undefined' ? Game : require('./engine.js');
  const M = typeof Moments !== 'undefined' ? Moments : require('./moments.js');

  const examples = [
    {id:'plain', title:'五子连珠', caption:'五颗普通棋连成一线，回收 3 颗。', trial:'tide', path:[0], end:26},
    {id:'cross', title:'双线齐发', caption:'竖线和斜线同时连五，交点只收一次。', seed:4, path:[10,36,38,12,17,30,31,18], end:24},
    {id:'skills', title:'棋诀共鸣', caption:'留影加分，揽月放大借位，回天多收 3 颗。', trial:'skills', path:[17], end:24},
    {id:'peak', title:'一手千钧', caption:'连过两处金脉，翻倍与借位相乘。', trial:'peak', path:[34], end:18},
    {id:'rescue', title:'绝境续局', caption:'最后一颗借位连成七子，回收 7 颗。', trial:'last', path:[48], end:50}
  ];
  const list = Object.freeze(examples.map(({id,title,caption}) => Object.freeze({id,title,caption})));

  function scene(id) {
    const example = examples.find(item => item.id === id);
    if (!example) return null;
    const {trial,seed,path,end} = example;
    let before = trial ? M.trial(trial) : {...G.adventure(seed),demo:true};
    for (const i of path) before = G.play(before,i).state;
    return {before,move:G.play(before,end)};
  }
  return Object.freeze({list,scene});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Showcase;
