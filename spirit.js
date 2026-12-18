// One mark follows a real stone. Its location is independent of the stone's
// type, so moving the mark never draws a piece, changes a refund or spends RNG.
const Spirit = (() => {
  'use strict';
  function form(name,condition,bonus,enhanced,extra) {
    return Object.freeze({name,condition,bonus,enhanced,
      description:'下次参与连五 +'+bonus+' 分，'+extra+'则改为 +'+enhanced+' 分。仅一次。'});
  }
  const forms=Object.freeze({
    moon:form('月魂','借位连五',120,240,'再次借位'),
    flame:form('赤焰','连五含翻倍棋',100,210,'有翻倍棋'),
    thunder:form('惊雷','其他连五',80,200,'一手多线')
  });
  const enabled=s=>s.adventure && s.rulesVersion>=22 && !s.intro && (!s.demo || s.drill==='spirit');
  const active=s=>enabled(s) && s.spirit && !s.spirit.spent ? s.spirit : null;
  function start(s) {
    if (!enabled(s)) return null;
    // A special opening can have no ordinary stones in the visible hand.
    // Do not reorder a seeded opening to force an earlier appearance.
    const slot=s.bag.indexOf('normal');
    return slot<0 ? null : {slot,i:null,form:null,spent:false};
  }
  function same(s,a,b) {
    const mark=active(s)?.slot;
    return s.bag[a]===s.bag[b] && (mark===a)===(mark===b);
  }
  function preview(s,b,slot=0) {
    const mark=active(s), miss={spiritBonus:0,spiritHit:null};
    if (!mark || !b.lines?.length) return miss;
    const i=mark.slot===slot ? b.i : mark.i;
    if (i==null || !b.lines.some(line=>line.includes(i))) return miss;
    const awake=!mark.form;
    const id=mark.form || (b.borrow?'moon':b.gold?'flame':'thunder');
    if (!Object.hasOwn(forms,id)) return miss;
    const enhanced=id==='moon' ? b.borrow : id==='flame' ? b.gold : b.lines.length>1;
    return {spiritHit:{i,form:id,awake},
      spiritBonus:awake ? 0 : enhanced ? forms[id].enhanced : forms[id].bonus};
  }

  // All updates receive a fresh game snapshot. Never mutate the mark inherited
  // from the previous snapshot: undo and replay still need the original index.
  function shift(s,slot) {
    if (slot!==s.spirit.slot) s.spirit={...s.spirit,slot};
  }
  // After placement, forge, returns and stage supply, before white's tax.
  function play(s,b,slot=0) {
    const mark=active(s);
    if (!mark) return;
    if (b.spiritHit) {
      const {form,awake}=b.spiritHit;
      // The mark returns even if 留影 kept the original body on the board.
      // If only specials remain, bind to the first one without changing it.
      const next=awake && s.bag.length ? Math.max(0,s.bag.indexOf('normal')) : null;
      s.spirit={slot:next,i:null,form,spent:!awake};
    } else if (mark.slot===slot) {
      s.spirit={...mark,i:b.i,slot:null};
    } else if (mark.slot!=null) {
      let j=mark.slot-Number(slot<mark.slot);
      if (b.effects.includes('forge') && j>=3) j++;
      shift(s,j);
    }
  }
  // Called just before the splice. White can take the last ordinary stone
  // while specials remain. Its mark passes to the first surviving stone.
  function tax(s,index) {
    const mark=active(s);
    if (mark?.slot==null) return;
    const j=index<0 ? s.bag.length-1 : index;
    if (j===mark.slot) {
      const normal=s.bag.findIndex((type,k)=>k!==j && type==='normal');
      shift(s,normal<0 ? 0 : normal-Number(j<normal));
    } else if (j<mark.slot) shift(s,mark.slot-1);
  }
  function expand(s,remap) {
    const mark=active(s);
    if (mark?.i!=null) s.spirit={...mark,i:remap(mark.i)};
  }
  // Fusion removes a,b from the original hand, then prepends the result.
  function fuse(s,a,b) {
    const slot=active(s)?.slot;
    if (slot!=null) shift(s,slot===a || slot===b ? 0 : slot+1-Number(a<slot)-Number(b<slot));
  }
  // A prepared stone moves forward to index 3. In-place infusions need no remap.
  function prepare(s,index) {
    const slot=active(s)?.slot;
    if (slot!=null && slot>=3 && slot<=index) shift(s,slot===index ? 3 : slot+1);
  }
  return Object.freeze({forms,start,same,preview,play,tax,expand,fuse,prepare});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Spirit;
