// The entire postcard is drawn locally, including the landscape and the
// actual stones. No image requests or web fonts are needed for PNG export.
const InviteCard = (() => {
  'use strict';

  const serif = 'Georgia,"Songti SC","STSong","Noto Serif CJK SC",SimSun,serif';
  const sans = '"PingFang SC","Microsoft Yahei","Noto Sans CJK SC",sans-serif';
  const gold = '#f5d697', paper = '#fff2d5', pale = '#d2e6dc';
  const full = 2 * Math.PI;
  const value = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;

  // A returned personal best can belong to a previous, better run. Only
  // display the exact finish and board the player is sharing. A game may
  // stay open across the Beijing midnight boundary.
  function standing(s, result) {
    const mine=result?.mine, board=result?.board;
    if (!mine || typeof board!=='string' || s?.adventure!==true ||
        !['empty','stuck'].includes(s.over) || s.demo || s.intro || s.drill || s.lockTrial ||
        !value(s.score) || !value(s.turn) || mine.score!==s.score || mine.turn!==s.turn ||
        !value(result.count) || !value(mine.rank) || mine.rank>result.count ||
        !Number.isInteger(s.seed) || s.seed<0 || s.seed>0xffffffff) return null;
    const C=typeof Campaign!=='undefined' ? Campaign : require('./campaign.js');
    if (typeof s.starter!=='string' || !Object.hasOwn(C.starters,s.starter)) return null;
    const row=Array.isArray(result.leaders) && result.leaders.find(r=>r?.rank===mine.rank);
    for (const entry of [mine,row]) {
      if (entry && (entry.score!==s.score || entry.turn!==s.turn ||
          (entry.clears!==undefined && entry.clears!==s.clears) ||
          (entry.streak!==undefined && entry.streak!==s.bestStreak) ||
          (entry.seed!==undefined && entry.seed!==s.seed) ||
          (entry.starter!==undefined && entry.starter!==s.starter))) return null;
    }
    let label, date='';
    if (s.daily) {
      if (!C.isDay(board) || board!==s.daily || board>C.day() ||
          s.starter!=='plain' || C.daily(board).seed!==s.seed) return null;
      label='每日同盘';
      date=board;
    } else if (board==='journey') {
      label='历史总榜';
    } else {
      date=C.day();
      if (board!=='day:'+date) return null;
      label='今日榜';
    }
    const crown=label==='今日榜' && mine.rank===1;
    const place='第 '+mine.rank.toLocaleString('en-US')+' 名';
    const count='共 '+result.count.toLocaleString('en-US')+' 人上榜';
    return {label,date,crown,place,count};
  }

  function rankText(state,ranking) {
    const result=standing(state,ranking);
    if (!result) return '';
    const {label,date,crown,place,count}=result;
    return [date, label+' '+place, count, crown && '今日棋圣'].filter(Boolean).join(' · ');
  }

  // A moment uses the board before any clears or expansions. Old saves without
  // a usable snapshot keep the normal invitation, including the skill list.
  function usable(m) {
    if (!m || ![7,8,9].includes(m.w) || ![7,8,9].includes(m.h) ||
        !Array.isArray(m.board) || m.board.length!==m.w*m.h ||
        !value(m.turn) || !value(m.points) || !Number.isInteger(m.i) ||
        !Array.isArray(m.lines) || !m.lines.length || m.lines.length>4) return false;
    return m.lines.every(run=>Array.isArray(run) && run.length>=5 && run.length<=9 &&
      run.includes(m.i) && run.every(i=>Number.isInteger(i) && i>=0 && i<m.board.length &&
        m.board[i] && m.board[i]!=='white'));
  }

  function draw(options) {
    const {score, clears, turn, bestStreak, mode, stage, seed, site, skills, moment}=options;
    let {board,w,h}=options;
    const rank=standing(options,options.ranking);
    const shot = usable(moment) ? moment : null;
    if (shot) ({board,w,h} = shot);
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1440;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('设备暂不支持绘制战绩图。');
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.textBaseline = 'middle';

    // Use a private sequence so redrawing the same invitation gives the
    // same landscape and can never affect either player's next move.
    let state = (Number(seed) ^ 0x1ebc23bf) >>> 0;
    function rand() {
      state = (Math.imul(state,1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    }
    function stops(gradient, ...colors) {
      colors.forEach((c,i) => gradient.addColorStop(i/(colors.length-1), c));
      return gradient;
    }
    const wash = (top, bottom, ...colors) => stops(ctx.createLinearGradient(0,top,0,bottom),...colors);
    function disk(x,y,r,fill,stroke,width=1) {
      ctx.beginPath();
      ctx.arc(x,y,r,0,full);
      if (fill) { ctx.fillStyle=fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle=stroke; ctx.lineWidth=width; ctx.stroke(); }
    }
    function line(x,y,u,v,color,width=1) {
      ctx.beginPath();
      ctx.moveTo(x,y);
      ctx.lineTo(u,v);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
    function text(label,x,y,size,color=paper,align='center',max=860,font=serif,weight=500) {
      ctx.fillStyle = color;
      ctx.textAlign = align;
      ctx.font = weight+' '+size+'px '+font;
      ctx.fillText(String(label),x,y,max);
    }
    function ornament(x,y,length) {
      ctx.save();
      ctx.translate(x,y);
      if (length<0) ctx.scale(-1,1);
      ctx.fillStyle = gold;
      ctx.rotate(Math.PI/4);
      ctx.fillRect(-4,-4,8,8);
      ctx.rotate(-Math.PI/4);
      line(0,0,Math.abs(length),0,stops(ctx.createLinearGradient(0,0,Math.abs(length),0),gold,'#f5d69700'),2);
      ctx.restore();
    }

    // Fractal ridge lines are built from a handful of composing points.
    // Translucent washes between them keep the distant slopes in mist.
    function mountain(heights, top, bottom) {
      const points = [[0,heights[0]]];
      function segment(x,y,u,v,amplitude) {
        if (u-x < 3) { points.push([u,v]); return; }
        const middle = (x+u)/2, height = (y+v)/2 + (rand()-.5)*amplitude;
        segment(x,y,middle,height,amplitude*.58);
        segment(middle,height,u,v,amplitude*.58);
      }
      const span = 1080/(heights.length-1);
      for (let i=1; i<heights.length; i++)
        segment((i-1)*span,heights[i-1],i*span,heights[i],47);
      ctx.beginPath();
      for (const [x,y] of points) ctx.lineTo(x,y);
      const low = Math.min(...heights), high = Math.max(...heights);
      ctx.strokeStyle = '#ffdda347'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.lineTo(1080,1440); ctx.lineTo(0,1440);
      ctx.fillStyle = wash(low,high+125,top,bottom);
      ctx.fill();
      // Broken vertical brush marks follow the contour down each slope.
      for (const [x,y] of points) {
        const len = 30+rand()*190;
        line(x,y,x+(540-x)*len/2600,y+len,
          wash(y,y+len,rand()<.47?'#d3f6dc13':'#05262920','#06353000'),.5+rand()*4);
      }
    }
    function landscape() {
      ctx.fillStyle = wash(0,940,'#031a20','#0c3339','#548e87','#d7c48a');
      ctx.fillRect(0,0,1080,1440);
      const mx=928, my=321;
      disk(mx,my,358,stops(ctx.createRadialGradient(mx,my,74,mx,my,358),'#ffde8b52','#f5cd730f','#deaa5e00'));
      for (let n=0; n<150; n++) disk(rand()*1080,rand()*435,rand()*1.8,'#ffecc277');
      disk(mx,my,83,wash(my-83,my+83,'#ffe4a0','#f8c86c','#cb8743'));
      for (let i=0;i<36;i++) {
        const a=rand()*full, r=Math.sqrt(rand())*60;
        disk(mx+Math.cos(a)*r,my+Math.sin(a)*r,rand()*21+1,'#fff0b61d');
      }
      for (const [x,y,k] of [[874,322,1],[915,306,.65],[882,290,.47]]) {
        ctx.beginPath(); ctx.moveTo(x-k*21,y-k*9);
        ctx.quadraticCurveTo(x-k*10,y-k*12,x,y);
        ctx.quadraticCurveTo(x+k*6,y-k*16,x+k*22,y-k*13);
        ctx.quadraticCurveTo(x+k*8,y-k*8,x,y+k*5);
        ctx.fillStyle='#051e22'; ctx.fill();
      }
      mountain([351,308,405,413,500,545,480,520,485,431,463,378,328],'#39706e','#aac8ac');
      mountain([403,487,458,574,513,561,590,634,566,565,492,458,488],'#245358','#8fbbae');
      mountain([599,546,609,544,627,671,639,733,756,628,604,571,520],'#19474c','#73a59d');
      mountain([561,654,719,762,686,777,801,820,799,730,747,661,720],'#0a343b','#467d79');
      mountain([750,821,878,905,855,894,975,908,950,858,802,733,691],'#082d34','#3b6e6b');
      mountain([961,918,972,1045,1077,1084,1130,1098,1062,1022,969,925,842],'#06252b','#0b3739');
      ctx.fillStyle = wash(880,1440,'#041c2100','#052326e6','#03181f');
      ctx.fillRect(0,880,1080,560);
      for (let n=0;n<120;n++) {
        const x=rand()*1080, y=550+rand()*700;
        disk(x,y,rand()*2.6,'#fce29580');
      }
    }

    function stone(x,y,r,type) {
      const white = type === 'white';
      disk(x,y+r*.22,r*1.23,stops(ctx.createRadialGradient(x,y+r*.22,r*.6,x,y+r*.22,r*1.23),
        '#5f301baa','#482a1577','#6a3d1a00'));
      disk(x,y+r*.055,r,white?'#967a5c':'#051014');
      const g = ctx.createRadialGradient(x-r*.35,y-r*.47,0,x-r*.1,y-r*.1,r*1.13);
      disk(x,y,r,white ? stops(g,'#ffffff','#fffdf4','#f7f0dc','#d7cbb5','#fcf5dd') :
        stops(g,'#4d6068','#26323a','#121e24','#070e12','#20282e'));
      const color = {gold:'#ffdf87',anchor:'#e0c3ff',lock:'#90ecda',temp:'#c8c2ff'}[type];
      if (!color) return;
      disk(x,y,r*.8,null,color,1.6);
      if (type==='lock') {
        ctx.save(); ctx.translate(x,y); ctx.rotate(Math.PI/4);
        ctx.strokeRect(-r*.33,-r*.33,r*.66,r*.66);
        disk(0,0,r*.11,color);
        ctx.restore();
      } else {
        const glyph = {gold:'×2',anchor:'∞',temp:'1'}[type];
        text(glyph,x,y+r*.045,r*(type==='anchor'?1.26:.86),color,'center',r*1.28);
      }
    }

    function position() {
      const cols = [7,8,9].includes(w) ? w : 7;
      const rows = [7,8,9].includes(h) ? h : 7;
      const pitch = 624/Math.max(cols,rows);
      const width = cols*pitch+22, height = rows*pitch+22;
      const left = (1080-width)/2, top = 776-height/2;
      ctx.save();
      ctx.shadowColor='#011012bc'; ctx.shadowOffsetY=25; ctx.shadowBlur=35;
      ctx.fillStyle = '#052329';
      ctx.fillRect(left-12,top-12,width+24,height+24);
      ctx.restore();
      ctx.strokeStyle=gold; ctx.lineWidth=3;
      ctx.strokeRect(left-12,top-12,width+24,height+24);
      ctx.lineWidth=1.2;
      ctx.strokeRect(left-6,top-6,width+12,height+12);
      ctx.fillStyle = stops(ctx.createLinearGradient(left,top,left+width,top+height),
        '#d69858','#f9dba3','#efc384','#d39251');
      ctx.fillRect(left,top,width,height);
      for(let y=top+1;y<top+height-2;y+=.8+rand()*2.2) {
        ctx.beginPath(); ctx.moveTo(left,y);
        ctx.bezierCurveTo(left+width*.2,y+rand()*7,left+width*.7,y-rand()*7,left+width,y+rand()*1.5);
        ctx.strokeStyle=rand()<.5?'#a75d2422':'#fff8c52e';
        ctx.lineWidth=rand()*1.5;
        ctx.stroke();
      }
      const x = i => left+11+pitch*(i+.5), y = i => top+11+pitch*(i+.5);
      for(let i=0;i<cols;i++) line(x(i),y(0),x(i),y(rows-1),'#68401d',i===0||i===cols-1?2.1:1.45);
      for(let i=0;i<rows;i++) line(x(0),y(i),x(cols-1),y(i),'#68401d',i===0||i===rows-1?2.1:1.45);
      for(const c of [1,cols-2]) for(const r of [1,rows-2]) disk(x(c),y(r),pitch*.066,'#4d2913');
      if(cols%2 && rows%2) disk(540,776,pitch*.07,'#4d2913');
      const at = i => [x(i%cols),y(Math.floor(i/cols))];
      if (shot) {
        // Paint the connecting strokes underneath the stones so the glyphs
        // that made the move valuable are still readable on a small screen.
        for (const run of shot.lines) {
          const ends = [...at(run[0]),...at(run.at(-1))];
          line(...ends,'#ffe57790',pitch*.48);
          line(...ends,'#a3421d',pitch*.19);
          line(...ends,'#fff0a4',pitch*.075);
        }
      }
      for(let i=0;i<cols*rows;i++) {
        const type = board?.[i];
        if(type) stone(...at(i),pitch*.413,type);
      }
      if (shot) {
        for (const i of new Set(shot.lines.flat())) {
          disk(...at(i),pitch*.42,null,'#9e511d',pitch*.086);
          disk(...at(i),pitch*.42,null,'#ffed92',pitch*.05);
        }
        const [cx,cy] = at(shot.i);
        disk(cx,cy,pitch*.443,null,'#fff4c7',pitch*.126);
        disk(cx,cy,pitch*.443,null,'#cf3521',pitch*.083);
        if (board[shot.i]==='normal') disk(cx,cy,pitch*.093,'#df442b',paper,2);
        ctx.save();
        ctx.translate(cx,cy);
        for(let n=0;n<4;n++) {
          ctx.rotate(Math.PI/2);
          ctx.beginPath();
          for(const [a,b] of [[.26,.26],[.318,.43],[.48,.48],[.43,.318]])
            ctx.lineTo(pitch*a,pitch*b);
          ctx.closePath();
          ctx.strokeStyle=paper;ctx.lineWidth=3;ctx.stroke();
          ctx.fillStyle='#bf341b';ctx.fill();
        }
        ctx.restore();
      }
    }

    landscape();
    ctx.strokeStyle='#d8ba7990'; ctx.lineWidth=2;
    ctx.strokeRect(29,29,1022,1382);
    // Brand and seal.
    text('弈 境',76,100,61,gold,'left',150,serif,700);
    ctx.save(); ctx.translate(245,99); ctx.rotate(.08);
    ctx.fillStyle='#ac3c27'; ctx.fillRect(-18,-32,36,64);
    ctx.strokeStyle='#f0bb7e'; ctx.strokeRect(-15,-29,30,58);
    text('连',0,-13,22); text('五',0,13,22);
    ctx.restore();
    text('血 战 五 子 棋',294,102,32,paper,'left',286);
    text('种子  '+value(seed),1004,102,30,pale,'right',377,sans);

    text([mode, stage].filter(Boolean).join('  ·  '),540,186,38,gold,'center',505);
    const points = value(score).toLocaleString('en-US');
    ctx.font='bold 150px '+serif;
    const span = Math.min(ctx.measureText(points).width,475);
    text(points,509,294,150,paper,'center',475,serif,700);
    text('分',549+span/2,322,40,gold);
    const stats = [value(turn)+' 手','连五 '+value(clears)+' 次'];
    if (mode!=='自由对局') stats.push('最高 '+value(bestStreak)+' 连击');
    ctx.save();
    ctx.shadowColor='#021b1e'; ctx.shadowBlur=8;
    text(stats.join('   ·   '),540,397,35,paper,'center',600,sans);
    ctx.restore();
    position();

    if (shot) {
      const name = String.fromCharCode(65+shot.i%w)+(Math.floor(shot.i/w)+1);
      text('第 '+shot.turn+' 手  ·  '+name,375,1170,36,pale,'right',278,sans);
      text(shot.title || '最佳一手',540,1170,46,gold,'center',263,serif,700);
      text('+'+shot.points.toLocaleString('en-US')+' 分',705,1170,46,paper,'left',275,serif,700);
    } else {
      const arts = Array.isArray(skills) ? skills.slice(0,6).join('  ·  ') : '';
      text(arts || '黑棋先行，连五得分',540,1170,34,pale,'center',892,sans);
    }
    if (rank) {
      // Use the invitation's band so the board, score and best move retain
      // their scale. Never paint a nickname, token or other player details.
      const {label,date,crown,place,count}=rank;
      const title=(crown?'今日棋圣':label)+'  ·  '+place;
      const detail=[date!==stage && date,crown && label,count].filter(Boolean).join('   ·   ');
      const size=crown?55:50;
      ctx.font='700 '+size+'px '+serif;
      const gap=Math.min(ctx.measureText(title).width,700)/2+28;
      ornament(540-gap,1249,gap-448);
      ornament(540+gap,1249,448-gap);
      text(title,540,1249,size,gold,'center',700,serif,700);
      text(detail,540,1313,32,pale,'center',880,sans);
    } else {
      ornament(254,1267,-143);
      ornament(826,1267,143);
      text('同一盘棋，你能得几分？',540,1267,49,gold,'center',548,serif,700);
    }
    text(site,540,rank?1366:1351,34,paper,'center',895,sans);
    return canvas;
  }

  function blob(canvas) {
    return new Promise((resolve,reject) => {
      canvas.toBlob(file => file ? resolve(file) : reject(Error('无法生成战绩图片。')), 'image/png');
    });
  }
  return Object.freeze({draw,blob,rankText});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = InviteCard;
