// Newest first. Version links, the dialog and cache-key checks share this entry.
const Updates = (() => {
  'use strict';
  const version = '1.8.0';
  const past = [
    ['1.7.0','棋诀联动','用借位或多线连五，让续航棋诀也能打出高分。'],
    ['1.6.0','流派成型','第 4 次连五时，留场棋可加基础分，扩盘可改造出封锁棋。'],
    ['1.5.0','绝境求生','余子紧张或久未得分时，可以查看两手破局提示。'],
    ['1.4.0','顺水推舟','借位预演、棋形声光、终局复盘和两手试炼开放。'],
    ['1.3.0','棋诀共鸣','同榜重名自动编号。16 门棋诀与 4 种特殊棋子有了触发特效，白棋更会防反击。'],
    ['1.2.0','高光回看','可以回看连五前的棋形、得分算式和最佳一手，新增破千与连封试炼。'],
    ['1.1.0','预告与阻断','普通棋占位会让白棋改走，封锁棋可让它停手。手记保留最近 8 手。'],
    ['1.0.0','随手对弈','增加快节奏和落子确认。邀请好友挑战同盘，冒险榜与每日榜开放。']
  ];
  function html() {
    const history=past.map(([v,title,detail])=>
      '<div><b>v'+v+'　'+title+'</b><p>'+detail+'</p></div>').join('');
    return '<section class="release"><div class="release-head"><b>v'+version+'</b>当前版本</div>'+
      '<h3>棋逢对手</h3><p>白棋随境界换打法，留意它擅长抢攻、封路还是稳守。</p></section>'+
      '<div class="changes"><p>往期内容可在下方展开查看。</p></div>'+
      '<details class="past"><summary>往期更新</summary>'+history+'</details>';
  }
  return Object.freeze({version,html});
})();
if(typeof module!=='undefined' && module.exports) module.exports=Updates;
