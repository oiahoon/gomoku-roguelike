'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const G=require('./engine.js');
const R=require('./replay.js');
const Link=require('./highlight-link.js');
const F=require('./festival.js');
const {choose}=require('./scripts/balance.cjs');
const token=n=>n.toString(36).padStart(2,'0');
const copy=x=>JSON.parse(JSON.stringify(x));

// Reproduce the UI's compact undo branch. A reward replaces the checkpoint
// for the move that earned it, and is never an additional turn.
function run(seed,terrain,skill,daily) {
  let s=G.adventure(seed);
  if (daily) s=F.open(s,daily);
  const history=[s], actions=[];
  while (!s.over) {
    assert(s.turn<R.maxTurns);
    const {i,slot}=choose(G,s);
    const {state,black}=G.play(s,i,slot);
    if (black.points) state.receipt={i};
    else delete state.receipt;
    s=state;
    if (s.reward) {
      const options=G.offers(s);
      let next;
      if (s.clears===2 || s.clears===4) {
        const kind=s.clears===2 ? 'inscribe' : terrain;
        for(let j=0;j<s.board.length && !next;j++) next=G.upgrade(s,kind,j);
      } else if (s.clears===3) next=G.upgrade(s,options[skill],'risk');
      else next=G.upgrade(s,'legend');
      if (next) actions.push({before:s,after:next,kind:next.path.last.kind});
      s=next || G.upgrade(s,options[0] || 'gold') || G.upgrade(s,'edge','E');
      assert(s && !s.reward);
    }
    history.push(s);
  }
  return {history,actions,entry:{seed,starter:'plain',score:s.score,board:daily||'journey',moves:R.encode(history)}};
}

test('new rewards survive JSON saves, expansion, server replay and high scores',()=>{
  const server=vm.runInNewContext(require('./scripts/edge.cjs')()+'\nReplay',{Deno:{env:{get:()=>''},serve(){}}});
  const kinds=new Set();
  const slots=new Set();
  for(const [seed,terrain,skill,daily] of [
    [4,'mine',0],[25,'mine',0],[28,'mine',0],[3,'well',1],[5,'mine',2],[20261224,'well',0,'2026-12-24']
  ]) {
    const {history,actions,entry}=run(seed,terrain,skill,daily);
    const end=history.at(-1);
    assert.equal(R.encode(copy(history)),entry.moves);
    const {receipt,...expected}=end;
    assert.deepEqual(copy(R.verify(entry)),copy(expected));
    assert.deepEqual(copy(server.verify(entry)),copy(expected));
    assert.throws(()=>server.verify({...entry,score:end.score+1}),/Score mismatch/);
    assert.deepEqual(copy(server.verify({...entry,path:{legend:'fake'},boons:[{value:9999}]})),copy(expected));
    for (const {before,after,kind} of actions) {
      kinds.add(kind);
      const moves=R.encode(history.slice(0,after.turn+1));
      const code=parseInt(moves.slice(-2),36);
      assert(R.isReward(code));
      assert.deepEqual(R.step(before,code),after);
      if(kind==='risk') {
        // A v1.27 oath still learns just the skill, even when an identical
        // choice would now activate a school in addition to the oath.
        const old=G.upgrade(before,G.offers(before)[skill],'risk',false);
        assert.deepEqual(R.step(before,579+skill),old);
        assert.equal(R.encode([...history.slice(0,after.turn),old]),moves.slice(0,-2)+token(579+skill));
        const major=['gold','wood','tide','guard','star'].indexOf(after.school?.id);
        assert.equal(code,major<0 ? 579+skill : 660+skill*5+major);
        slots.add(skill);
      }
      if(kind==='legend') assert.equal(code,582);
      if(kind==='mine'||kind==='well'||kind==='inscribe')
        assert.equal(code,({inscribe:336,mine:417,well:498})[kind]+after.path.last.target);
      const link=Link.encode(history,after.turn);
      assert.equal(link.split('.').at(-1),moves.slice(0,-2));
      assert.equal(Link.decode(link).move.state.score,before.score);
      assert.equal(Link.decode(link+token(code)),null);
      // The following scoring move must include the earlier reward.
      const hit=history.find(h=>h.turn>after.turn && h.score>after.score);
      if(hit) {
        const scene=Link.decode(Link.encode(history,hit.turn));
        assert.deepEqual(scene.before.path,history[hit.turn-1].path);
        assert.equal(scene.move.state.score,hit.score);
      }
    }
  }
  assert.deepEqual([...kinds].sort(),['inscribe','legend','mine','risk','well']);
  assert.equal(slots.size,3);
});

test('forged sites, rewards on the wrong turn, unknown verbs and altered paths are refused',()=>{
  const {history,actions,entry}=run(1,'mine',0);
  const mark=actions.find(a=>a.kind==='inscribe');
  assert(mark);
  const {before}=mark;
  const prefix=R.encode(history.slice(0,before.turn+1)).slice(0,-2);
  const white=before.board.indexOf('white');
  assert(white>=0);
  for(const code of [336+white,416,417,498,579,582,583,1295]) {
    assert.equal(R.step(before,code),null);
    const moves=prefix+token(code)+entry.moves.slice(prefix.length+2);
    assert.throws(()=>R.verify({...entry,moves}),/Illegal action/);
  }
  for(const code of [336,417,498,579,580,581,582]) assert.equal(R.step(history[0],code),null);
  for(const {after} of actions) {
    const modified=copy(history);
    modified[after.turn].path.last.target='constructor';
    assert.throws(()=>R.encode(modified),/Incompatible history/);
    assert.equal(Link.encode(modified,after.turn),null);
  }
  const forged=copy(history);
  forged.at(-1).path.fake=true;
  assert.throws(()=>R.encode(forged),/Incompatible history/);
});

test('legacy highlight tokens retain their original opening and action mapping',()=>{
  const scene=Link.decode('n.0.1.241j211y2829');
  assert(scene);
  assert.equal(scene.move.state.turn,6);
  assert.equal(scene.move.black.i,27);
  assert.equal(scene.move.state.path,undefined);
  assert.equal(R.isReward(245),false);
  assert.equal(R.isReward(246),true);
  assert.equal(R.isReward(335),true);
  assert.equal(R.isReward(583),false);
});
