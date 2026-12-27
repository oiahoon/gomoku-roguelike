// Read only the surviving undo branch. Never add counters to saved games or replays.
const Recap = (() => {
  'use strict';
  const G = typeof Game !== 'undefined' ? Game : require('./engine.js');
  const I = typeof Insight !== 'undefined' ? Insight : require('./insight.js');
  const Y = typeof Payout !== 'undefined' ? Payout : require('./payout.js');
  const pieces = {normal:'普通棋',gold:'翻倍棋',anchor:'永恒棋',lock:'封锁棋',temp:'留场棋'};
  const fmt = n => n.toLocaleString('en-US');

  // Only a finished, reproducible run can set a new personal target.
  // Keep it distinct from an invitation's goal and from the ranked replay.
  function rematch(s) {
    if(s.demo || s.intro || s.goal || s.aiVersion!==G.aiVersion ||
        (s.adventure && s.rulesVersion!==G.rulesVersion))return;
    const best=Math.max(s.chase||0,s.over?s.score:0);
    if(Number.isSafeInteger(best) && best>0 && best<1e8)return best;
  }
  function chase(s) {
    if(!s.chase || s.goal || !Number.isSafeInteger(s.chase) || s.chase<1 || s.chase>=1e8)return;
    const diff=s.score-s.chase,amount=fmt(Math.abs(diff));
    const result=diff>0?'超出 '+amount+' 分':diff<0?'还差 '+amount+' 分':'已追平';
    return {label:diff>0?'已超越':diff===0?'已追平':(s.score?'差 ':'追 ')+amount,
      detail:'同局目标 '+fmt(s.chase)+' 分 · '+result,result};
  }

  function style(moves) {
    let stops=0, recovered=0, gold=0, bonus=0, chain=0, relays=0, relayPoints=0;
    const borrow=[], multiple=[], arts=[];
    for(const {before,after,gain} of moves) {
      if(after.reply==='interrupted') stops++;
      if(!gain) continue;
      if(after.lines-before.lines>1) multiple.push(gain);
      const r=after.receipt;
      if(r?.turn!==after.turn || r.points!==gain) continue; // Earlier saves may lack a receipt.
      if(G.cascade(before) && before.relayLeft>0 && G.relayValue(before)===400 &&
         after.relays===(before.relays||0)+1 && r.relayBonus===400 && gain>=r.relayBonus) {
        relays++;
        relayPoints+=r.relayBonus;
      }
      const art=Y.school(r);
      if(art && art.school===before.school?.id &&
          after.school?.bonus-before.school.bonus===art.value) arts.push(art);
      if(r.borrowFactor===2 || r.borrowFactor===3) borrow.push(gain);
      if(r.gold===true) gold++;
      if(Number.isSafeInteger(r.returned) && r.returned>0) recovered+=r.returned;
      if(Number.isSafeInteger(r.streakBonus) && r.streakBonus>0) {
        chain++;
        bonus+=r.streakBonus;
      }
    }
    const total = hits => hits.length+' 手共得 '+fmt(hits.reduce((a,b)=>a+b,0))+' 分';
    if(relays>=2) return ['强化传势',relays+' 次 · 合计 +'+fmt(relayPoints)];
    if(multiple.length) return ['一手多线',total(multiple)];
    if(borrow.length && (borrow.length>1 || borrow[0]>=1000)) return ['借位反击',total(borrow)];
    if(recovered>=24 && gold*2<moves.filter(m=>m.gain).length) return ['以战养战','连五回收 '+recovered+' 颗'];
    // A school can change during a run. Don't attribute prior hits to a later mastery.
    const points=arts.reduce((sum,a)=>sum+a.value,0);
    if(arts.length>=2 && points>bonus) {
      const label=arts.every(a=>a.label===arts[0].label)?arts[0].label:'流派绝学';
      return [label,arts.length+' 次 · 合计 +'+fmt(points)];
    }
    if(chain>=2) return ['连续抢攻',chain+' 手获连击加分 · 共 +'+fmt(bonus)];
    if(stops>=2) return ['封锁抢先','白棋被阻断 '+stops+' 次'];
    if(borrow.length) return ['借位反击',total(borrow)];
    if(gold) return ['翻倍得分','翻倍棋参与 '+gold+' 次连五'];
    if(recovered) return ['以战养战','连五回收 '+recovered+' 颗'];
    if(stops) return ['封锁抢先','白棋被阻断 1 次'];
    const first=moves.find(m=>m.gain);
    return first ? ['稳扎稳打','第 '+first.after.turn+' 手首次得分'] : ['起手布局','尚未连五'];
  }

  const coord=(i,w)=>String.fromCharCode(65+i%w)+(1+Math.floor(i/w));
  // Offer the exact pre-move snapshot, including any fusion already performed.
  // Never try to recover the position by parsing the Chinese advice.
  function lesson(before,kind,solution,points=0) {
    const goal={save:'只剩一颗，想办法再争取一手。',borrow:'用刚腾出的空位，借位拿到至少 '+fmt(points)+' 分。',
      lock:'两手内连五，想办法护住缺口。',escape:'两手内连五，别让白棋堵死去路。'}[kind];
    return {before,kind,goal,solution,points,steps:kind==='lock'||kind==='escape'?2:1};
  }

  // Only on the last three placements, when a single five would cross the
  // stage. Try a handful of openers, then reuse the two-move coach. Verify
  // every placement (including white's replies) before suggesting a drill.
  const crossings=new WeakMap();
  function crossing(before) {
    if(crossings.has(before)) return crossings.get(before);
    let found=null, budget=6;
    for(let i=0;i<before.board.length && budget;i++) {
      if(!G.legal(before,i)) continue;
      budget--;
      const next=G.play(before,i)?.state;
      if(!next || next.over || next.reward || next.stage!==before.stage || next.bag.length!==2) continue;
      const plan=I.escape(next);
      if(!plan || plan.fuse) continue;
      const last=G.play(next,plan.i,plan.slot)?.state;
      if(!last || last.bag.length!==1) continue;
      const hole=plan.ends.find(j=>{
        const end=G.play(last,j)?.state;
        return end && !end.over && end.stage>before.stage;
      });
      if(hole==null) continue;
      const move=(state,j,k=0)=>pieces[state.bag[k]]+'下 '+coord(j,state.w);
      const tip=last.borrow.includes(hole)?'留意白棋清线后腾出的空位。':'先为最后一颗棋留好缺口。';
      found={kind:'crossing',before,steps:3,goal:'三手内过境。'+tip,
        solution:[move(before,i),move(next,plan.i,plan.slot),move(last,hole)].join('，')+'，连五过境。'};
      break;
    }
    crossings.set(before,found);
    return found;
  }

  function tip(moves,end) {
    const last=moves.at(-1).before;
    // A score alone does not guarantee another turn. Insight checks refunds,
    // white's reply, stage gifts, board capacity and resurrection together.
    const rescue=I.last(last);
    if(rescue && rescue.kind!=='end') {
      const move=pieces[last.bag[0]]+'下 '+coord(rescue.i,last.w);
      return lesson(last,'save','悔棋后用'+move+'，'+(rescue.points?'可得 '+fmt(rescue.points)+' 分，':'')+'还能继续下。');
    }

    const third=moves.at(-3)?.before;
    if(end.adventure && !end.intro && end.over==='empty' && G.target(end)-end.clears===1 &&
        third?.bag.length===3 && third.clears===end.clears) {
      const retry=crossing(third);
      if(retry) return retry;
    }

    // The last eight placements match the journal. Match the hand *after*
    // any fusion and use the coordinates *before* a possible expansion.
    const recent=moves.slice(-8).reverse();
    for(const {before:s,after,gain} of recent) {
      if(gain || !s.borrow.length) continue;
      for(const p of I.borrow(s)) {
        if(p.factor<2 || G.play(s,p.i,p.slot).state.over) continue;
        const which=s.bag.slice(0,3).some((type,k)=>type===s.bag[p.slot] && !G.same(s,k,p.slot)) ? '第 '+(p.slot+1)+' 颗' : '';
        return lesson(s,'borrow','第 '+after.turn+' 手若用'+which+pieces[s.bag[p.slot]]+'下 '+coord(p.i,s.w)+'，可借位得 '+fmt(p.points)+' 分。',p.points);
      }
    }
    if(end.over==='stuck') return '棋盘变挤时，优先用普通棋连五腾出空位。第 2、4 次连五还可以选扩盘。';
    // Only suggest protecting the hole if a lock was in hand or craftable,
    // the opponent can no longer fill the hole and the finish remains legal.
    for(const {before:s,after,gain} of recent) {
      const a=after.action;
      if(gain || a?.turn!==after.turn || a.defense!=='block' || !G.legal(s,a.at)) continue;
      const slot=s.bag.slice(0,3).indexOf('lock');
      const ready=slot<0 ? G.fuse(s,'lock') : s;
      if(!ready || ready.bag.length<2) continue;
      const next=G.play(ready,a.i,Math.max(slot,0))?.state;
      if(!next || !G.blocked(next,a.at)) continue;
      const finish=G.play(next,a.at);
      if(!finish?.black.points || finish.state.over) continue;
      return lesson(s,'lock','第 '+after.turn+' 手'+(slot<0?'先炼出':'换用')+'封锁棋下 '+coord(a.i,s.w)+
        '，白棋就堵不住 '+coord(a.at,s.w)+'，下一手可连五。');
    }
    for(const {before:s,after,gain} of recent) {
      if(gain || !s.adventure) continue;
      const plan=I.escape(s);
      if(!plan || (plan.i===after.action?.i && plan.type===after.action?.type)) continue;
      const ready=plan.fuse ? G.fuse(s,plan.type) : s;
      const next=ready && G.play(ready,plan.i,plan.slot)?.state;
      // White may have taken one end of a fork in this particular game.
      const gaps=next && plan.ends.filter(j=>{
        const finish=G.play(next,j);
        return finish?.black.points && !finish.state.over;
      }).slice(0,2).map(j=>coord(j,s.w)).join(' 或 ');
      if(!gaps) continue;
      const move=(plan.fuse?'先炼出':'用')+pieces[plan.type]+'下 '+coord(plan.i,s.w);
      return lesson(s,'escape','第 '+after.turn+' 手若'+move+'，下一手可在 '+gaps+' 连五。');
    }
    if(!end.clears) return '先连成两端都有空位的四子。白棋一手只能挡住一头。';
    let dry=0;
    for(let i=moves.length-1;i>=0 && !moves[i].gain;i--) dry++;
    if(dry>=6) return '最后 '+dry+' 手没得分。余子紧时，试着把连五的缺口留在禁白点，白棋就无法封堵。';
    const lost=moves.filter(({after})=>after.action?.turn===after.turn && after.action.cost===1).length;
    if(lost>=2 && !moves.some(m=>m.after.reply==='interrupted'))
      return '白棋清线扣了 '+lost+' 颗。试着用封锁棋占住预告点，让白棋停一手。';
    if(end.skills?.includes('echo')) return '先让翻倍棋入线，再用普通棋收尾。「留影」加的基础分也能翻倍。';
    if(moves.some(m=>m.after.receipt?.borrowFactor>1)) return '下次借位前，试着把翻倍棋铺进这条线。两种倍率可以相乘。';
    return '白棋预告连五时，先在它将腾出的空位旁铺一子。下一手借位连上这颗棋，可拿至少两倍分。';
  }

  // Use the same nearby targets during play and at the end of the run.
  // The advance at 28 and the scenery at 30 are not new stages.
  function nextStop(s) {
    if(!G.cascade(s) || s.stage!==7) return '';
    const gift=G.nextGift(s);
    if(G.refill(s) && (s.clears<28 || s.clears>=30)) return '再连五 '+(gift-s.clears)+' 次，可补至 12 颗';
    if(s.clears>=30) return '';
    return gift<30 ? '再连五 '+(gift-s.clears)+' 次，提前补 '+G.giftSize(s)+' 颗' :
      '再连五 '+(30-s.clears)+' 次，见云海';
  }

  function report(history,{showButton=true,primary=false}={}) {
    const end=history?.at(-1);
    const empty={html:'',summary:'',guidance:'',lesson:null};
    if(!end?.over || end.demo) return empty;
    const moves=[];
    for(let i=1;i<history.length;i++) {
      const before=history[i-1],after=history[i];
      if(after.turn!==before.turn+1) continue; // Fusion repeats the placement's receipt.
      moves.push({before,after,gain:after.score-before.score});
    }
    if(!moves.length) return empty;
    const [title,detail]=style(moves);
    const advice=tip(moves,end);
    const drill=typeof advice==='string' ? null : advice;
    const button=drill && showButton?'<button class="'+(primary?'primary':'secondary')+' rehearsal" data-act="rehearse">'+
      '<svg aria-hidden="true"><use href="#attempt"/></svg>重练第 '+(drill.before.turn+1)+' 手</button>':'';
    const summary='<section class="recap" aria-label="本局复盘"><div><h3><small>复盘</small>'+title+'</h3><span>'+detail+'</span></div></section>';
    const guidance=drill ? '<section class="drill-goal" aria-label="重练目标"><p>'+drill.goal+'</p>'+button+
      '<details><summary>查看解法</summary><p>'+drill.solution+'</p></details></section>' :
      '<p class="next-tip">'+advice+'</p>';
    return {lesson:drill,summary,guidance,html:summary+guidance};
  }
  return Object.freeze({report,nextStop,rematch,chase,html:history=>report(history).html});
})();
if(typeof module !== 'undefined' && module.exports) module.exports=Recap;
