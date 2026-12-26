/* Local cosmetics only. The engine, online scores and replays never read these. */
const Wardrobe = (() => {
  'use strict';
  const C=typeof Campaign!=='undefined'?Campaign:require('./campaign.js');
  const sets = [
    {id:'bamboo', name:'青篁', title:'竹间客', goal:'首次得分', earned:()=>true},
    {id:'snow', name:'初雪', title:'踏雪人', goal:'同盘得分', earned:s=>!!s.daily},
    {id:'lacquer', name:'朱漆', title:'连珠手', goal:'达成 3 连击', earned:s=>s.bestStreak>=3},
    {id:'lapis', name:'青金', title:'破云者', goal:'单手1500分', earned:s=>s.peak>=1500},
    {id:'maple', name:'秋枫', title:'登峰客', goal:'连五10次', earned:s=>s.clears>=10},
    {id:'stars', name:'星河', title:'摘星人', goal:'单局7500分', earned:s=>s.score>=7500}
  ];
  const kinds={board:'棋盘',stones:'棋子',title:'称号'};
  const base={board:'原木',stones:'墨玉',title:'无称号'};
  const fresh=()=>({board:'',stones:'',title:''});
  const label=(kind,set)=>set ? (kind==='title'?set.title:set.name) : base[kind];
  const swatch=(board,stones)=>'<span class="kit-swatch" aria-hidden="true" data-inlay="'+board+'" data-jade="'+stones+'">'+
    '<i class="stone normal"></i><i class="stone white"></i></span>';
  // The two columns of the atlas share a camera, so any pair fits any board.
  const scene=(board,stones)=>'<span class="kit-scene" data-inlay="'+board+'" data-jade="'+stones+'" aria-hidden="true">'+
    swatch(board,stones)+'</span>';
  const lock='<svg aria-hidden="true" viewBox="0 0 16 16"><rect x="3" y="7" width="10" height="8" rx="1.5"/><path d="M5 7V4a3 3 0 0 1 6 0v3M8 10v2"/></svg>';

  function create(load,save) {
    const owned=new Set();
    let worn=fresh(), temporary=false;
    function sync() {
      try {
        const data=load('wardrobe',null);
        if(!Array.isArray(data?.owned)) return;
        // IDs and displayed names always come from the catalogue.
        for(const {id} of sets) if(data.owned.includes(id)) owned.add(id);
        if(!temporary) for(const key of Object.keys(kinds)) worn[key]=owned.has(data[key])?data[key]:'';
      } catch {temporary=true}
    }
    function store() {
      try {temporary=save('wardrobe',{owned:[...owned],...worn})===false}
      catch {temporary=true}
    }
    function record(s) {
      const positive=n=>Number.isSafeInteger(n) && n>0;
      if(s?.adventure!==true || s.demo || s.intro || s.drill || s.lockTrial ||
        !['empty','stuck'].includes(s.over) || !positive(s.score) || !positive(s.turn) ||
        !positive(s.clears) || s.clears>s.turn || (s.daily && s.daily!==true && !C.isDay(s.daily))) return [];
      const valid={...s,peak:positive(s.peak) && s.peak<=s.score?s.peak:0,
        bestStreak:positive(s.bestStreak) && s.bestStreak<=s.clears?s.bestStreak:0};
      sync();
      const found=sets.filter(set=>!owned.has(set.id) && set.earned(valid));
      if(!found.length) return [];
      for(const set of found) owned.add(set.id);
      store();
      return found.map(set=>set.name);
    }
    const selected=kind=>sets.find(set=>set.id===worn[kind]);
    const title=()=>selected('title')?.title || '';
    function apply() {
      if(typeof document==='undefined') return;
      const main=document.querySelector('main');
      if(!main) return;
      // The review and practice boards live in the dialog outside main.
      for(const surface of [main,document.getElementById('dialog')]) {
        if(!surface) continue;
        for(const [key,id] of [['inlay',worn.board],['jade',worn.stones]]) {
          if(id) surface.dataset[key]=id;
          else delete surface.dataset[key];
        }
      }
    }
    function panel() {
      sync();
      apply();
      let tab='board', trial=null;
      const actions={};
      function preview() {
        const pick=kind=>trial && kind===tab?trial:selected(kind);
        const board=pick('board'), stones=pick('stones');
        const captions={board:label('board',board)+'棋盘',stones:label('stones',stones)+'棋子',title:label('title',pick('title'))};
        const detail=Object.keys(kinds).filter(key=>key!==tab).map(key=>captions[key]).join(' · ');
        return scene(board?.id||'',stones?.id||'')+
          '<span class="kit-caption"><small class="kit-label">'+(trial?'仅预览':'使用中')+'</small>'+
          '<b>'+captions[tab]+'</b><small>'+detail+'</small></span>';
      }
      const note=()=>temporary?'存储不可用，改动仅本页有效。':owned.size===sets.length?'已集齐，可自由混搭，不影响得分。':
        '点锁预览，可自由混搭。\n山海行或每日同盘终局解锁，不影响得分。';
      function button(set) {
        const id=set?.id || '', name=label(tab,set);
        const locked=id && !owned.has(id), active=worn[tab]===id;
        const status=locked?set.goal:active?'使用中':'已收藏';
        return '<button data-act="wear'+id+'" aria-pressed="'+active+'"'+
          (locked?' class="kit-locked'+(trial===set?' kit-trial':'')+'" aria-label="'+name+'，未解锁，'+status+'，'+(trial===set?'结束预览':'点按预览')+'"':'')+'>'+
          (tab==='title'?'<span class="kit-stamp" aria-hidden="true">'+(set?name[0]:'一')+'</span>':
            scene(tab==='board'?id:worn.board,tab==='stones'?id:worn.stones))+
          '<span><strong>'+name+(locked?lock:'')+'</strong><small>'+status+'</small></span></button>';
      }
      const rows=()=>button(null)+'<button data-act="kitReset">全部恢复默认</button>'+sets.map(button).join('');
      function show() {
        if(typeof document==='undefined') return;
        const box=document.getElementById('wardrobe');
        if(!box) return;
        box.querySelector('.kit-preview').innerHTML=preview();
        box.querySelector('.kit-note').textContent=note();
        const grid=box.querySelector('.kit-grid');
        const focused=grid.contains(document.activeElement) && document.activeElement.dataset.act;
        grid.innerHTML=rows();
        if(focused) grid.querySelector('[data-act="'+focused+'"]')?.focus({preventScroll:true});
        for(const btn of box.querySelectorAll('.kit-tabs button')) btn.setAttribute('aria-pressed',btn.dataset.act==='kit'+tab);
      }
      function wear(id) {
        // Looking at a locked item never applies it, even for the current session.
        if(id && !owned.has(id)) {
          trial=trial?.id===id?null:sets.find(set=>set.id===id);
          show();
          return;
        }
        sync();
        trial=null;
        if(id===null) worn=fresh();
        else worn[tab]=id;
        store();
        apply();
        show();
      }
      actions.kitReset=()=>wear(null);
      actions.wear=()=>wear('');
      for(const {id} of sets) actions['wear'+id]=()=>wear(id);
      const tabs=Object.entries(kinds).map(([key,name])=>{
        actions['kit'+key]=()=>{tab=key;trial=null;show()};
        return '<button data-act="kit'+key+'" aria-pressed="'+(tab===key)+'">'+name+'</button>';
      }).join('');
      const html='<section id="wardrobe"><div class="kit-preview" role="status">'+preview()+'</div>'+
        '<div class="kit-tabs" role="group" aria-label="选择收藏类型">'+tabs+'</div>'+
        '<div class="kit-grid">'+rows()+'</div><p class="note"><strong>已收藏 '+owned.size+' / '+sets.length+' 套</strong>　'+
        '<span class="kit-note">'+note()+'</span></p></section>';
      return {html,actions};
    }
    sync();
    return Object.freeze({record,apply,panel,title});
  }
  return Object.freeze({create});
})();
if(typeof module!=='undefined' && module.exports) module.exports=Wardrobe;
