// Newest first. Version links, the dialog and cache-key checks share this entry.
const Updates = (() => {
  'use strict';
  const version = '1.10.0';
  const past = [
    ['1.9.0','棋手生涯','五种模式分开记个人纪录，支持同盘再战。算分分步展示，新增前三手引导。'],
    ['1.8.0','棋逢对手','白棋随境界换打法，留意它擅长抢攻、封路还是稳守。'],
    ['1.7.0','借势回春','用借位或多线连五，让续航棋诀也能打出高分。'],
    ['1.6.0','流派成型','第 4 次选择落地生根，此后留场棋参与连五加 90 基础分。选择扩盘则可改造出封锁棋。'],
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
      '<h3>绝境借位</h3><p>只剩两颗棋，先让白棋连五，最后一颗也能扳回局面。</p></section>'+
      '<div class="changes"><p><strong>快速收官</strong>　冒险最后 1～2 颗已无法得分时，可一键代下。手数照计，支持悔棋。</p>'+
      '<p><strong>破局提示</strong>　连续 5 手无分且只剩 2～4 颗时，额外寻找白棋清线后的借位机会。</p>'+
      '<p><strong>高手抢攻</strong>　僵持 4 手后白棋更愿意冲四。第 10、15、21 次连五各补 4 颗。旧局沿用原规则。</p>'+
      '<p><strong>两手试炼</strong>　挑战真实残局，用最后一颗棋回收 7 颗。原局会保留。</p></div>'+
      '<details class="past"><summary>往期更新</summary>'+history+'</details>';
  }
  return Object.freeze({version,html});
})();
if(typeof module!=='undefined' && module.exports) module.exports=Updates;
