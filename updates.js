// Newest first. Version links, the dialog and cache-key checks share this entry.
const Updates = (() => {
  'use strict';
  const version = '1.9.0';
  const past = [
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
      '<h3>棋手生涯</h3><p>点「最高」回看个人纪录，带着目标分再战同一盘棋。</p></section>'+
      '<div class="changes"><p><strong>个人纪录</strong>　山海行、每日和三档自由对局分别记录。正式终局会显示突破，纪录只保存在本机。</p>'+
      '<p><strong>算分更直观</strong>　依次看清基础分、倍率和连击。初次冒险跟着前三手提示就能开局。</p>'+
      '<p><strong>一起上线</strong>　余子告急时可点破局提示。第 4 次改造决定棋袋走向，白棋会随境界换打法。</p>'+
      '<p><strong>两手试炼</strong>　试试「借势回春」，用续航棋诀拿到 1,000 分。试炼会保留原局。</p></div>'+
      '<details class="past"><summary>往期更新</summary>'+history+'</details>';
  }
  return Object.freeze({version,html});
})();
if(typeof module!=='undefined' && module.exports) module.exports=Updates;
