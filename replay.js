/* Both the client and the leaderboard run the same rules. Two base-36
   digits encode one input. White, the bag, rewards and score are derived. */
const Replay = (() => {
  'use strict';
  const G = typeof Game !== 'undefined' ? Game : require('./engine.js');
  const F = typeof Festival !== 'undefined' ? Festival : require('./festival.js');
  const starters = ['plain','gold','lock','anchor'];
  const fusions = ['gold','lock','temp'], edges = ['N','E','S','W'];
  const FUSE = 243, SKILL = 246, GOLD = 249, EDGE = 250, TEMP = 254;
  const TEMP_DRAW = TEMP + 81; // Beyond the largest legal board index.
  // Preserve all existing tokens. Each new reward still takes a single
  // token, including the choice to risk a particular offered skill.
  const sites = ['inscribe','mine','well'], SITE = TEMP_DRAW + 1;
  const RISK = SITE + sites.length * 81, LEGEND = RISK + 3;
  // The replay order is fixed even if the school menu is rearranged.
  const schools = ['gold','wood','tide','guard','star'], SCHOOL = 600, SCHOOL_RISK = 605;
  const isSchool = code => code>=SCHOOL && code<SCHOOL_RISK+schools.length;
  // v1.28 still uses one token per pick. Each row identifies a regular
  // offer (0–2) or a study target (3–7); columns identify the active school.
  // The second block also accepts the oath. No score or level is encoded.
  const FORM = 620, PICKS = 3, WIDTH = schools.length, BLOCK = (PICKS+WIDTH)*WIDTH;
  const isFormation = code => code>=FORM && code<FORM+2*BLOCK;
  // Record only the decision. The rules derive the eligible skill swap
  // and whether another school hit is available on this particular run.
  const RECAST = 720, recasts = ['keep','refresh','swap'];
  const isRecast = code => code>=RECAST && code<RECAST+recasts.length;
  const isReward = code => Number.isInteger(code) &&
    ((code>=SKILL && code<=LEGEND) || isSchool(code) || isFormation(code) || isRecast(code));
  const maxTurns = 320, maxActions = 400;
  const token = n => n.toString(36).padStart(2,'0');
  function initial({seed, starter},daily,version) {
    if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff || !starters.includes(starter))
      throw Error('Invalid opening');
    const s=G.adventure(seed,starter,version);
    return daily===undefined ? s : F.open(s,daily);
  }
  function formation(s,code) {
    const n=code-FORM, risk=n>=BLOCK, major=schools[n%WIDTH];
    const row=Math.floor(n%BLOCK/WIDTH), study=row>=PICKS;
    const skill=study ? schools[row-PICKS] : G.offers(s)[row];
    if (!skill || (risk && s.clears!==3)) return null;
    const next=study ? G.upgrade(s,risk?'schoolRisk':'school',skill,major)
      : G.upgrade(s,skill,risk?'risk':undefined,major);
    // A regular pick with no new formation must keep its old action.
    return next?.school?.at===s.turn && next.school.id===major &&
      next.school.mode===(study?'study':'auto') ? next : null;
  }
  function ordinary(s,skill,target) {
    if (!skill) return null;
    // Before the first v1.28 action the move may belong to an older save.
    // After that point a new formation must use the corresponding token.
    if (s.rulesVersion<26 && !s.school?.mode) return G.upgrade(s,skill,target,false);
    const next=G.upgrade(s,skill,target);
    return next?.school?.at===s.turn ? null : next;
  }
  // A held Greed is encoded only on the eligible scoring placement.
  const HOLD=900;
  function placement(s,code) {
    const hold=code>=HOLD;
    const n=hold?code-HOLD:code, slot=n%3;
    if (n<0 || n>=FUSE || s.turn>=maxTurns || (slot && G.same(s,slot,slot-1))) return null;
    const move=G.play(hold?{...s,holdGreed:true}:s,Math.floor(n/3),slot);
    return hold && move?.black.greedFactor!==1 ? null : move;
  }
  function step(s, code) {
    if (s.over || !Number.isInteger(code) || code < 0) return null;
    if (code < FUSE || code>=HOLD) return placement(s,code)?.state ?? null;
    if (code < SKILL) return G.fuse(s, fusions[code - FUSE]);
    if (!s.reward) return null;
    if (s.rulesVersion>=26 && s.clears===21)
      return isRecast(code) ? G.upgrade(s,recasts[code-RECAST]) : null;
    if (code < GOLD) return ordinary(s,G.offers(s)[code-SKILL]);
    if (code === GOLD) return G.upgrade(s, 'gold');
    if (code < TEMP) return G.upgrade(s, 'edge', edges[code - EDGE]);
    if (code < TEMP_DRAW) return G.upgrade(s, 'temp', code - TEMP);
    if (code === TEMP_DRAW) return G.upgrade(s, 'temp');
    if (code < RISK) {
      const n = code - SITE;
      return G.upgrade(s, sites[Math.floor(n / 81)], n % 81);
    }
    if (code < LEGEND) {
      const skill = s.clears===3 && G.offers(s)[code - RISK];
      return ordinary(s,skill,'risk');
    }
    if (code===LEGEND) return G.upgrade(s, 'legend');
    if (s.rulesVersion<26 && isSchool(code) && !s.school?.mode) return code<SCHOOL_RISK
      ? G.upgrade(s, 'school', schools[code-SCHOOL],false)
      : G.upgrade(s, 'schoolRisk', schools[code-SCHOOL_RISK],false);
    if (isFormation(code)) return formation(s,code);
    return null;
  }
  // Only local playback can request an older deal or opponent. A payload must
  // never select the rules under which its score is checked.
  function verify(input,version=G.rulesVersion) {
    const moves = input?.moves;
    if (input?.rulesVersion!==undefined && input.rulesVersion!==version) throw Error('Incompatible rules');
    if (typeof moves !== 'string' || !moves.length || moves.length > maxActions*2 ||
        moves.length % 2 || /[^a-z0-9]/.test(moves)) throw Error('Invalid replay');
    // On the server only the validated board determines the rules. Ignore
    // any daily or festival fields supplied alongside a journey submission.
    let s = initial(input,input.board==='journey' ? undefined : input.board,version);
    for (let j = 0; j < moves.length; j += 2) {
      s = step(s, parseInt(moves.slice(j,j+2),36));
      if (!s) throw Error('Illegal action');
    }
    if (!s.over || s.score <= 0) throw Error('Expected a completed scoring run');
    if (input.score !== undefined && input.score !== s.score) throw Error('Score mismatch');
    return s;
  }

  // A saved history contains the final undo branch. Fusion gets a separate
  // entry, while an upgrade replaces the just-played entry in the UI.
  const fields = ['seed','starter','rulesVersion','aiVersion','turn','score','clears','lines','w','h','level',
    'stage','over','reward','rng','threat','lastBlack','lastWhite','fusions','fused'];
  const arrays = ['board','bag','skills','upgrades','terrain','bans','borrow'];
  // Two ordinary stones can differ by spirit identity. Validate the
  // complete state so choosing the wrong slot cannot silently change a replay.
  const layers = ['trace','echoes','spirit','omen','greedStage','heldAt','relayLeft','relays',
    'goldGift','secondTrace','spentWood','pendingLock','wave','strongRelay','tideReady','tidePaid','recast','refreshed','lineRun'];
  function matches(s, saved) {
    return s && saved?.adventure && JSON.stringify(s.path)===JSON.stringify(saved.path) &&
      (s.ordinaryHands??0)===(saved.ordinaryHands??0) &&
      JSON.stringify(s.school)===JSON.stringify(saved.school) &&
      (!(saved.rulesVersion>=20) || layers.every(k=>JSON.stringify(s[k])===JSON.stringify(saved[k]))) && fields.every(k => s[k] === saved[k]) &&
      arrays.every(k => s[k].length === saved[k]?.length && s[k].every((v,i) => v === saved[k][i]));
  }
  function rewardCode(s, saved) {
    // A swap can itself form a school. Encode just the swap in that case.
    if (s.rulesVersion>=26 && s.clears===21) {
      const index=recasts.indexOf(saved.recast);
      return index<0 ? -1 : RECAST+index;
    }
    // Directed study can produce an offered skill and a risk path entry
    // simultaneously. Both still represent one choice on this turn.
    if (saved.school?.at===s.turn) {
      const {id,mode,studyId,risk}=saved.school;
      const index=schools.indexOf(id);
      if (index<0) return -1;
      if (mode===undefined) return (risk ? SCHOOL_RISK : SCHOOL)+index;
      const study=mode==='study';
      const pick=study ? schools.indexOf(studyId) : G.offers(s).indexOf(saved.skills.at(-1));
      if (pick<0 || (!study && mode!=='auto')) return -1;
      return FORM+(risk?BLOCK:0)+((study?PICKS:0)+pick)*WIDTH+index;
    }
    // A previous path choice persists through later ordinary rewards.
    // Its turn identifies which placement actually made the choice.
    const last=saved.path?.last;
    if (last?.turn===s.turn) {
      if (last.kind==='legend') return LEGEND;
      if (last.kind==='risk') {
        const index=G.offers(s).indexOf(last.target);
        return index<0 ? -1 : RISK+index;
      }
      const site=sites.indexOf(last.kind), i=last.target;
      return site>=0 && Number.isInteger(i) && i>=0 && i<s.board.length ? SITE+81*site+i : -1;
    }
    const index = G.offers(s).indexOf(saved.skills.at(-1));
    if (index >= 0) return SKILL + index;
    const kind = saved.upgrades.at(-1);
    if (kind === 'gold') return GOLD;
    if (kind === 'edge' && edges.includes(saved.event?.edge)) return EDGE + edges.indexOf(saved.event.edge);
    if (kind === 'temp') {
      const i = saved.board.findIndex((v,j) => v === 'temp' && s.board[j] === 'normal');
      if (i >= 0) return TEMP + i;
      if (!s.board.includes('normal')) return TEMP_DRAW;
    }
    return -1;
  }
  function transition(s, saved) {
    if (saved.turn === s.turn) {
      const index = fusions.indexOf(saved.bag[0]);
      if (index >= 0) {
        const next = step(s,FUSE+index);
        if (matches(next,saved)) return {next,text:token(FUSE+index)};
      }
      return null;
    }
    if (saved.turn !== s.turn+1) return null;
    // A clear may remove the played stone, then shift the grid. Its receipt
    // uses the original coordinate. Older snapshots may lack this receipt.
    const point = saved.score === s.score ? saved.lastBlack : saved.receipt?.i;
    const points = Number.isInteger(point) ? [point] : s.board.keys();
    for (const i of points) for (let slot = 0; slot < 3; slot++) {
      const code = i*3 + slot + (saved.heldAt===saved.turn ? HOLD : 0);
      if (i<0 || i>=81 || G.preview(saved.heldAt===saved.turn ? {...s,holdGreed:true} : s,i,slot)?.points!==saved.score-s.score) continue;
      const move=placement(s,code);
      if (!move || move.black.points!==saved.score-s.score) continue;
      let next=move.state;
      let text = token(code);
      if (next?.reward && !saved.reward) {
        const action = rewardCode(next,saved);
        next = step(next,action);
        text += token(action);
      }
      if (matches(next,saved)) return {next,text};
    }
    return null;
  }
  function encode(states,version=G.rulesVersion) {
    if (!Array.isArray(states) || states.length < 2 || states.length > maxActions+1)
      throw Error('Invalid history');
    let current = initial(states[0],states[0].daily,version);
    if (!matches(current,states[0])) throw Error('Invalid opening');
    let moves = '';
    for (let j=1; j<states.length; j++) {
      const action = transition(current,states[j]);
      if (!action) throw Error('Incompatible history');
      current = action.next;
      moves += action.text;
    }
    if (moves.length > 2*maxActions) throw Error('Replay too long');
    return moves;
  }
  return Object.freeze({encode,verify,step,placement,isReward,maxTurns,maxActions});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Replay;
