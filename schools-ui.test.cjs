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

test('the first school draft names all affiliations without committing to a major',()=>{
  const s={...G.adventure(1),clears:1,reward:true,planSchool:'star'};
  const before=structuredClone(s);
  assert.deepEqual(G.offers(s).map(id=>UI.affiliation(s,id)),['青木 / 星罗','金乌','']);
  assert.equal(UI.affiliation({...s,daily:'2026-12-26'},'seal'),'镇岳');
  assert.equal(UI.affiliation(opening(),'patience'),'逐浪 / 镇岳');
  assert.equal(UI.affiliation(s,'constructor'),'');
  for(const change of [{adventure:false},{demo:true},{intro:true},{rulesVersion:22},
    {reward:false},{over:'empty'},{clears:3},{skills:['root']}]) {
    assert.equal(UI.affiliation({...s,...change},'echo'),'');
  }
  assert.deepEqual(s,before);
});

test('later drafts retain school names and preview the real formation or choice of major',()=>{
  const s={...G.adventure(1),clears:3,reward:true,skills:['heal']};
  assert.equal(UI.affiliation(s,'patience'),'逐浪 / 镇岳');
  assert.equal(UI.affiliation(s,'heal'),'');
  assert.equal(UI.affiliation({...s,clears:4},'seal'),'');
  assert.match(ui.hint(s,'root'),/青木成型 · 永恒或留场棋入线 \+90/);
  const active={...s,clears:7,skills:['heal','root','slant'],school:{id:'wood',hits:1,uses:1}};
  assert.match(ui.hint(active,'echo'),/青木大成 \/ 星罗成型/);
  assert.match(ui.hint(active,'edgewise'),/保留青木 \/ 星罗成型/);
  const spent={...active,school:{...active.school,hits:3}};
  assert.equal(ui.hint(spent,'edgewise'),'');
  assert.match(ui.hint(spent,'echo'),/青木大成/);
});

test('the study cue requires a selectable promotion, not an ordinary option or an existing major',()=>{
  const s={...G.adventure(3058923077),clears:3,reward:true,skills:['greed']};
  const before=structuredClone(s);
  assert.match(ui.offer(s,G.offers(s)),/定向研习 · 可成型/);
  assert.match(ui.offer(s,['forge']),/余 2 次/);
  assert.deepEqual(s,before);
  const formed={...s,clears:5,skills:['greed','forge'],school:{id:'gold',hits:3,uses:1}};
  assert.match(ui.offer(formed,[]),/可大成/);
  assert.match(ui.offer(formed,['storm']),/余 1 次/);
  assert.equal(ui.offer({...formed,school:{...formed.school,uses:2}},[]),'');
  const shared={...s,skills:['root','heal','slant'],clears:7};
  assert.match(ui.offer(shared,[]),/可大成/);
  assert.match(ui.offer(shared,['echo']),/可成型/);
});

test('the next pick follows the build without promising a draw or hiding supplies and infusions',()=>{
  const source=fs.readFileSync(require.resolve('./game.js'),'utf8');
  const handler=source.slice(source.indexOf('  function nextGoal()'),source.indexOf('  function displayBonus('));
  const goal=s=>vm.runInNewContext(handler+'\nnextGoal()',{
    s,Game:G,SchoolUI:UI,Recap:require('./recap.js'),Campaign:require('./campaign.js'),
    names:{gold:'翻倍棋'},own:()=>false
  });
  const s={...G.adventure(1),skills:['greed','revive'],clears:4,stage:1};
  assert.match(goal(s),/金乌再学一门可成型/);
  assert.match(goal({...s,skills:['echo','revive']}),/同派两门成型/);
  assert.match(goal({...s,skills:['echo','revive'],planSchool:'star'}),/星罗再学一门可成型/);
  const ready={...s,skills:['greed','forge'],planSchool:'star',school:{id:'gold',uses:2,hits:3}};
  assert.match(goal(ready),/金乌再学一门可大成/);
  assert.doesNotMatch(goal({...ready,skills:[...ready.skills,'storm'],stage:2,clears:6}),/可大成/);
  assert.match(goal({...s,stage:0,clears:2,skills:['greed']}),/补 3 颗.*选诀/);
  assert.match(goal({...s,stage:3,clears:11,upgrades:['gold','gold']}),/选诀.*转为翻倍棋/);
  assert.doesNotMatch(goal({...s,stage:3,clears:12}),/选诀/);
  assert.doesNotMatch(goal({...s,rulesVersion:22}),/成型|大成/);
});

function endless(hits) {
  return {...G.adventure(1),stage:5,turn:95,clears:21,lines:21,reward:true,event:{stage:4},
    skills:['heal','root','land','wind','patience','spring'],
    school:{id:'wood',hits,bonus:90*hits,uses:0,mode:'auto',risk:false,at:17}};
}

test('the endless trade distinguishes spent skills from giving up an unused revival',()=>{
  const s=endless(2);
  assert.equal(UI.swapNote(s,C.recastOptions(s).swap.out),'扩盘已结束');
  const used={...s,skills:['heal','root','echo','wind','patience','revive'],revived:true,triggers:{revive:1}};
  assert.equal(UI.swapNote(used,C.recastOptions(used).swap.out),'续命已用');
  assert.equal(UI.swapNote({...used,revived:false},'revive'),'将放弃续命');
  assert.equal(UI.swapNote(s,'spring'),'');
  assert.equal(UI.swapNote(s,undefined),'');
});

test('refresh previews the charges actually left after the trade without spending it',()=>{
  for(const [hits,label] of [[1,'剩 2 → 3 次'],[2,'剩 1 → 2 次'],[3,'可再用 1 次']]) {
    const s=endless(hits), before=structuredClone(s);
    assert.equal(UI.refreshNote(s),label);
    assert.deepEqual(s,before);
    const next=G.upgrade(s,'refresh');
    assert.equal(C.hitLimit(next)-next.school.hits,4-hits);
    assert.equal(UI.refreshNote(next),'');
  }
  for(const s of [opening(),endless(0),{...endless(2),rulesVersion:25},
    {...endless(2),school:undefined},{...endless(2),reward:false}]) {
    assert.equal(UI.refreshNote(s),'');
  }
});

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

test('mastery outlasts the last charge and the one-time gift is never promised twice',()=>{
  const s=Object.assign(G.adventure(7),{
    skills:['forge','storm'],school:{id:'gold',hits:3,uses:1,bonus:300}
  });
  assert.match(ui.hint(s,'greed'),/金乌大成 · 双金连五 ×3，首次补两金两普/);
  const mastered={...s,skills:s.skills.concat('greed'),goldGift:true};
  assert.match(UI.badge(mastered),/<small>大成<\/small>/);
  assert.match(ui.details(mastered),/大成生效 · 双金连五 ×3/);
  assert.doesNotMatch(ui.details(mastered),/首次补/);
  assert.match(ui.details({...mastered,rulesVersion:31}),/绝学 3\/3/);
  assert.match(ui.details(mastered),/绝学 3\/4/);
  const refreshed={...mastered,stage:5,clears:21,refreshed:true,recast:'refresh'};
  assert.match(ui.details(refreshed),/绝学 3\/5/);
  assert.doesNotMatch(ui.details(refreshed),/绝学已用尽/);
  assert.match(ui.details(refreshed),/每次 \+200 分/);
  assert.doesNotMatch(ui.details(refreshed),/定向研习还剩/);
  assert.equal(UI.mastery('constructor'),'');
});

test('the manual explains the five lasting powers only for the new adventure',()=>{
  const s=G.adventure(7);
  const html=ui.manual(s);
  assert.match(html,/至少两颗翻倍棋同手参与连五时改为 ×3/);
  assert.match(html,/进入无尽可补一次/);
  for(const d of C.list.slice(1)) assert(html.includes(UI.mastery(d.id)));
  for(const old of [{...s,rulesVersion:25},{...s,demo:true},{...s,intro:true}]) {
    assert.doesNotMatch(ui.manual(old),/主修大成后|补两颗翻倍棋|点亮传势/);
    assert.match(ui.manual(old),/绝学每局共触发三手/);
  }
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
      $:()=>({querySelector(selector){
        assert.equal(selector,'[data-ability="'+learned+'"]');
        return {classList:{add:cls=>assert.equal(cls,'born')}};
      }}),skillCue:({learned})=>events.push(learned)});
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
  const handler=source.slice(source.indexOf('  function paceText('),source.indexOf('  const giftNote='))+
    source.slice(source.indexOf('  function choicePosition('),source.indexOf('  function reward('))+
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
