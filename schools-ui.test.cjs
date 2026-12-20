'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const vm=require('node:vm'),fs=require('node:fs');
const G=require('./engine.js'), C=require('./schools.js'), UI=require('./schools-ui.js');
const M=require('./moments.js'), R=require('./replay.js'), Link=require('./highlight-link.js');
const pathUI=require('./paths-ui.js');
const ui=UI.create(id=>id);

function opening(n=6) {
  let s=G.adventure(1,'plain',23);
  for(const token of UI.example.split('.').at(-1).match(/../g)) {
    if(s.turn===n) return s;
    s=R.step(s,parseInt(token,36));
  }
}

test('plans guide the picker without spending a choice or changing the seeded replay',()=>{
  const s=opening(), choice={...s,planSchool:'star'};
  const offered=G.offers(choice);
  assert.deepEqual(UI.missing(choice,offered).map(d=>d.id),['star','wood','tide','guard']);
  assert.deepEqual(UI.missing({...s,planSchool:'gold'},offered).map(d=>d.next),['root','moon','seal','edgewise']);
  assert.equal(UI.title({...s,planSchool:'<script>'}),'');
  assert.equal(UI.title(choice),'意向 · 星罗');
  assert.match(ui.plan('star'),/study-star" aria-pressed="true"/);
  assert.match(ui.offer(choice,offered),/定向研习 · 余 2 次/);
  assert(!ui.plan('<script>').includes('<script>'));
  assert.deepEqual(G.offers(choice),G.offers(s));
  assert.equal(ui.offer({...s,rulesVersion:22}),'');
  assert.equal(ui.offer({...s,intro:true}),'');
  const learned=G.upgrade(choice,'forge');
  assert.equal(learned.school,undefined);
  assert.equal(UI.title(learned),'意向 · 星罗');
  assert.equal(ui.details(learned,true),'');
});

test('directed choices skip regular and shared skills and show remaining uses only when useful',()=>{
  const s=opening(15);
  const rest=UI.missing(s,G.offers(s));
  assert.equal(rest[0].id,'gold');
  assert.match(ui.directed(s,rest[0],id=>id),/金乌成型 · 绝学 \+100/);
  assert.match(ui.offer(s,G.offers(s)),/余 1 次/);
  const shared={...s,skills:['root','slant','edgewise']};
  assert.equal(UI.missing(shared,[]).filter(d=>d.next==='echo').length,1);
  assert(!UI.missing(shared,['echo']).some(d=>d.next==='echo'));
  const changed=G.upgrade(s,'school','wood');
  assert.equal(UI.title(changed),'青木 · 入门');
  assert.deepEqual(UI.missing(changed,[]),[]);
  assert.match(ui.details(changed),/定向已用完/);
  assert.match(ui.hint(changed,'heal'),/青木成型 · 绝学 \+90/);
  const formed=G.upgrade(s,'schoolRisk','gold');
  assert.match(ui.hint(formed,'greed'),/金乌大成 · 绝学 \+200/);
  assert.equal(ui.offer({...formed,reward:true,clears:5},[]),'');
  for(const d of C.list) assert(ui.manual().includes(d.condition));
});

// Run the actual dialog confirmation handler against the real engine. A
// directed action is not a skill id, even when it awards an offered skill.
test('directed confirmations save before rendering and cue the learned skill',()=>{
  const source=fs.readFileSync(require.resolve('./game.js'),'utf8');
  const handler=source.slice(source.indexOf('  function upgrade(kind,'),source.indexOf('  function reward()'));
  for(const [turn,kind,id,learned] of [[6,'school','gold','forge'],[15,'schoolRisk','gold','storm'],[15,'school','wood','root']]) {
    const s=opening(turn), states=[s], events=[];
    const check=id=>{assert.equal(id,learned);return id};
    vm.runInNewContext(handler+'\nupgrade(kind,id)',{s,kind,id,states,Game:G,Schools:C,PathUI:pathUI,SchoolUI:UI,
      close(){},mode:'',slot:0,lastNotice:null,skillName:check,describeSkill:check,pairing:()=>null,
      persist(){events.push('saved')},render(){events.push('rendered')},Sfx:{play(){}},
      $:()=>({lastElementChild:{classList:{add(){}}}}),skillCue:({learned})=>events.push(learned)});
    assert.deepEqual(events,['saved','rendered',learned]);
    assert.equal(states[0].school.id,id);
    assert.equal(states[0].bag.length,s.bag.length-Number(kind==='schoolRisk'));
    assert(C.valid(states[0]));
  }
});

test('gold trial preserves the original two placements and shows the 400 vs 900 tradeoff',()=>{
  const s=M.trial('school'), next=G.play(s,32,2).state;
  assert.equal(s.turn,M.drills.school.start);
  assert.equal(s.score,0);
  assert.equal(next.bag.length,8);
  assert.equal(next.board[9],null);
  const win=G.play(next,9,0), miss=G.play(next,9,2);
  assert.equal(miss.black.points,400);
  assert.equal(miss.black.schoolHit,undefined);
  assert.equal(win.black.points,900);
  assert.equal(win.state.reward,false);
  assert.equal(win.state.school.bonus,100);
  assert.equal(win.black.returned,4);
  assert.deepEqual(win.black,Link.decode(UI.example).move.black);
  assert.equal(C.enabled(win.state),false);
  assert.match(ui.details(win.state),/绝学 1\/3 · 共 \+100 分/);
});

test('extending the gold line at G6 enables a six-stone borrow without multiplying the absolute bonus',()=>{
  const s=M.trial('school'), next=G.play({...s,advanced:true},41,2).state;
  assert.equal(next.advanced,true);
  const win=G.play(next,9,0);
  assert.deepEqual(win.black.lines,[[1,9,17,25,33,41]]);
  assert.equal(win.black.borrowFactor,2);
  assert.equal(win.black.points,1700);
  assert.equal(win.state.school.bonus,100);
  assert.equal(win.black.returned,4);
  assert.deepEqual(win.black,Link.decode(UI.example.slice(0,-4)+'3h0r').move.black);
});

test('a real dual pick waits for a major and lets the player go back without spending a stake',()=>{
  const source=fs.readFileSync(require.resolve('./game.js'),'utf8');
  const handler=source.slice(source.indexOf('  function choicePosition('),source.indexOf('  function reward('))+
    source.slice(source.indexOf('  function learnSkill('),source.indexOf('  function schoolChoice('));
  const s=opening(15);
  s.skills=['root','slant'];
  delete s.school;
  const actions=[],calls=[];
  const context={s,Game:G,Schools:C,study:ui,skillName:id=>id,action:()=>'',row:()=>'',back:()=>calls.push('back'),
    modal(title,html,buttons){
      assert.equal(title,'选择主修');
      assert.ok(html.includes('余 '+s.bag.length+' 颗 · 再连五 '+(G.target(s)-s.clears)+' 次补 '+G.supply(s)+' 颗'));
      assert.match(html,/青木 · 成型/);
      assert.match(html,/星罗 · 成型/);
      assert.match(html,/同时押 1 颗/);
      actions.push(buttons);
    },upgrade:(...args)=>calls.push(args)};
  vm.runInNewContext(handler+"\nlearnSkill('echo',true,undefined,back)",context);
  assert.deepEqual(calls,[]);
  actions[0].back();
  assert.deepEqual(calls,['back']);
  actions[0]['major-star']();
  assert.deepEqual(calls[1],['echo','risk','star']);
  s.skills=['root'];
  vm.runInNewContext(handler+"\nlearnSkill('echo',false,'wood',back)",context);
  assert.equal(actions.length,1);
  assert.deepEqual(calls[2],['school','wood','wood']);
});

test('concise move summary retains the important factors and the full score remains available',()=>{
  const source=fs.readFileSync(require.resolve('./game.js'),'utf8');
  const handler=source.slice(source.indexOf('  function keyGains('),source.indexOf('  function breakdown('));
  const p=G.preview(G.play(M.trial('school'),41,2).state,9,0);
  assert.equal(p.points,1700);
  assert.equal(vm.runInNewContext(handler+'\nkeyGains(p)',{p,Payout:require('./payout.js')}),'翻倍棋 · 借位 ×2 · 金乌绝学');
  const {before,move}=Link.decode(UI.natural);
  assert.equal(before.school.uses,0);
  assert.equal(move.black.schoolHit.id,'wood');
  assert.equal(move.black.points,840);
});
