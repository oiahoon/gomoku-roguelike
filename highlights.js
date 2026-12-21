// The board owns the coordinates and the lifetime of the whole effect.
// Nothing here advances the game clock or the random generator.
const Highlights = (() => {
  'use strict';
  const format = n => Number(n).toLocaleString('en-US');
  function add(parent,tag,cls,text) {
    const el = document.createElement(tag);
    el.className = cls;
    if (text !== undefined) el.textContent = text;
    parent.append(el);
    return el;
  }

  // Draw each half of a line inward. An end move has only one ray.
  function gather(root,black,xy,x,y,tone) {
    let rays = '';
    for (const line of black.lines) {
      for (const i of [line[0],line.at(-1)]) {
        if (i===black.i) continue;
        const [u,v] = xy(i);
        const d = `M${u} ${v} L${x} ${y}`;
        rays += `<path pathLength="1" class="ink-stream" d="${d}"/>
          <path pathLength="1" class="ink-flash" d="${d}"/>`;
      }
    }
    const count = tone==='peak' ? 16 : 8;
    let flecks = '';
    for (let n=0;n<count;n++) {
      const reach = 9+(n*11)%14;
      flecks += `<g transform="rotate(${n*360/count+11})"><path class="ink-fleck"
        style="--reach:${reach}px" d="M0 -2 .45 0 0 1.2 -.45 0Z"/></g>`;
    }
    root.innerHTML = `<svg class="ink-rays" viewBox="0 0 100 100">
      ${rays}<g transform="translate(${x} ${y})">
        <circle class="ink-pulse" r="13"/>${flecks}
        <path class="ink-star" d="M0 -10Q.5 -.5 9 0Q.5 .5 0 10Q-.5 .5 -9 0Q-.5 -.5 0 -10Z"/>
      </g></svg>`;
  }

  function show({host,black,points,xy,quick=false,reduce=false}) {
    if (!host || !black?.lines?.length || !points?.total) return 0;
    const ms = reduce ? 500 : quick ? 620 : 1250;
    const [x,y] = xy(black.i);
    const root = document.createElement('div');
    root.className = 'ink-award'+(reduce?'':' animated')+(quick?' swift':'');
    root.dataset.tone = points.tone || 'clear';
    root.setAttribute('aria-hidden','true');
    root.style.setProperty('--beat',ms+'ms');
    if (!reduce) gather(root,black,xy,x,y,points.tone);

    // Keep the winning stone visible. The mountains are painted into the
    // margins, away from the digits, even on the smallest portrait layout.
    const band = add(root,'div','ink-band');
    band.style.top = y<50 ? '74%' : '26%';
    band.innerHTML = `<svg class="ink-range" viewBox="0 0 400 100" preserveAspectRatio="none">
      <path d="M0 51L19 33 26 41 46 19 60 42 67 38 104 87 147 101H0Z
        M295 101L332 64 337 65 355 44 363 49 379 28 400 49V101Z"/>
      <path d="M0 37L17 54 24 52 56 79 65 76 104 101H0Z
        M276 101L307 83 321 85 348 68 355 70 364 61 370 62 390 43 400 53V101Z"/>
      <path d="M0 82Q31 68 55 88T119 97 M318 98Q364 72 400 81"/>
      </svg>`;
    add(band,'strong','ink-name',points.title);
    const sum = add(band,'div','ink-sum');
    // Stepped reveal fits in the existing audio beat. Keep the combined
    // multiplier for short, motion-reduced and very busy receipts.
    const factors = [black.gold && (black.goldFactor||2), black.borrowFactor>1 && black.borrowFactor,
      black.effects?.includes('storm') && 2, black.effects?.includes('greed') && (black.greedFactor||2)].filter(Boolean);
    const split = !quick && !reduce && factors.length<=3 &&
      factors.reduce((n,f)=>n*f,1)===points.multiplier;
    const parts = split ? factors : points.multiplier>1 ? [points.multiplier] : [];
    add(sum,'span','ink-base',format(points.base));
    let step=0;
    const reveal = (cls,value) => {
      const term=add(sum,'span',cls,value);
      term.style.setProperty('--step',++step);
    };
    for(const f of parts) reveal('ink-mult','× '+format(f));
    if (points.bonus>0) reveal('ink-extra','+ '+format(points.bonus));
    add(sum,'span','ink-recovered','回收 '+black.returned+' 颗');
    add(band,'b','ink-value','+'+format(points.total));
    const caption=points.subtitle || (black.flat ? '连五 '+black.lines.length*100+' · 加成 +'+black.flat : '');
    if (caption) add(band,'div','ink-caption',caption);
    host.append(root);
    return ms;
  }
  return Object.freeze({show});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Highlights;
