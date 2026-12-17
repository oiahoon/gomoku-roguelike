// Newest first. Version links, the dialog and cache-key checks share this entry.
const Updates = (() => {
  'use strict';
  const version = '1.4.0';
  const past = [
    ['1.3.0','棋诀共鸣','同榜重名自动编号。16 门棋诀与 4 种特殊棋子有了触发特效，白棋更会防反击。'],
    ['1.2.0','高光回看','可以回看连五前的棋形、得分算式和最佳一手，新增破千与连封试炼。'],
    ['1.1.0','预告与阻断','普通棋占位会让白棋改走，封锁棋可让它停手。手记保留最近 8 手。'],
    ['1.0.0','随手对弈','增加快节奏和落子确认。邀请好友挑战同盘，冒险榜与每日榜开放。']
  ];
  function html() {
    const history=past.map(([v,title,detail])=>
      '<div><b>v'+v+'　'+title+'</b><p>'+detail+'</p></div>').join('');
    return '<section class="release"><div class="release-head"><b>v'+version+'</b>当前版本</div>'+
      '<h3>顺水推舟</h3><p>白棋就要连五了。先别急着堵，试试借它清出的空位拿四倍分。</p></section>'+
      '<div class="changes">'+
      '<p><strong>看清下一手</strong>　悬停或长按预演借位。白棋清线后，空圈表示新空位，青点能连五，金色数字标出借位倍率。</p>'+
      '<p><strong>落子有回音</strong>　活三、活四和双重威胁有了短促的声光提示。只剩一颗棋时，会提示是否还有机会续局。</p>'+
      '<p><strong>棋袋随你成长</strong>　冒险首选更容易生效。第 4 次连五的改造也会影响之后的特殊棋补给。生生不息与回天获得加强。</p>'+
      '<p><strong>复盘有迹可循</strong>　终局总结本局打法，回看错过的借位、封锁或续局机会。</p></div>'+
      '<details class="past"><summary>往期更新</summary>'+history+'</details>';
  }
  return Object.freeze({version,html});
})();
if(typeof module!=='undefined' && module.exports) module.exports=Updates;
