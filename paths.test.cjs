'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const G=require('./engine.js'),P=require('./paths.js');

// Block white in geometry fixtures. Where its reply matters, open a single
// announced point so the tests exercise the real turn ordering.
function position(clears=0,seed=2) {
  const s=G.adventure(seed);
  s.terrain.fill(null);
  s.bans.fill('white');
  s.bag.fill('normal');
  return {...s,spirit:null,turn:19,stage:clears>=3?1:0,clears,lines:clears};
}
const prompt=(...args)=>({...position(...args),reward:true});
const hit=(b,id)=>b.boons?.find(entry=>entry.id===id)?.value||0;
function move(s,i) {
  const copy=structuredClone(s);
  const preview=G.preview(s,i),result=G.play(s,i);
  assert.deepEqual(result.black,preview);
  assert.equal(result.state.score,s.score+preview.points);
  assert.deepEqual(s,copy);
  assert(P.valid(result.state));
  return result;
}
function whiteFive(s) {
  s.board.fill('white',42,46);
  s.threat=46;
  s.bans[46]=null;
}

test('an inscription protects one clear, then expires without erasing a permanent stone',()=>{
  for(const type of ['normal','temp','gold','anchor','lock']) {
    const start=prompt(2);
    start.board.fill('normal',0,4);
    start.board[2]=type;
    for(const i of [9,16,23]) start.board[i]='normal';
    const marked=G.upgrade(start,'inscribe',2);
    assert(!start.path && marked.path.mark.level===0);
    assert.equal(P.keeps(marked,2),true);
    const a=move(marked,4);
    assert.equal(hit(a.black,'inscribe'),60);
    assert.deepEqual([a.black.removed.length,a.black.returned],[4,2]);
    assert.equal(a.state.board[2],type==='temp'?'normal':type);
    assert(!P.keeps(a.state,2));
    const next=G.upgrade(a.state,G.offers(a.state)[0]);
    const b=move(next,30);
    assert.equal(hit(b.black,'inscribe'),180);
    assert.equal(b.state.path.mark.level,2);
    assert.equal(b.state.path.bonus,240);
    assert.equal(b.state.board[2],type==='anchor'?'anchor':null);
    if(type==='anchor') {
      const spent=G.upgrade(b.state,'gold');
      spent.board.fill('normal',3,6);
      assert.equal(hit(move(spent,6).black,'inscribe'),0);
    }
  }
});

test('a crossing pays the mark, challenge and legend once each and preserves the previous state',()=>{
  const s=position(7);
  s.board.fill('normal',0,4);
  for(const i of [11,18,25,32]) s.board[i]='normal';
  s.bag[0]='gold';
  s.path={mark:{i:11,level:0},risk:{id:'sun',left:1,status:'active'},legend:{id:'gold',hits:0}};
  const {black:b,state:t}=move(s,4);
  assert.equal(b.lines.length,2);
  assert.deepEqual(b.boons.map(e=>e.id),['inscribe','risk','legend']);
  assert.deepEqual([hit(b,'inscribe'),hit(b,'risk'),hit(b,'legend')],[60,P.risks[0].value,180]);
  assert.equal(b.points,400+t.path.bonus);
  assert.equal(t.path.hits,3);
  assert.equal(t.path.legend.hits,1);
  assert.equal(t.path.risk.status,'won');
  assert.equal(t.event.reclaimed,1);
});

test('the seed fixes offers without consuming the tie breaker or rerolling skills',()=>{
  const risks=new Set(), legends=new Set(), rounds=new Set();
  for(let seed=0;seed<100;seed++) {
    const s=prompt(3,seed);
    const snapshot=structuredClone(s),options=G.offers(s),reward=P.risk(s);
    risks.add(reward.id);
    assert.deepEqual(P.risk({...s,rng:s.rng+55}),reward);
    assert.deepEqual(G.offers(s),options);
    assert.deepEqual(s,snapshot);
    assert.equal(G.upgrade(s,options[0]).path,undefined);
    assert.equal(G.upgrade(s,options[0],'risk').rng,s.rng);
    for(const clears of [1,3,5,7,8,12,18]) {
      const t={...s,clears}, offer=P.legend(t);
      assert.deepEqual(P.legend({...t,rng:t.rng+1}),offer);
      const learned=G.upgrade(t,'legend');
      if(!offer) {assert.equal(learned,null);continue}
      legends.add(offer.id); rounds.add(clears);
      assert.deepEqual(learned.path.legend,{id:offer.id,hits:0});
      assert.equal(learned.rng,t.rng);
      assert.equal(P.legend({...learned,reward:true}),null);
      assert.equal(G.upgrade(t,'legend','fake'),null);
    }
  }
  assert.deepEqual(risks,new Set(P.risks.map(r=>r.id)));
  assert.deepEqual(legends,new Set(P.legends.map(r=>r.id)));
  assert.deepEqual(rounds,new Set([5,7,12]));
});

test('escrow uses a normal stone and remaps the spirit, even on the last normal stone',()=>{
  const s=prompt(3);
  const skill=G.offers(s)[0];
  for(const [bag,slot,expected] of [
    [['gold','normal','lock'],1,0],
    [['normal','normal','gold'],1,0],
    [['normal','normal','gold'],2,1],
    [['normal','normal','gold'],0,0]
  ]) {
    const before={...s,bag,spirit:{slot,form:'flame',spent:false,i:null}};
    const t=G.upgrade(before,skill,'risk');
    assert.equal(t.bag.length,bag.length-1);
    assert.equal(t.spirit.slot,expected);
    assert.equal(t.spirit.form,'flame');
    assert.equal(before.spirit.slot,slot);
    assert.deepEqual(t.skills,[skill]);
    assert.equal(t.path.risk.left,6);
  }
  for(const bag of [[],['normal'],['gold','lock']]) {
    assert.equal(P.risk({...s,bag}),null);
    assert.equal(G.upgrade({...s,bag},skill,'risk'),null);
  }
  assert.equal(G.upgrade(s,'unknown','risk'),null);
});

test('the sixth placement still pays, the seventh cannot rescue an expired challenge',()=>{
  const start=prompt(3);
  assert.equal(P.risk(start).id,'sun');
  let s=G.upgrade(start,'seal','risk');
  s.bag[5]='gold';
  const fused=G.fuse(s,'lock');
  assert.equal(fused.path.risk.left,6);
  for(const i of [0,1,2,3,32]) s=move(s,i).state;
  assert.equal(s.path.risk.left,1);
  const win=move(s,4);
  assert.equal(win.state.path.risk.status,'won');
  assert.equal(win.state.event.reclaimed,1);
  assert.equal(win.state.bag.length,s.bag.length+win.black.net+1);
  const expired=move({...s,bag:['normal',...s.bag]},31).state;
  assert.equal(expired.path.risk.status,'lost');
  assert.equal(expired.event.expired,true);
  const late=move(expired,4);
  assert(late.black.gold);
  assert.equal(hit(late.black,'risk'),0);
  assert.equal(late.state.event.reclaimed,undefined);
  const short=move({...s,bag:['normal'],path:{risk:{id:'sun',status:'active',left:4}}},16).state;
  assert.equal(short.over,'empty');
  assert.equal(short.path.risk.status,'lost');
  assert.equal(short.event.expired,true);
});

test('a winning escrow returns before revival and white can tax it without taking the last move',()=>{
  const s=position(3);
  s.board.fill('anchor',0,4);
  s.path={risk:{id:'sun',status:'active',left:2}};
  s.skills=['revive'];
  whiteFive(s);
  for(const bag of [['gold'],['gold','lock']]) {
    const {black,state:t,white}=move({...s,bag},4);
    assert.equal(black.returned,0);
    assert.equal(t.event.reclaimed,1);
    assert.equal(t.revived,false);
    assert.equal(white.lines.length,1);
    assert.equal(white.cost,bag.length-1);
    assert.deepEqual(t.bag,bag.length===1?['normal']:['lock']);
    assert.equal(t.over,null);
  }
});

test('challenge targets must belong to the scoring line and borrowing must really trigger',()=>{
  const s=position(3);
  s.board.fill('normal',15,19);
  const testHit=(id,fields={},i=19)=>hit(G.preview({...s,...fields,path:{risk:{id,status:'active',left:3}}},i),'risk');
  const [sun,find,fly]=P.risks;
  assert.equal(testHit('sun',{borrow:[19],lastBlack:10}),0);
  assert.equal(testHit('sun',{borrow:[19],lastBlack:18}),sun.value);
  assert.equal(testHit('find',{omen:{kind:'meteor',marks:[21],left:2}}),0);
  assert.equal(testHit('find',{omen:{kind:'meteor',marks:[18],left:2}}),find.value);
  for(const tile of ['spring','gold']) {
    s.terrain[18]=tile;
    assert.equal(testHit('find'),find.value);
  }
  assert.equal(testHit('fly'),0);
  assert.equal(testHit('fly',{},14),fly.value);
  for(const step of [6,8]) {
    const board=Array(49).fill(null);
    for(const k of [-2,-1,1,2]) board[24+k*step]='normal';
    assert.equal(testHit('fly',{board},24),fly.value);
  }
});

test('terrain requires an unclaimed site and pays only when black clears it',()=>{
  const s=prompt(4);
  s.upgrades=['gold'];
  s.bans.fill(null);
  s.bans[1]='white';s.bans[2]='black';
  s.terrain[3]='gold';s.terrain[4]='spring';
  s.board[5]='normal';s.board[6]='white';
  s.omen={kind:'meteor',marks:[7],left:6};
  s.threat=8;
  s.board.fill('normal',15,19);
  for(const kind of ['mine','well']) {
    for(const i of [1,2,3,4,5,6,7,8,-1,49,2.5,'19',undefined]) {
      assert(!P.can(s,kind,i));
      assert.equal(G.upgrade(s,kind,i),null);
    }
    const t=G.upgrade(s,kind,19);
    assert.equal(s.terrain[19],null);
    assert.equal(t.terrain[19],kind==='mine'?'gold':'spring');
    assert.equal(G.infusion(t,8),'gold');
    assert.equal(G.upgrade({...t,reward:true},kind,20),null);
    const waiting=move(t,30).state;
    assert(!waiting.path.site.spent);
    const {state,black}=move(waiting,19);
    assert(state.path.site.spent);
    assert.equal(state.terrain[19],null);
    assert.deepEqual([black.flat,black.returned],kind==='mine'?[100,3]:[0,4]);
  }
});

test('widening remaps both diagonal strides, the stone and terrain without inventing a new axis',()=>{
  for(const side of ['E','W','N','S']) for(const stride of [6,8]) {
    const s=prompt(4);
    s.path={mark:{i:10,level:1},site:{i:20,kind:'mine',spent:false},
      legend:{id:'axis',hits:0,at:s.turn,axes:[1,7,stride]}};
    s.board[10]='gold';s.terrain[20]='gold';
    for(const k of [-2,-1,1,2]) s.board[24+k*stride]='normal';
    const t=G.upgrade(s,'edge',side);
    const offset=side==='N'?7:side==='W'?1:0;
    const point=offset+3*t.w+3;
    assert.deepEqual(t.path.legend.axes,[1,t.w,t.w+stride-7]);
    assert.deepEqual(s.path.legend.axes,[1,7,stride]);
    assert.equal(t.board[t.path.mark.i],'gold');
    assert.equal(t.terrain[t.path.site.i],'gold');
    const b=G.preview(t,point);
    assert.equal(b.lines.length,1);
    assert.equal(hit(b,'legend'),0);
    t.path.legend.axes=[1,t.w,t.w+7-stride];
    assert.equal(hit(G.preview(t,point),'legend'),210);
  }
});

test('legend bonuses use the previous clear and pre-placement inventory, up to three payouts',()=>{
  const s=position(6);
  s.board.fill('normal',0,4);
  const legend=(id,props={},fields={})=>move({...s,...fields,path:{legend:{id,hits:0,...props}}},4);
  for(const [n,score] of [[9,0],[8,120],[4,120],[3,240],[1,240]])
    assert.equal(hit(legend('ebb',{}, {bag:Array(n).fill('normal')}).black,'legend'),score);
  assert.equal(hit(legend('axis').black,'legend'),0);
  for(const [gap,score] of [[6,210],[7,0]]) {
    const {black,state}=legend('axis',{at:s.turn+1-gap,axes:[7]});
    assert.equal(hit(black,'legend'),score);
    assert.deepEqual(state.path.legend.axes,[1]);
    assert.equal(state.path.legend.at,state.turn);
  }
  s.board.fill('gold',0,4);
  const third=legend('gold',{hits:2});
  assert.equal(hit(third.black,'legend'),540);
  assert.equal(third.state.path.legend.hits,3);
  assert.equal(hit(legend('gold',{hits:3}).black,'legend'),0);
});

test('invalid saves and non-adventure modes cannot opt into the new rewards',()=>{
  const s=prompt(2);
  s.board[1]='normal';s.board[2]='white';
  for(const i of [-1,2,3,49,1.5,'1']) assert.equal(G.upgrade(s,'inscribe',i),null);
  for(const patch of [{adventure:false},{rulesVersion:22},{demo:true},{intro:true},{reward:false},{over:'empty'}])
    assert.equal(G.upgrade({...s,...patch},'inscribe',1),null);
  for(const path of [{mark:{i:1,level:3}},{site:{i:70,kind:'mine'}},{risk:{id:'sun',status:'active',left:7}},
    {legend:{id:'axis',hits:4}},{legend:{id:'axis',hits:1,at:5,axes:['7']}},{bonus:Infinity}])
    assert.equal(P.valid({...s,path}),false);
});
