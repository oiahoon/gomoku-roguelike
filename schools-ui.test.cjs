'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const vm=require('node:vm'),fs=require('node:fs');
const G=require('./engine.js'), C=require('./schools.js'), UI=require('./schools-ui.js');
const M=require('./moments.js'), R=require('./replay.js'), Link=require('./highlight-link.js');
const pathUI=require('./paths-ui.js');
const ui=UI.create(id=>id);

function opening(n=6) {
  let s=G.adventure(1);
  for(const token of UI.example.split('.').at(-1).match(/../g)) {
    if(s.turn===n) return s;
    s=R.step(s,parseInt(token,36));
  }
}

test('plans guide the picker without spending a choice or changing the seeded replay',()=>{
  const s=opening(), choice={...s,planSchool:'star'};
  assert.equal(UI.suggest(choice),'star');
  assert.equal(UI.suggest({...s,starter:'anchor'}),'wood');
  assert.equal(UI.suggest({...s,starter:'lock',skills:['moon']}),'tide');
  assert.equal(UI.suggest({...s,planSchool:'<script>'}),'gold');
  assert.equal(UI.title(choice),'意向 · 星罗');
  assert.match(ui.plan('star'),/已选星罗/);
  assert.match(ui.offer(choice),/星罗 · edgewise/);
  assert(!ui.plan('<script>').includes('<script>'));
  assert.deepEqual(G.offers(choice),G.offers(s));
  assert.equal(ui.offer({...s,rulesVersion:22}),'');
  assert.equal(ui.offer({...s,intro:true}),'');
  const learned=G.upgrade(choice,'forge');
  assert.equal(learned.school,undefined);
  assert.equal(UI.title(learned),'意向 · 星罗');
  assert.equal(ui.details(learned,true),'');
});

test('two distinct decisions are visible before committing an oath, switch or natural mastery',()=>{
  const s=opening(15);
  assert.equal(UI.suggest(s),'gold');
  assert.match(ui.panel(s,'gold',id=>id,true),/同时押 1 颗/);
  assert.match(ui.panel(s,'wood',id=>id,false),/保留棋诀，金乌不再生效/);
  const changed=G.upgrade(s,'school','wood');
  assert.equal(UI.title(changed),'青木 · 入门');
  assert.equal(UI.suggest(changed),undefined);
  assert.match(ui.details(changed),/定向已用完/);
  assert.match(ui.hint(changed,'heal'),/青木成型 · 绝学 \+90/);
  const formed=G.upgrade(s,'schoolRisk','gold');
  assert.match(ui.hint(formed,'greed'),/金乌大成 · 绝学 \+200/);
  assert.match(ui.offer({...formed,reward:true,clears:5}),/定向已用完/);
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
