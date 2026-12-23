// Presentation only. Reconstruct a winning position from the two adjacent
// checkpoints, before clearing stones, advancing white or expanding the board.
const Moments = (() => {
  'use strict';
  const G = typeof Game !== 'undefined' ? Game : require('./engine.js');
  // These positions were built with the v24 deal, including the ones
  // that replay older scoring rules. Freeze the bag before playing a route.
  const opening = (seed,starter='plain') => G.adventure(seed,starter,24);
  const drills = {
    school:{name:'金乌破阵',start:24,goal:'用翻倍棋穿过金脉，触发金乌绝学'},
    harmony:{name:'山海同鸣',start:16,goal:'借位穿过点睛棋和金脉，完成寻宝并化龙'},
    epic:{name:'万象归一',start:60,goal:'让翻倍棋同时连成两条斜线，单手破万'},
    spirit:{name:'月魂初醒',start:0,goal:'连续两次用青环棋借位，觉醒并兑现月魂'},
    trace:{name:'精准回锋',seed:63,start:10,goal:'两手内用翻倍棋落在金痕交点，单手拿到 600 分'},
    last:{name:'绝境借位',seed:1,start:73,goal:'用最后两颗棋借位连五，回收 7 颗'},
    link:{name:'借势回春',seed:90,start:17,goal:'靠生生不息和借位反击，单手拿到 1,000 分'},
    tide:{name:'顺水推舟',seed:11,start:5,path:[24,23,25,22,15],goal:'借白棋清线，单手拿到 800 分'},
    skills:{name:'棋诀共鸣',start:14,goal:'让翻倍棋、留影、揽月和回天同时生效'},
    peak:{name:'一手千钧',seed:15,path:[2,10,26,24],goal:'单手拿到 1,000 分'},
    chain:{name:'连续阻断',seed:12,path:[0,1,2,5],goal:'连续两次打断白棋'}
  };
  function trial(key) {
    if (!Object.hasOwn(drills,key)) return null;
    if (key==='school' || key==='harmony') {
      // Rebuild the real study choices, trace and pending rewards from
      // the opening. Trial progress is never saved.
      const R=typeof Replay !== 'undefined' ? Replay : require('./replay.js');
      const route=key==='school' ? '2i1j2p243b0xgo2l2o2f2c6x3o3r3u3l3igt392f1b1u041z251h2t' :
        '201z231w1e2o6r266w0o00a01x256r26g40u0c6r2ccp2o';
      let s=key==='school' ? opening(1) : opening(676,'anchor');
      for(const code of route.match(/../g)) s=R.step(s,parseInt(code,36));
      return {...s,demo:true,drill:key,score:0,peak:0};
    }
    if (key==='epic') {
      // A composed puzzle. Play F5 and let white take D2 to clear D3,
      // so the borrow, previous stone and inventory cost follow real rules.
      const s={...opening(17),demo:true,drill:key,spirit:null,stage:3,clears:12,lines:12,
        w:8,h:8,board:Array(64).fill(null),bans:Array(64).fill(null),terrain:Array(64).fill(null),
        level:'expert',turn:60,bag:['normal','gold','normal','normal','normal'],
        skills:['edgewise','slant','moon','greed','storm'],threat:11,lastWhite:43,lastBlack:5,
        upgrades:['gold','gold']};
      for (const i of [1,10,28,33,26,12,5]) s.board[i]='normal';
      for (const i of [19,27,35,43,17,30,40,45]) s.board[i]='white';
      s.terrain[28]='gold';
      return s;
    }
    if (key==='spirit') {
      const s={...opening(42),demo:true,drill:key,bag:['normal','normal','normal'],
        skills:['moon'],borrow:[4],lastBlack:3,threat:18};
      s.terrain.fill(null);
      s.bans.fill(null);
      s.board.fill('normal',0,4);
      s.board.fill('normal',14,18);
      for (const i of [11,25,32,39]) s.board[i]='white';
      return s;
    }
    if (key==='trace') {
      // A seeded game under the original trace rules. No random modifiers.
      let s={...opening(63),rulesVersion:20,spirit:null};
      for(const [i,type='normal'] of [[10,'anchor'],[4],[16,'anchor'],[22],[15],[29],[8],[1,'gold'],[17],[18]]) {
        s=G.play(s,i,s.bag.indexOf(type)).state;
        if(s.reward) s=G.upgrade(s,'spring');
      }
      return {...s,demo:true,drill:key,score:0,peak:0};
    }
    if (key==='last') {
      // Snapshot of a real turn-73 position, frozen so that the puzzle
      // survives future AI changes. White is already committed to C6.
      const board=['.....wbw','.b...wb.','.w....ww','.aw..bbw',
        '.aw..b..','.w..bw..','.bwbbbbw','.bw.....'].join('').split('')
        .map(c=>({b:'normal',w:'white',a:'anchor'})[c]||null);
      const bans=Array(64).fill(null), terrain=Array(64).fill(null);
      bans[2]=bans[38]='white'; bans[18]=bans[43]='black';
      terrain[8]=terrain[45]='gold'; terrain[9]='spring';
      return {...opening(1),demo:true,drill:key,rulesVersion:19,turn:73,w:8,h:8,
        board,bans,terrain,stage:3,level:'expert',clears:13,lines:13,dry:9,revived:true,
        upgrades:['gold','gold'],bag:['normal','normal'],lastBlack:44,lastWhite:58,
        threat:42,rng:560318174,skills:['spring','revive','patience','land','heal'],
        triggers:{spring:4,patience:2,land:1,heal:1,revive:1}};
    }
    if (key==='link') {
      // Freeze the puzzle's opening at v1.7, including its skill choices.
      let s={...opening(90),rulesVersion:17};
      const path=[[18,0],[17,0],[24,2],[31,2],[10,2],[38,1,'heal'],[30,0],[12,0],[6,0,'gold'],
        [17,0],[31,0],[3,1,'spring'],[17,0],[18,1],[16,2],[15,1],[30,1]];
      for(const [i,slot,choice] of path) {
        s=G.play(s,i,slot).state;
        if(choice) s=G.upgrade(s,choice);
      }
      return {...s,demo:true,drill:key,score:0,peak:0};
    }
    if (key==='skills') {
      // Reuse the crossing puzzle with a fixed loadout. No hidden tile bonus.
      const s={...opening(15),...G.demo(),drill:key,score:0,clears:0,lines:0,skills:['echo','moon','cross']};
      s.terrain.fill(null);
      [s.bag[0],s.bag[1]]=[s.bag[1],s.bag[0]];
      return s;
    }
    const {seed,path} = drills[key];
    let s={...opening(seed),rulesVersion:19,spirit:null};
    for(const i of path) s=G.play(s,i,key==='tide' && i===15 ? 2 : 0).state;
    return {...s,demo:true,drill:key};
  }

  // Ignore fusions, which are additional checkpoints for the same placement.
  // Read the current branch instead of keeping a mutable counter across undo.
  function chain(history) {
    let count=0, expected=history.at(-1)?.turn;
    for(let k=history.length-1;k>=0;k--) {
      const s=history[k];
      if(s.turn===expected+1) continue;
      if(s.turn!==expected || s.reply!=='interrupted') break;
      expected--;count++;
    }
    return count;
  }
  function explain(b, before, after) {
    if(!b?.points) return null;
    const sources = [b.gold && (b.goldFactor===3 ? '金乌双金 ×3' : '翻倍 ×2'), b.borrowFactor>1 && '借位 ×'+b.borrowFactor,
      b.effects.includes('storm') && '破釜 ×2',b.effects.includes('greed') && '贪狼 ×'+(b.greedFactor||2)].filter(Boolean);
    const base=b.lines.length*100+b.flat, bonus=b.streakBonus+(b.extra||0);
    // Use the engine's final total. The streak is paid after all multipliers.
    const multiplier=(b.points-bonus)/base;
    const cross=b.lines.length>1;
    const rescued=before.bag.length===1 && !after.over && after.bag.length>0;
    const payout=b.boons?.length || b.schoolHit || b.secondHit || b.starfall ? (typeof Payout !== 'undefined' ? Payout : require('./payout.js')) : null;
    const gifts=payout?.boons(b) || [], school=payout?.school(b);
    const trace=(b.secondHit || b.starfall) && payout.extras(b).find(e=>e.tag==='trace')?.label;
    const names=gifts.map(g=>g.label+' +'+g.value);
    if(school) names.unshift(school.label+' +'+school.value);
    const special=gifts.length>1 ? '山海同鸣' : gifts[0]?.tag==='legend' ? '传奇 · '+gifts[0].label : '';
    const tone=b.points>=1000?'peak':rescued?'rescue':cross?'cross':b.borrow?'borrow':b.streakBonus?'streak':null;
    const title=b.points>=10000 ? '万象归一' : special || school?.label ||
      ({peak:b.points>=2000?'天元':'一手千钧',rescue:'绝境续局',cross:['','','双线齐发','三线齐发','四线齐发'][b.lines.length],
      borrow:b.wave?'逐浪反击':'借位反击',streak:b.streak+' 连击'})[tone] || gifts[0]?.label ||
      trace || (b.traceHit ? b.traceHit.precise?'精准回锋':'回锋' : b.duetBonus ? '棋诀合鸣' : b.spiritHit?.awake ? '灵棋觉醒' : '五子连珠');
    const marks=[...names,b.relayBonus && '传势 +'+b.relayBonus,b.tideBonus && '逐浪初潮 +180',
      b.traceBonus && (trace||'回锋')+' +'+b.traceBonus,b.duetBonus && '合鸣 +'+b.duetBonus,
      b.spiritBonus && '灵棋 +'+b.spiritBonus,b.omenBonus && '异象 +'+b.omenBonus,b.linkBonus && '联动 +'+b.linkBonus, b.pivotBonus && '生根 +'+b.pivotBonus,
      rescued && tone!=='rescue' && '末子续局',cross && tone!=='cross' && b.lines.length+' 线齐发',
      b.tiles.gold && '金脉 +'+100*b.tiles.gold, ...sources,
      b.streakBonus && tone!=='streak' && b.streak+' 连击'].filter(Boolean);
    // Keep the banner short. The review contains the full breakdown.
    const subtitle=school && names.length>=3 ? names.join(' · ') :
      marks.length<=3 ? marks.join(' · ') : names.length ? [...names,'总倍率 ×'+multiplier].join(' · ') :
      [b.linkBonus && '联动 +'+b.linkBonus,cross && b.lines.length+' 线齐发',b.borrowFactor>1 && '借位 ×'+b.borrowFactor,'总倍率 ×'+multiplier,
        bonus && (b.extra?'追加 +':'连击 +')+bonus].filter(Boolean).join(' · ');
    return {base,bonus,multiplier,total:b.points,title,subtitle,tone,sources,rescued};
  }
  function list(history) {
    const result=[];
    for(let n=history.length-1;n>0;n--) {
      const cur=history[n], prev=history[n-1], r=cur.receipt;
      if(!r || r.turn!==cur.turn || cur.turn!==prev.turn+1 || prev.w!==r.w ||
          cur.score-prev.score!==r.points || !Number.isSafeInteger(r.points) || r.points<1) continue;
      const played=cur.action?.turn===cur.turn ? cur.action.type : null;
      // v1.0 deposits receipts without piece names. Only accept a unique match.
      const matches=[];
      const seen=new Set();
      for(let slot=0;slot<3;slot++){
        if(Number.isInteger(r.slot) && slot!==r.slot) continue;
        const type=prev.bag[slot];
        if(!type || (played && type!==played) || seen.has(type)) continue;
        seen.add(type);
        const b=G.preview(prev,r.i,slot);
        if(b?.points===r.points && b.lines.length===r.count && b.returned===r.returned &&
            b.flat===r.flat && b.gold===r.gold && (r.goldFactor===undefined || b.goldFactor===r.goldFactor) &&
            b.borrowFactor===r.borrowFactor &&
            (b.removed.includes(r.i) || cur.lastBlack!==null)) matches.push(b);
      }
      if(matches.length!==1) continue;
      const black=matches[0], score=explain(black,prev,cur);
      const board=prev.board.slice();
      board[black.i]=black.type;
      result.push({before:prev,after:cur,turn:cur.turn,i:black.i,w:prev.w,h:prev.h,board,lines:black.lines,
        points:black.points,title:score.title,score,black,terrain:prev.terrain});
    }
    return result;
  }
  function best(items) {
    return items.reduce((a,b)=>!a || b.points>a.points ? b : a,null);
  }
  return Object.freeze({trial,drills,chain,explain,list,best});
})();
if(typeof module !== 'undefined' && module.exports) module.exports=Moments;
