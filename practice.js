// A short, disposable branch inside the result dialog. Nothing is appended to
// the main history, even when a different move would award a skill or a record.
const Practice=(()=>{
  'use strict';
  const G=typeof Game!=='undefined' ? Game : require('./engine.js');
  const T=typeof Turns!=='undefined' ? Turns : require('./turns.js');
  const Y=typeof Payout!=='undefined' ? Payout : require('./payout.js');

  function start(lesson) {
    return {lesson,state:lesson.before,left:lesson.steps,done:false};
  }
  function fuse(run,type) {
    const state=!run.done && G.fuse(run.state,type);
    return state ? {...run,state} : null;
  }
  function play(run,i,slot=0) {
    const before=run.state, move=!run.done && G.play(before,i,slot);
    if(!move) return null;
    const {lesson}=run,{state,black}=move,left=run.left-1;
    const won=lesson.kind==='crossing' ? !state.over && state.stage>lesson.before.stage :
      lesson.kind==='save' ? !state.over : lesson.kind==='borrow' ?
      black.borrowFactor>1 && black.points>=lesson.points : black.points>0;
    const done=won || !left || !!state.over || state.reward;
    const reply=T.describe(T.record(move,before.w)).short;
    return {lesson,state,left,won,done,reply,before,black,slot};
  }

  // Keep pre-multiplier points and final bonuses on opposite sides of the
  // factors. Never infer a trigger from the skills owned or the suggested move.
  function breakdown(run) {
    const plan=run.won && Y.plan(run.black,run.before);
    if(!plan) return [];
    const {steps,base,bonus}=plan;
    const adds=steps.filter(s=>s.kind==='add');
    const factors=steps.filter(s=>s.kind==='multiply');
    const extras=steps.filter(s=>s.kind==='bonus');
    const plus=s=>s.label+' +'+s.value;
    if(!factors.length) {
      const gains=[...adds,...extras];
      if(!gains.length) return [];
      const line=steps.filter(s=>s.kind==='stone').at(-1).base;
      if(gains.length<=2) return ['连五 '+line,...gains.map(plus)];
      const main=gains.reduce((a,b)=>a.value>=b.value?a:b);
      return ['连五 '+line,plus(main),'其他 +'+(plan.total-line-main.value)];
    }
    const terms=adds.length===1 && !bonus ?
      ['连五 '+(base-adds[0].value),plus(adds[0])] : ['底分 '+base];
    for(const s of factors) terms.push(s.label+' ×'+s.value);
    if(bonus) terms.push(extras.length===1 ? plus(extras[0]) : '额外 +'+bonus);
    return terms;
  }

  // On a hit, keep the five in view on the original grid, before removal or
  // expansion. Between moves show the real board after white has replied.
  function board(run,ui) {
    const {stone,tileIcon,xy,unit,coord,names,liveSpirit,soulClass,soulName}=ui;
    const hit=run.black?.points ? run.black : null;
    const s=hit ? run.before : run.state;
    const size=unit(s),[x,y]=xy(0,s),soul=liveSpirit(s),at=i=>xy(i,s).join(' ');
    const axes=Array.from({length:s.w},(_,i)=>`<text x="${xy(i,s)[0]}" y="${y-size*.57}">${String.fromCharCode(65+i)}</text>`).join('')+
      Array.from({length:s.h},(_,i)=>`<text x="${x-size*.60}" y="${xy(i*s.w,s)[1]}">${i+1}</text>`).join('');
    const lines=(hit?.lines || []).map(line=>`<path d="M${at(line[0])} L${at(line.at(-1))}" pathLength="1"/>`).join('');
    const first=s.board.findIndex((_,i)=>G.legal(s,i));
    const cells=s.board.map((original,i)=>{
      const landing=hit?.i===i, type=landing ? hit.type : original;
      const [cx,cy]=xy(i,s),tile=s.terrain?.[i],ban=s.bans[i];
      const marked=landing ? soul?.slot===run.slot : soul?.i===i;
      const recent=i===s.lastWhite || i===s.lastBlack;
      const placeable=!run.done && G.legal(s,i);
      const label=[coord(i,s.w),type ? names[type] : ban==='black'?'禁黑':ban==='white'?'禁白':'空位'];
      let content='';
      if(type) {
        content=stone(type,(recent && ['normal','white'].includes(type)?'recent':'')+soulClass(marked?soul:null));
        if(marked) label.push(soulName(soul));
      } else {
        if(s.borrow.includes(i) && ban!=='black') {
          content+='<i class="vacated"></i>';
          label.push('白棋刚腾出的空位');
        }
        if(!hit && s.threat===i) {
          content+='<i class="forecast"></i>';
          label.push('白棋预告');
        } else if(ban) content+='<i class="ban '+ban+'"></i>';
        else if(G.blocked(s,i)) {
          content+='<i class="ward"></i>';
          label.push('封锁点');
        }
      }
      if(tile) {
        content+=tileIcon(tile);
        label.push(tile==='gold'?'金脉':'泉眼');
      }
      content+=PathUI.tag(s,i);
      if(s.omen?.marks.includes(i)) {
        content+='<i class="omen '+s.omen.kind+'">'+({meteor:'✦',twins:'◇',tide:'≈'})[s.omen.kind]+'</i>';
        label.push('异象印记');
      }
      return `<button class="intersection${type?' occupied':''}" data-cell="${i}" tabindex="${i===first && !run.done?0:-1}"
        ${placeable?'data-act="place'+i+'"':'aria-disabled="true"'} aria-label="${label.join('，')}"
        style="left:${cx}%;top:${cy}%;width:${size}%;height:${size}%">${content}</button>`;
    }).join('');
    return `<div class="review-board" role="group" aria-label="重练棋盘，${s.w} 列 ${s.h} 行">
      <div class="review-grid" style="inset:${y}% ${x}%;background-size:${100/(s.w-1)}% ${100/(s.h-1)}%"></div>
      ${cells}<svg aria-hidden="true" viewBox="0 0 100 100">${axes}${lines}</svg></div>`;
  }

  function open(lesson,ui) {
    if(!lesson) return;
    const {modal,back,stone,names,coord,liveSpirit,soulClass,soulName}=ui;
    let run=start(lesson), slot=0, crafting=false, reveal=false;
    const actions={
      back:leave,
      reset:()=>{run=start(lesson);slot=0;crafting=false;reveal=false;draw()},
      hint:()=>{reveal=!reveal;draw('hint')},
      craft:()=>{crafting=!crafting;draw()}
    };
    const types=['gold','lock','temp'];
    types.forEach((type,k)=>{
      actions['make'+k]=()=>{
        const next=fuse(run,type);
        if(!next) return;
        run=next;slot=0;crafting=false;draw();
      };
      actions['pick'+k]=()=>{
        slot=k;
        for(const button of host.querySelectorAll('[aria-pressed]'))
          button.setAttribute('aria-pressed',button.dataset.act==='pick'+slot);
      };
    });
    lesson.before.board.forEach((_,i)=>{
      actions['place'+i]=()=>{
        if(crafting) return;
        const next=play(run,i,slot);
        if(!next) return;
        run=next;slot=0;draw();
      };
    });
    modal('重练 · 第 '+(lesson.before.turn+1)+' 手','<section id="practice"></section>',actions,false);
    const host=document.getElementById('practice'), dlg=host.closest('dialog');
    dlg.addEventListener('cancel',leave);
    dlg.addEventListener('close',detach,{once:true});
    function detach() {
      dlg.removeEventListener('cancel',leave);
      dlg.removeEventListener('close',detach);
    }
    function leave(event) {
      event?.preventDefault();
      detach();
      back();
      dlg.querySelector('[data-act="rehearse"]')?.focus();
    }
    function hand() {
      const s=run.state,soul=liveSpirit(s);
      const picks=(crafting?types:s.bag.slice(0,3)).map((type,k)=>{
        const mark=!crafting && soul?.slot===k;
        const name=mark && type==='normal'?soulName(soul):names[type];
        return `<button class="pick" data-act="${crafting?'make':'pick'}${k}" ${crafting?'':'aria-pressed="'+(slot===k)+'"'}>
          ${stone(type,soulClass(mark?soul:null))}${name}</button>`;
      }).join('');
      const option=G.fuse(s,'lock') ? '<button class="secondary" data-act="craft">'+(crafting?'取消':'炼棋')+'</button>' : '';
      return '<div class="practice-hand" role="group" aria-label="'+(crafting?'炼成哪颗棋':'选择手中棋子')+'">'+picks+option+'</div>';
    }
    function draw(focus) {
      const {state,done,won,black:b}=run;
      const outcome=won ? (lesson.kind==='save'?'成功续局':lesson.kind==='crossing'?'成功过境':'挑战成功') : '未达成';
      const last=b?coord(b.i,run.before.w)+' · '+run.reply:'';
      const result=b?.points?'连五 +'+b.points.toLocaleString('en-US')+' 分':last;
      const label=done ? '<strong>'+outcome+'</strong>　'+result :
        crafting ? '消耗 2 颗普通棋，炼成 1 颗特殊棋。' :
        '余子 '+state.bag.length+' · 剩 '+run.left+' 手'+(last?'　'+last:'');
      const goal=reveal ? lesson.solution.replace(/^(悔棋后|第 \d+ 手若?)/,'') : lesson.goal;
      const gains=breakdown(run);
      const detail=gains.length ? '<span class="practice-gains">'+
        gains.map(text=>'<span>'+text+'</span>').join(' ')+'</span>' : '';
      host.innerHTML=`<p class="practice-goal">${goal}</p>
        ${board(run,ui)}
        <p role="status">${label}${detail}</p>
        ${done?'':hand()}
        <div class="dialog-actions">
          <button class="secondary" data-act="hint">${reveal?'收起解法':'看解法'}</button>
          <button class="${done&&!won?'primary':'secondary'}" data-act="reset">再试一次</button>
          <button class="${won?'primary':'secondary'}" data-act="back">返回结算</button>
        </div><small>练习不改变原局、存档和排行</small>`;
      host.querySelector('.review-board').inert=crafting || done;
      const key=focus || (done ? won?'back':'reset' : crafting?'make0':'pick0');
      host.querySelector('[data-act="'+key+'"]').focus({preventScroll:true});
    }
    host.onkeydown=e=>{
      if(run.done || crafting || e.altKey || e.ctrlKey || e.metaKey) return;
      if(/^[123]$/.test(e.key) && run.state.bag[+e.key-1]) {
        host.querySelector('[data-act="pick'+(+e.key-1)+'"]').click();
        host.querySelector('[data-cell][tabindex="0"]').focus();
        return;
      }
      const cell=e.target.closest('[data-cell]');
      if(!cell || !/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return;
      e.preventDefault();
      const i=+cell.dataset.cell,w=run.state.w;
      const dx=Number(e.key==='ArrowRight')-Number(e.key==='ArrowLeft');
      const dy=Number(e.key==='ArrowDown')-Number(e.key==='ArrowUp');
      if(i%w+dx<0 || i%w+dx>=w) return;
      const next=host.querySelector('[data-cell="'+(i+dx+w*dy)+'"]');
      if(next) {cell.tabIndex=-1;next.tabIndex=0;next.focus()}
    };
    draw();
  }
  return Object.freeze({start,fuse,play,breakdown,open});
})();
if(typeof module!=='undefined' && module.exports) module.exports=Practice;
