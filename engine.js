/* Turn-based rules for both the browser and node:test. All positions are
   zero-based, row-major indexes. Only a returned state needs to be saved. */
const Game = (() => {
  'use strict';

  const A = typeof Arts !== 'undefined' ? Arts : require('./arts.js');
  const S = typeof Spirit !== 'undefined' ? Spirit : require('./spirit.js');
  const O = typeof Omens !== 'undefined' ? Omens : require('./omens.js');
  const P = typeof Paths !== 'undefined' ? Paths : require('./paths.js');
  const C = typeof Schools !== 'undefined' ? Schools : require('./schools.js');
  const same = (s,i,j) => S.same(s,i,j);
  const AXES = [[1, 0], [0, 1], [1, 1], [1, -1]];
  const EDGES = ['N', 'E', 'S', 'W'];
  const milestones = Object.freeze([1, 3, 5]);
  const rulesVersion = 32;
  const journeyMilestones = C.milestonesFor({adventure:true,rulesVersion});
  const resources = Object.freeze(['heal', 'spring', 'revive', 'wind', 'land', 'patience', 'greed', 'cross']);
  const goals = [3, 6, 10, 15, 21];
  const routes = s => s.adventure && s.rulesVersion>=24 && !s.demo && !s.intro;
  const spacedBag = s => routes(s) && s.rulesVersion >= 25;
  const growth = s => !!routes(s) && s.rulesVersion >= 26;
  const renewal = s => !!routes(s) && s.rulesVersion >= 28;
  const lineRules = s => s.rulesVersion >= 29 && routes(s);
  // Use the same pre-move bag as 破釜, including the stone being played.
  const lowStock = s => s.bag.length <= 8;
  const healReady = s => !s.triggers?.heal || lowStock(s);
  const endless = [23,26,35];
  const target = s => goals[s.stage] ?? (routes(s)
    ? endless[s.stage-5] ?? (35+(s.stage-7)*7)
    : 21+(s.stage-4)*7);
  const greedReady = s => routes(s) && s.skills.includes('greed') && s.greedStage!==s.stage;
  const lateGamePacing = s => s.adventure && s.rulesVersion >= 19 && !s.demo && !s.intro;
  const cascade = s => routes(s) && s.rulesVersion >= 31;
  const {firstWave,tideReady} = C;
  const relayValue = (s,master=C.master(s)) =>
    (cascade(s) && s.strongRelay) || (s.rulesVersion>=32 && master) ? 400 : 250;
  function supply(s) {
    if (cascade(s) && s.stage===7) return 2;
    if (s.stage >= goals.length) return routes(s)
      ? Math.min(4,Math.max(1,10-s.stage)) : Math.max(1,11-s.stage);
    return lateGamePacing(s) ? Math.min(4, s.stage + 3) : s.stage + 3;
  }
  // Supply stops between stages never reset stage powers or the opponent.
  const refill = (s,n=nextGift(s)) => !!routes(s) && s.rulesVersion>=32 &&
    ([28,31,35].includes(n) || ([12,15,18].includes(n) && C.master(s)==='gold'));
  function nextGift(s) {
    const finish=target(s);
    if(cascade(s) && s.stage===7 && s.clears<28) return 28;
    return [12,18,31].find(n=>n>s.clears && n<finish && refill(s,n)) ?? finish;
  }
  const giftSize = (s,n=nextGift(s)) => n===target(s) ? supply(s) : cascade(s) && n===28 ? 1 : 0;
  // Only actual removals count. Top up the bag after the normal refund
  // and guaranteed gift, before revival, white tax or the milestone anchor.
  const canRefill = b => b.removed.length>=4 || (b.lines.length>1 && b.removed.length>0);
  function refillSize(s,b,guaranteed) {
    if(!canRefill(b) || !refill(s,s.clears+1)) return 0;
    return Math.max(0,12-(s.bag.length-1+b.returned+guaranteed));
  }
  // Recovery penalties follow clear counts independently of the new supply stops.
  const decay = s => routes(s) ? (s.clears>=28?3:s.clears>=21?2:s.clears>=15?1:0) : s.adventure ? Math.min(3, Math.max(0, s.stage - 3)) : 0;
  // Only black placements advance the three-move window. Old saves start
  // their first chain on the next clear, without awarding retroactive points.
  function streakLeft(s) {
    return s.adventure && Number.isSafeInteger(s.streak) && s.streak > 0 &&
      Number.isInteger(s.dry) && s.dry >= 0 ? Math.max(0, 3 - s.dry) : 0;
  }
  const streakBonus = s => streakLeft(s) ? Math.min(4, s.streak) * 25 : 0;
  const milestonesFor = s => s.adventure ? C.milestonesFor(s) : milestones;
  const canExpand = (s, side) => EDGES.includes(side) &&
    ((side === 'E' || side === 'W') ? s.w : s.h) < 9;
  const bonuses = Object.freeze({ root: 100, echo: 100, slant: 120, seal: 140, edgewise: 80 });
  // Offer a mix of positional play, line shapes and special-piece synergies.
  const pools = [['echo', 'moon'], ['slant', 'edgewise', 'storm'], ['forge', 'root', 'seal']];
  const skills = Object.freeze(pools.flat());
  const inside = (s, x, y) => x >= 0 && x < s.w && y >= 0 && y < s.h;
  const valid = (s, i) => Number.isInteger(i) && i >= 0 && i < s.board.length;

  // Mulberry32. The complete PRNG state travels with a run, including saves.
  function random(s) {
    let x = s.rng = (s.rng + 0x6D2B79F5) >>> 0;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  }

  function shuffle(s, list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random(s) * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  const levels = Object.freeze(['casual', 'standard', 'expert']);
  const aiVersion = 4;
  const tactical = s => s.aiVersion >= 4 && !s.demo && !s.intro &&
    (!s.adventure || s.rulesVersion >= 27);
  // Saves before 1.4 lack this field. Keep the entire branch, including
  // undo and pending rewards, on its original economy.
  const current = s => s.adventure && s.rulesVersion >= 2;
  function create(seed = Date.now(), level = 'standard', opponent = aiVersion) {
    const s = {
      level: levels.includes(level) ? level : 'standard',
      seed: seed >>> 0, rng: seed >>> 0, w: 7, h: 7, aiVersion:opponent,
      board: Array(49).fill(null), bans: Array(49).fill(null),
      bag: [...Array(18).fill('normal'), 'gold', 'gold', 'anchor', 'anchor', 'lock', 'lock'],
      turn: 0, score: 0, clears: 0, lines: 0, borrow: [],
      lastBlack: null, lastWhite: null, threat: null,
      aim: null, reply: null, replyAt: null,
      reward: false, over: null, upgrades: [], demo: false,
      skills: [], triggers: {}, peak: 0, fused: false, fusions: 0,
    };
    shuffle(s, s.bag);
    const positions = shuffle(s, s.board.map((_, i) => i).filter(i => i !== 24));
    for (let i = 0; i < 4; i++) s.bans[positions[i]] = i < 2 ? 'black' : 'white';
    return s;
  }

  const event = () => ({stage:0, edge:null, land:0, revive:0});

  // Terrain has an independent stream. A stage replenishes spent sites
  // without moving sites underneath stones, including the opponent's.
  function replenish(s) {
    const draft = {rng: s.seed ^ Math.imul(s.stage + 1, 0x85ebca6b)};
    const free = shuffle(draft, s.board.flatMap((v,i) =>
      !v && !s.bans[i] && !s.terrain[i] ? [i] : []));
    for (const type of ['spring', 'gold']) {
      const count = s.terrain.filter(t => t === type).length;
      for (let k = count; k < 2 && free.length; k++) s.terrain[free.pop()] = type;
    }
  }

  // Keep the shuffled order of the specials and the starter bonus. Space
  // them through the bag without spending any of the board or offer RNG.
  // Inclusive, zero-based slots. Leave a normal between draws, with a
  // little more breathing room early in a plain opening.
  const drawWindows = {
    6: [[0,2], [6,8], [11,13], [15,16], [18,19], [21,23]],
    7: [[0,0], [5,7], [9,10], [12,13], [15,16], [18,19], [21,23]],
    8: [[0,0], [4,5], [7,8], [10,11], [13,14], [16,17], [19,20], [22,23]],
  };
  function deal(s) {
    const specials = s.bag.filter(t => t !== 'normal');
    const draft = {rng:s.seed ^ 0x9e3779b9};
    s.bag.fill('normal');
    for (const [i, type] of specials.entries()) {
      const [first,last] = drawWindows[specials.length][i];
      s.bag[first + Math.floor(random(draft) * (last - first + 1))] = type;
    }
  }

  function adventure(seed, starter = 'plain', version = rulesVersion) {
    const s = version>=27 ? create(seed,'standard') : create(seed,'casual',3);
    if (!['gold', 'lock', 'anchor'].includes(starter)) starter = 'plain';
    if (starter !== 'plain') {
      // A permanent pivot is reusable. Grant only one extra anchor.
      s.bag.splice(s.bag.indexOf('normal'), 1);
      s.bag.unshift(starter);
      if (starter !== 'anchor') s.bag[s.bag.indexOf('normal', 9)] = starter;
    }
    if (version >= 25) deal(s);
    Object.assign(s, {adventure:true, starter, rulesVersion:version, stage:0, terrain:Array(49).fill(null),
      streak:0, bestStreak:0,
      dry:0, windCount:0, revived:false, event:event()});
    replenish(s);
    s.spirit = S.start(s);
    return s;
  }

  // Training puzzle after the fourteenth white move. All replies and scoring
  // use the regular engine. No rewards interrupt either two-move route.
  function demo() {
    const s = create(15, 'casual',3);
    Object.assign(s, {
      demo: true, turn: 14, score: 100, clears: 1, lines: 1,
      lastBlack: 39, lastWhite: 32, threat: 40,
      bag: ['normal', 'gold', ...Array(4).fill('normal'), 'lock', 'anchor', 'gold',
        ...Array(3).fill('normal')],
    });
    s.bans.fill(null);
    const put = (list, coords, value) => {
      for (const pos of coords.split(' ')) {
        list[(Number(pos[1]) - 1) * 7 + pos.charCodeAt(0) - 65] = value;
      }
    };
    put(s.bans, 'A7 G1', 'black');
    put(s.bans, 'A1 E2', 'white');
    put(s.board, 'D2', 'anchor');
    put(s.board, 'B4 C4 E4 F4 D5 B6 C6 D6 E6', 'normal');
    put(s.board, 'A7 G6 A6 F2 C7 B2 G1 D4 A4 B5 C3 B1 G4 E5', 'white');
    return s;
  }

  function blocked(s, i) {
    if (!valid(s, i)) return false;
    const { board, w } = s;
    return (i % w > 0 && board[i - 1] === 'lock') ||
      (i % w < w - 1 && board[i + 1] === 'lock') ||
      board[i - w] === 'lock' || board[i + w] === 'lock';
  }

  // A closed five still accepts setup moves and genuine crossings. Extending
  // it to six in the same direction does not count as changing lines.
  function exhausted(s, i) {
    if (!s.lineRun || !lineRules(s) || s.board[i] !== null || s.bans[i] === 'black' ||
        !s.lineRun.some(run => run.closed && (s.rulesVersion>=30 || run.cells.includes(i)))) return false;
    const {lines} = scan(s, i, false);
    return lines.length === 1 && s.lineRun.some(run =>
      run.closed && (run.cells.every(j => lines[0].includes(j)) ||
        (s.rulesVersion>=30 && !legal(s,i,'white') &&
          run.cells.filter(j=>lines[0].includes(j)).length>=4)));
  }

  function legal(s, i, color = 'black') {
    return valid(s, i) && s.board[i] === null && s.bans[i] !== color &&
      (color === 'black' ? !exhausted(s, i) : color === 'white' && !blocked(s, i));
  }

  // Track contiguous windows across scoring moves, not turns. Test the
  // actual gaps after removal: a lock consumed by this clear no longer helps.
  function nextLineRun(s, b) {
    const line = b.lines[0], runs = [];
    let after;
    for (let start = 0; start + 5 <= line.length; start++) {
      const cells = line.slice(start, start+5);
      const same = s.lineRun?.find(run => run.cells.every((j,k) => j === cells[k]));
      // Alternating protected ends of the same four stones is one lane.
      const prior = same || (s.rulesVersion>=30 && s.lineRun?.find(run =>
        run.sealed && run.cells.filter(j=>cells.includes(j)).length===4));
      const count = Math.min(3, (prior?.count || 0) + 1);
      const run = {cells, count};
      if ((prior || s.rulesVersion>=30) && cells.some(j => b.removed.includes(j))) {
        if (!after) {
          after = {...s,board:s.board.slice()};
          after.board[b.i] = b.type;
          for (const j of b.removed) after.board[j] = null;
        }
        // false means a warning, true means exhausted. An open five has
        // neither flag, even if white chose not to block it last time.
        if (!cells.some(j => legal(after,j,'white'))) {
          if (s.rulesVersion>=30) run.sealed=true;
          if (prior) run.closed = count === 3;
        } else if (!same) run.count=1;
      }
      runs.push(run);
    }
    return runs;
  }

  function lineStatus(s) {
    if (!s.lineRun || !lineRules(s)) return null;
    const closed = s.lineRun.some(run => run.closed);
    const marked = s.lineRun.filter(run => run.closed === closed);
    if (!marked.length) return null;
    return {count:closed ? 3 : 2, closed, cells:[...new Set(marked.flatMap(run => run.cells))]};
  }

  function validLineRun(s) {
    if (s.lineRun === undefined) return true;
    const runs = s.lineRun;
    if (!lineRules(s) || !Array.isArray(runs) || !runs.length || runs.length > 5) return false;
    return runs.every((run,k) => {
      const cells = run?.cells;
      if (!Array.isArray(cells) || cells.length !== 5 || ![1,2,3].includes(run.count)) return false;
      if (run.sealed !== undefined && (s.rulesVersion<30 || run.sealed!==true)) return false;
      if (run.closed !== undefined && (run.count < 2 || run.closed !== (run.count===3))) return false;
      if (k && !cells.slice(0,4).every((j,n) => j===runs[k-1].cells[n+1])) return false;
      return windows(s).some(line => line.every((j,n) => j===cells[n]));
    });
  }

  // The proposed piece need not be placed yet. Only lines through it count.
  // A six-in-a-row is one line; two perpendicular runs are two lines.
  function scan(s, i, white) {
    const lines = [];
    let length = 1;
    for (const [dx, dy] of AXES) {
      const line = [i];
      for (const step of [-1, 1]) {
        let x = i % s.w, y = Math.floor(i / s.w);
        while (inside(s, x += dx * step, y += dy * step)) {
          const j = y * s.w + x;
          if (!s.board[j] || (s.board[j] === 'white') !== white) break;
          if (step === -1) line.unshift(j);
          else line.push(j);
        }
      }
      length = Math.max(length, line.length);
      if (line.length >= 5) lines.push(line);
    }
    return { lines, length };
  }

  function threatLines(s) {
    return s.threat === null ? [] : scan(s, s.threat, true).lines;
  }

  function preview(s, i, slot = 0) {
    if (s.over || s.reward || !legal(s, i) || !Number.isInteger(slot) ||
        slot < 0 || slot > 2 || !s.bag[slot]) return null;
    const type = s.bag[slot];
    const { lines, length } = scan(s, i, false);
    const owned = s.skills ?? [];
    const hits = lines.length ? [...new Set(lines.flat())] : [];
    const piece = j => j === i ? type : s.board[j];
    const retained = j => piece(j) === 'anchor' || piece(j) === 'temp';
    // Echo keeps the new ordinary pivot as ordinary. It can be removed
    // on a later clear, so a chain of pivots never creates permanent stones.
    const echo = type === 'normal' && owned.includes('echo');
    const removed = hits.filter(j => !retained(j) && !P.keeps(s,j) && !(echo && j === i));
    const tiles = {gold:0, spring:0};
    if (s.adventure) {
      for (const j of hits) {
        const tile = s.terrain[j];
        if (tile) tiles[tile]++;
      }
    }
    const ordinary = Math.floor(removed.length * 3 / 5);
    let healed = ordinary;
    if (owned.includes('heal') && hits.length) {
      if (renewal(s)) {
        if (ordinary && healReady(s)) healed++;
      } else {
        // Saved runs and fixed drills retain their original rounding.
        const first = current(s) && !s.triggers?.heal && removed.length === 5;
        healed = Math.floor(removed.length * 3 / 4) + Number(first);
      }
    }
    const spring = owned.includes('spring') && (s.clears + 1) % 3 === 0;
    const patience = owned.includes('patience') && s.dry >= 6;
    const master = hits.length ? C.master(s) : null;
    const left = streakLeft(s);
    const forcedStreak = master==='guard' && s.pendingLock && !left;
    const cross = owned.includes('cross') && (lines.length >= 2 || (current(s) && hits.length && (left || forcedStreak)));
    const crossBonus = cross ? (lines.length >= 2 ? 3 : 1) : 0;
    const penalty = decay(s);
    const springBoost = growth(s) && penalty>0 && spring && owned.includes('heal');
    const stock = hits.length ? Math.max(0, healed + tiles.spring +
      Number(spring) + Number(springBoost) + (patience ? 2 : 0) + crossBonus) : 0;
    // Deep endless play must eventually spend stones even with all economic
    // skills stacked. A clear that removes stones always costs at least one
    // after clear 28. Retained pieces consume board space and yield nothing.
    const limit = penalty === 3 ? Math.max(0, removed.length - 1) : stock;
    // Only spend a charge when the player actually exchanges one returned stone.
    const available = greedReady(s) && stock>penalty && stock-penalty<=limit;
    const greed = routes(s) ? available && !s.holdGreed : owned.includes('greed');
    const gross = Math.max(0, stock-Number(greed));
    const wager = growth(s) && s.bag.length<=3 && owned.includes('storm');
    const greedFactor = greed ? (wager ? 4 : routes(s) ? 3 : 2) : 1;
    const returned = Math.min(limit, Math.max(0, gross - penalty));
    const gold = hits.some(j => piece(j) === 'gold');
    const doubleGold = master==='gold' && hits.filter(j=>piece(j)==='gold').length>=2;
    const opened = hits.length > 0 && s.borrow.includes(i);
    const strict = opened && hits.includes(s.lastBlack);
    const moon = opened && owned.includes('moon');
    // A tide counter arms the school and link, never an unearned multiplier.
    const wave = master==='tide' && s.wave && !opened;
    const borrow = strict || moon || !!wave;
    const borrowFactor = 1 + Number(strict) + Number(moon);
    // A temporary pivot is worth one bonus per clear even at a crossing.
    // Permanent anchors and Echo do not count. A spent pivot is ordinary.
    const pivotBonus = s.adventure && s.rulesVersion >= 16 && !s.demo &&
      s.upgrades[1] === 'temp' && hits.some(j => piece(j) === 'temp') ? 90 : 0;
    let flat = tiles.gold * 100 + pivotBonus;
    const effects = [];
    // Each skill fires at most once for the whole move, even on a cross.
    if (hits.length && owned.length) {
      const onEdge = j => j < s.w || j >= s.board.length - s.w ||
        j % s.w === 0 || j % s.w === s.w - 1;
      const diagonal = line => Math.abs(Math.abs(line[1] - line[0]) - s.w) === 1;
      const active = {
        echo, moon, storm: lowStock(s), forge: returned > 0,
        heal: healed > ordinary, spring, patience, cross, greed,
        root: hits.some(retained), slant: lines.some(diagonal),
        seal: hits.some(j => piece(j) === 'lock'), edgewise: hits.some(onEdge),
      };
      for (const id of owned) {
        if (!active[id]) continue;
        flat += bonuses[id] ?? 0;
        effects.push(id);
      }
    }
    // A sustain skill can power a tactical finish. Wind already activated
    // on white's previous clear, so never credit a second skill trigger.
    const link = s.adventure && s.rulesVersion>=17 && (!s.demo || s.drill==='link' || s.drill==='last') &&
      (borrow || lines.length>=2) && returned>0 ?
      (effects.find(id=>['heal','spring','cross','patience'].includes(id)) ||
        (borrow && owned.includes('wind') && s.windCount>0 ? 'wind' : null)) : null;
    const linkBonus=link ? 150 : 0;
    flat+=linkBonus;
    // Award once per scoring move, after every multiplier, even on a cross.
    const streak = forcedStreak ? 2 : s.adventure && hits.length ? (left ? s.streak + 1 : 1) : left > 1 ? s.streak : 0;
    const extra = forcedStreak ? 25 : hits.length ? streakBonus(s) : 0;
    const points = (lines.length * 100 + flat) * (doubleGold ? 3 : gold ? 2 : 1) * borrowFactor * greedFactor *
      (effects.includes('storm') ? 2 : 1) + extra;
    // Resolve black's clear first. Only a surviving lock interrupts the
    // announced move. An ordinary stone left on that point forces a replan.
    const next = s.threat;
    const canDisrupt = next != null && !removed.includes(i);
    const stops = canDisrupt && type === 'lock' && (next === i || sideBySide(s, i, next));
    const diverts = canDisrupt && type !== 'lock' && next === i;
    const b = { i, type, lines, length, removed, returned, net: returned - 1, points, gold,
      borrow, strict, borrowFactor, stops, diverts, flat, pivotBonus, link, linkBonus, effects, tiles, decay:gross - returned,
      streak, streakBonus:extra, crossBonus, healBonus:healed - ordinary };
    if (available) b.greedFactor=greedFactor;
    if (points && s.adventure && s.rulesVersion>=20) {
      if(doubleGold) b.goldFactor=3;
      if(forcedStreak) b.forcedStreak=true;
      if(wave) b.wave=true;
      if(springBoost) {
        b.springBoost=true;
        if(returned>Math.min(limit,Math.max(0,gross-penalty-1))) b.recovered=true;
      }
      if (b.healBonus && renewal(s)) {
        // Credit the stone only if it survives the cap and decay. The late
        // Spring synergy is applied last and has its own receipt.
        const beforeHeal = Math.min(limit, Math.max(0, gross - penalty - Number(springBoost) - 1));
        b.healGain = returned - Number(!!b.recovered) - beforeHeal;
      }
      if(master==='wood') {
        const j=hits.find(k=>piece(k)==='temp' && !s.spentWood?.includes(k));
        if(j!==undefined) b.wood=j;
      }
      Object.assign(b,A.preview(s,b),S.preview(s,b,slot),O.preview(s,b));
      if(growth(s) && returned>Number(effects.includes('forge'))) {
        if(b.duets.includes('evergreen')) b.refundType='temp';
        else if(b.duets.includes('reversal')) b.refundType='lock';
      }
      b.extra = b.traceBonus + b.duetBonus + b.spiritBonus + b.omenBonus;
      if(s.path) {
        b.boons=P.preview(s,b);
        for(const e of b.boons) b.extra+=e.value;
      }
      if(s.school) {
        const hit=C.preview(s,b);
        if(hit) {
          if(hit.first) b.schoolFirst=true;
          b.schoolHit={id:hit.id,level:hit.level,value:hit.value};
          b.extra+=hit.value;
        }
      }
      if (routes(s) && s.relayLeft>0 && (master || (s.relays||0)<2)) {
        b.relayBonus=relayValue(s,master);
        b.extra+=b.relayBonus;
      }
      if(s.rulesVersion>=32 && routes(s)) {
        const guaranteed=giftSize(s,s.clears+1);
        const extra=refillSize(s,b,guaranteed);
        if(extra) b.refill=extra;
        if(guaranteed || extra) b.gift=guaranteed+extra;
      }
      // A normal school hit wins. The introduction spends no school charge
      // and cannot create a multiplier, a relay or transferable trace value.
      if (!b.schoolHit && tideReady(s)) {
        b.tideBonus=180;
        b.extra+=b.tideBonus;
      }
      if (!b.relayBonus && b.traceBonus && cascade(s) && (master==='star' || master==='guard'))
        b.lightsRelay=true;
      b.points += b.extra;
    }
    if (lines.length===1 && lineRules(s) && s.lineRun) {
      const status = lineStatus({...s,lineRun:nextLineRun(s,b)});
      if (status) b.lineStatus = status;
    }
    return b;
  }

  // Each two-gap window is a pair of possible moves. After taking one gap
  // black can score at the other. Two distinct finishes, or one protected
  // by a ban/lock, mean white must intervene a turn earlier.
  const layouts = new Map();
  function windows(s) {
    const key = s.w * 10 + s.h;
    if (layouts.has(key)) return layouts.get(key);
    const list = [];
    for (let i = 0; i < s.board.length; i++) {
      for (const [dx, dy] of AXES) {
        if (!inside(s, i % s.w + dx * 4, Math.floor(i / s.w) + dy * 4)) continue;
        list.push(Array.from({length:5}, (_, k) => i + k * (dx + s.w*dy)));
      }
    }
    layouts.set(key, list);
    return list;
  }

  // Restored v0.2 runs and the fixed teaching game use the original weights.
  const styles = {
    casual:   {attack:[1, 7, 38, 240], defend:[0, 0, 0, 0]},
    standard: {attack:[1, 7, 45, 300], defend:[0, 1, 10, 70]},
    expert:   {attack:[1, 7, 45, 300], defend:[0, 9, 75, 550]},
  };

  // In v4 the attacking rival uses its own positional play from move one.
  const rivals = ['attack', 'guard', 'steady'];
  const rival = s => s.adventure && s.rulesVersion >= 18 && !s.demo && !s.intro
    ? rivals[s.stage % rivals.length] : null;
  const policy = s => (s.stage > 0 || (tactical(s) && s.level === 'standard')) ? rival(s) : null;
  const pressure = [1, 11, 115, 520];
  // Steady white favors a clean four, but first prices the borrow it gives up.
  const cleanFour = [1, 7, 45, 400];
  const intercept = {standard:[0, 1, 10, 100], expert:[0, 9, 135, 790]};

  function patterns(s, level, forecastOnly, style) {
    const n = s.board.length;
    const active = tactical(s);
    // A run predating v1.2 keeps its original policy, including after undo.
    const search = !forecastOnly && (level === 'expert' ||
      (level === 'standard' && s.aiVersion >= 2));
    const canWhite = s.board.map((_, i) => legal(s, i, 'white'));
    const score = new Int32Array(n), wins = new Int16Array(n), blocks = new Int16Array(n);
    const pairs = [], triples = [], seen = new Set();
    let {attack, defend} = styles[level];
    if (active && level === 'casual') defend = [0,0,3,32];
    if (style === 'attack') attack = pressure;
    // Punish open threes but give the player room to build a second line.
    if (active && style === 'attack' && level === 'standard') defend = [0,1,6,70];
    if (style === 'steady' && level === 'standard') attack = cleanFour;
    if (style === 'guard') defend = intercept[level] ?? defend;
    const threats = [];
    for (const line of windows(s)) {
      let black = 0, white = 0, noBlack = false, noWhite = false;
      const gaps = [];
      for (const i of line) {
        if (s.board[i] === 'white') white++;
        else if (s.board[i]) black++;
        else {
          gaps.push(i);
          if (s.bans[i] === 'black') noBlack = true;
          if (!canWhite[i]) noWhite = true;
        }
      }
      if (!gaps.length || (white && black)) continue;
      if (!black && !noWhite) {
        for (const i of gaps) {
          if (white === 4) wins[i]++;
          else score[i] += attack[white];
          if (white === 3 && !forecastOnly && (level === 'expert' || (level === 'standard' && s.aiVersion >= 3))) {
            (threats[i] ??= new Set()).add(i === gaps[0] ? gaps[1] : gaps[0]);
          }
        }
      }
      if (!white && !noBlack && black) {
        if (black === 4) blocks[gaps[0]]++;
        else for (const i of gaps) score[i] += defend[black];
        if (!forecastOnly && (level !== 'casual' || active) && black === 3) {
          const key = gaps[0] * n + gaps[1];
          if (!seen.has(key)) { seen.add(key); pairs.push(gaps); }
        } else if (search && black === 2) triples.push(gaps);
      }
    }
    // For competing blocks, compare real lines through the gap. Overlapping
    // windows on a six count once. Never inspect black's hand or draw order.
    if (!forecastOnly && level !== 'casual' && !wins.some(Boolean)) {
      for (let i = 0; i < n; i++) if (blocks[i]) {
        blocks[i] = visibleGain(s,i);
        // Compare public marks on competing finishes. Use an unmarked
        // ordinary stone, never the player's hand or the next draw.
        if (active && level==='expert' && s.trace) {
          const {lines} = scan(s,i,false);
          blocks[i] += A.preview({...s,bag:neutralBag},{i,lines,type:'normal'}).traceBonus;
        }
      }
      for (const [a,b] of pairs) {
        // A lock on one adjacent gap can make the other unblockable.
        if (sideBySide(s, a, b)) {
          const bonus = level === 'expert' ? 900 : 300;
          score[a] += bonus;
          score[b] += bonus;
        }
      }
    }
    return {canWhite, score, wins, blocks, pairs, triples, threats};
  }

  const sideBySide = (s, a, b) => Math.abs(a % s.w - b % s.w) +
    Math.abs(Math.floor(a / s.w) - Math.floor(b / s.w)) === 1;

  // Evaluate what a *normal* black stone would earn on a visible line.
  // Neutralize inventory effects and chain bonuses. Only the board and
  // public skills matter for choosing one gap over another.
  const neutralBag = Object.freeze(Array(9).fill('normal'));
  function visibleGain({board,bans,w,h,skills,terrain,adventure,lastBlack}, i, borrow = []) {
    const result = preview({board,bans,w,h,skills,terrain,adventure,lastBlack,borrow,
      threat:null, bag:neutralBag, clears:0, stage:0, dry:0}, i);
    return result?.points ? result.points + 25 * result.tiles.spring : 0;
  }

  // Search alternating threats, up to W1 B1 W2 B2 W3 B3. A pair denotes
  // two missing cells in a five. A black first reply turns a three-gap
  // window into another pair. Build these branches once for all W1 moves.
  function readThreats({pairs, triples, blocks}, n) {
    const replyMap = [], seen = new Set(), reusable = new Int16Array(n);
    for (const line of triples) {
      const id = (line[0]*n+line[1])*n+line[2];
      if (seen.has(id)) continue;
      seen.add(id);
      for (let k=0;k<3;k++) {
        const reply = line[k];
        if (blocks[reply]) continue; // B1 scores and clears, handle immediately.
        const r = replyMap[reply] ??= {reply, edges:[], must:[]};
        r.edges.push([line[(k+1)%3],line[(k+2)%3]]);
      }
    }
    const replies = replyMap.filter(Boolean);
    for (const r of replies) {
      for (const [a,b] of pairs) {
        if (a === r.reply || b === r.reply) r.must.push(a === r.reply ? b : a);
        else if (!r.edges.some(([u,v]) => a===u && b===v || a===v && b===u)) r.edges.push([a,b]);
      }
      r.first = reusable; // scratch for one branch at a time
    }
    return replies;
  }

  // B2 sets up B3 if it attacks two different vacant ends or one
  // protected end. To refute it W2 must take one of the exact cells in
  // that threat. Check each viable cut against all other B2 threats.
  function forkCells({edges, first}, canWhite, w1, w2) {
    first.fill(-1);
    for (const [a,b] of edges) {
      if (a===w1 || b===w1 || a===w2 || b===w2) continue;
      if (!canWhite[a] || !canWhite[b]) return [a,b];
      if (first[a] >= 0) return [a,b,first[a]];
      if (first[b] >= 0) return [a,b,first[b]];
      first[a]=b; first[b]=a;
    }
    return null;
  }

  const forcedFork = 9000;
  function continuation(line, canWhite, w1, announced) {
    const forced = line.must.find(i => i!==w1);
    if (forced !== undefined && !canWhite[forced]) return 0; // already counted
    const risk = forkCells(line, canWhite, w1, forced ?? -1);
    if (!risk) return 0;
    if (forced === undefined && !announced) {
      for (const w2 of risk) {
        if (canWhite[w2] && !forkCells(line, canWhite, w1, w2)) return 65;
      }
    }
    return forcedFork;
  }

  // If the clear is still a turn away, black can prepare a line through
  // a newly released point. Only ordinary placements on public cells are
  // simulated, not a guess about which special stones are in the hand.
  function preparedCounter(before, after, removed) {
    // A setup can also create an open three, which takes two more
    // black moves to score. The white clear consumes their first reply.
    // Store finish pairs separately for each legal black setup. A fork
    // or protected end is a forced finish. A single route only costs
    // white the tempo of having to block it.
    const routes = [];
    let risk = 0;
    for (const line of windows(before)) {
      let pivot = -1, setup = -1, black = 0;
      const gaps = [];
      for (const j of line) {
        if (after.board[j] === 'white') break;
        if (after.board[j]) black++;
        else if (before.bans[j] === 'black') break;
        else {
          if (removed.includes(j)) pivot = j;
          else setup = j;
          gaps.push(j);
        }
      }
      // Include the companion line even if it was open before the
      // clear. Only a new route through a released point counts here.
      if (before.aiVersion >= 3 && black === 2 && gaps.length === 3) {
        for (const i of gaps) {
          if (removed.includes(i) || scan(before, i, false).lines.length) continue;
          const [a,b] = gaps.filter(j => j !== i);
          const ends = routes[i] ??= [];
          const reopen = pivot >= 0;
          for (const [x,y] of [[a,b],[b,a]]) {
            const other = ends[x];
            if (other && other.gap !== y && (other.reopen || reopen)) risk = Math.max(risk, 250);
            if (reopen || !other) ends[x] = {gap:y,reopen};
          }
          if (reopen) {
            const protectedEnd = !legal(after, a, 'white') || !legal(after, b, 'white');
            risk = Math.max(risk, protectedEnd ? 250 : 40);
          }
        }
      }
      // Exactly three stones and two legal gaps. One gap is available
      // now, the other only after white clears. An earlier five would
      // remove the setup stone, so skip it conservatively.
      if (black !== 3 || pivot < 0 || setup < 0 || scan(before, setup, false).lines.length) continue;
      after.board[setup] = 'normal';
      after.lastBlack = setup;
      risk = Math.max(risk, visibleGain(after, pivot, removed));
      after.board[setup] = null;
    }
    return risk;
  }

  // Compare white clears by the damage from a possible borrow counter.
  function exposedPoints(s, move, setup = false) {
    const after = {...s, board:s.board.slice()};
    const removed = [...new Set(scan(s, move, true).lines.flat())];
    for (const i of removed) after.board[i] = null;
    if (setup) after.lastBlack = null;
    let risk = 0;
    for (const i of removed) risk = Math.max(risk, visibleGain(after, i, removed));
    // A counter that still needs a setup move is less certain than
    // one ready on the board. Never collect both from the same clear.
    // V3 gives a setup more weight because white is committed to W2.
    return setup ? Math.max(risk, preparedCounter(s, after, removed) / (s.aiVersion >= 3 ? 1.4 : 2)) : risk;
  }

  // If W1 makes a four, even the safest promised W2 clear might give
  // black a scoring move. Version 2 considers B1 before that W2 clear.
  function forecastRisk(s, move, ends) {
    const after = {...s, board:s.board.slice(), lastBlack:null};
    after.board[move] = 'white';
    let risk = Infinity;
    for (const i of ends) risk = Math.min(risk, exposedPoints(after, i, s.aiVersion >= 2));
    return risk;
  }

  function chooseWhite(s, forecastOnly, style = policy(s)) {
    const level = levels.includes(s.level) ? s.level : 'casual';
    const expert = level === 'expert';
    const steady = style === 'steady';
    const active = tactical(s);
    const classic = active && !style;
    const p = patterns(s, level, forecastOnly, style);
    const {canWhite, score, wins, blocks, pairs} = p;
    const winning = wins.some(Boolean);
    if (forecastOnly && !winning) return null;
    const choices = [], n = s.board.length;
    const degree = new Uint8Array(n);
    let best = -Infinity;
    let attackWithoutBorrowRisk = -Infinity;
    const reads = p.triples.length && !winning ? readThreats(p, n) : [];
    const mustBlock = !winning && level !== 'casual' && blocks.some((v,i) => v && canWhite[i]);
    // stageReward has already counted the current black placement. After
    // four misses, press for a four without ignoring a cut or forced fork.
    const press = expert && lateGamePacing(s) && s.dry >= 4 && !mustBlock;
    for (let i = 0; i < n; i++) {
      if (!canWhite[i] || (winning && !wins[i]) || (mustBlock && !blocks[i])) continue;
      let value = score[i];
      if (level === 'casual' && !active) {
        value += wins[i] * (1e7 + 2400) + blocks[i] * 1e5;
      } else if (winning) {
        value += wins[i]*10000 + (s.bans[i] === 'black' ? 50000 : 0);
        value -= exposedPoints(s, i, (expert || steady) &&
          forecastOnly && s.aiVersion >= 2)*1000;
      } else {
        degree.fill(0);
        let danger = 0, paths = 0;
        for (const [a,b] of pairs) {
          if (i === a || i === b) continue;
          if (++degree[a] >= 2 || !canWhite[b]) danger++;
          if (++degree[b] >= 2 || !canWhite[a]) danger++;
          paths++;
        }
        // Blocking a four outranks a future fork, which outranks quiet play.
        value += blocks[i] * 10000000 - danger * 50000;
        let borrowPenalty = 0;
        const announced = p.threats[i];
        if (announced) {
          // Committing to a clear leaves one turn without defense. All
          // standard players account for this. Steady and v4 classic players also check
          // borrow counters, at a lower weight than a full expert.
          if (paths) value -= expert ? 6000 : classic ? 750 : 300;
          if (active && announced.size>1 && !paths) value += 100;
          if (expert || steady || classic) {
            const weight = expert ? (steady ? 6 : 3) : 1;
            borrowPenalty = Math.min(20000, forecastRisk(s, i, announced) * weight);
          }
        }
        let dangerLater = 0;
        for (const line of reads) {
          if (i === line.reply) continue;
          // Standard reacts only to forced forks. Expert also values
          // threats that demand a specific reply, including promised moves.
          const risk = continuation(line, canWhite, i, expert ? p.threats[i] : null);
          if (expert || risk === forcedFork) dangerLater += risk;
        }
        value -= Math.min(26000, dangerLater);
        // Don't force a clear while conceding both a live three and a
        // strong borrow. A normal expert prices a 200-point counter at 600.
        const counter = active && paths && borrowPenalty >= 600;
        if (press && announced && !danger && dangerLater < forcedFork && !counter) value += 10000;
        // Explain an avoided four only when the counter alone made the
        // difference. Do not sample the RNG to reconstruct an alternative.
        if (borrowPenalty) {
          attackWithoutBorrowRisk = Math.max(attackWithoutBorrowRisk, value);
          value -= borrowPenalty;
        }
      }
      if (value < best) continue;
      if (value > best) { best = value; choices.length = 0; }
      choices.push(i);
    }
    const pick = choices.length > 1 ? choices[Math.floor(random(s) * choices.length)] : choices[0] ?? null;
    if (!forecastOnly && !winning && pick !== null) {
      if (blocks[pick]) s.defense = 'block';
      else if (pairs.some(line => line.includes(pick))) {
        const covered = pairs.filter(line => line.includes(pick));
        const others = covered.map(([a,b]) => a === pick ? b : a);
        const fork = others.length > 1 || pairs.some(([a,b]) =>
          a !== pick && b !== pick && (others.includes(a) || others.includes(b)));
        s.defense = fork ? 'fork' : 'guard';
      } else if (reads.some(line =>
        continuation(line, canWhite, -1, false) === forcedFork &&
        (line.reply === pick || continuation(line, canWhite, pick, false) !== forcedFork))) {
        s.defense = 'read';
      } else if (s.aiVersion >= 2 && !p.threats[pick] && attackWithoutBorrowRisk > best) {
        s.defense = 'counter';
      }
    }
    return pick;
  }

  function whiteMove(s, black, style) {
    if (black.stops) {
      s.reply = 'interrupted';
      return null;
    }
    // Honor every still-legal forecast. Otherwise use the full current
    // policy, including wins on the other end and urgent defensive cuts.
    const i = legal(s, s.aim, 'white') ? s.aim : chooseWhite(s, false, style);
    if (i === null) {
      s.reply = 'blocked';
      return null;
    }
    s.reply = s.aim !== null && i !== s.aim ? 'redirected' : 'played';
    s.replyAt = i; // White's landing point survives a clear for feedback.
    s.board[i] = 'white';
    const { lines } = scan(s, i, true);
    const removed = [...new Set(lines.flat())];
    for (const j of removed) s.board[j] = null;
    s.borrow = removed.slice();
    s.lastWhite = lines.length ? null : i;
    let cost = 0;
    const wind = !!(lines.length && s.adventure && s.skills.includes('wind'));
    if (wind) {
      s.windCount++;
      s.triggers.wind = (s.triggers.wind ?? 0) + 1;
    } else if (lines.length && s.bag.length > 1) {
      // Protect the player's last move. Prefer an ordinary stone near the tail.
      const ordinary = s.bag.lastIndexOf('normal');
      S.tax(s,ordinary);
      s.bag.splice(ordinary, 1); // -1 removes the last special if no ordinary remains
      cost = 1;
    }
    return { i, lines, removed, cost, wind, bonus:0 };
  }

  // The fourth clear sets the second stone in each pair. No extra stock.
  function infusion(s, n) {
    if (!current(s) || s.demo || n < 6 || n % 2) return null;
    if (n % 4 === 2) return 'gold';
    const branch = s.upgrades[1];
    if (branch==='mine' || branch==='well') return 'gold';
    return branch === 'gold' || branch === 'temp' ? branch : 'lock';
  }

  function stageReward(s, black) {
    s.dry = black.lines.length ? 0 : (s.dry ?? 0) + 1;
    s.streak = black.streak;
    s.bestStreak = Math.max(s.bestStreak ?? 0, s.streak);
    for (const line of black.lines) for (const j of line) s.terrain[j] = null;
    if (black.lines.length) {
      const amount=black.gift ?? giftSize(s,s.clears);
      const reserve=s.clears<21 ? black.refill || 0 : 0;
      if (s.clears === target(s)) {
        s.event.stage=amount-reserve;
        s.stage++;
      } else if(cascade(s) && (s.clears===28 || (s.rulesVersion>=32 && s.clears===31))) {
        s.event.advance=amount;
      }
      if(reserve) s.event.reserve=reserve;
      if(amount) s.bag.push(...Array(amount).fill('normal'));
    }
    P.advance(s,black);
    // A stage gift saves the final move before even consuming a revival.
    if (!s.bag.length && !s.revived && s.skills.includes('revive')) {
      s.revived = true;
      s.triggers.revive = 1;
      s.event.revive = 4;
      s.bag.push(...Array(s.event.revive).fill('normal'));
    }
  }

  function infuse(s, type) {
    const reserve = s.bag.indexOf('normal',3);
    const index = reserve < 0 ? s.bag.lastIndexOf('normal') : reserve;
    if (index >= 0) {
      s.bag[index] = type;
      s.event.infused = type;
    }
  }

  // Count full, all-ordinary hands. Holding a special never earns another.
  // Slot 2 has just entered the hand. Do not touch the two retained stones,
  // pre-empt a near draw or stack this with a regular infusion.
  function paceHand(s) {
    if (s.bag.length < 3 || s.bag.slice(0,3).some(t => t !== 'normal')) {
      s.ordinaryHands = 0;
      return;
    }
    s.ordinaryHands = (s.ordinaryHands || 0) + 1;
    if (s.turn < 20 || s.ordinaryHands < 5 || s.event.infused ||
        s.bag.slice(3,5).some(t => t !== 'normal')) return;
    s.bag[2] = 'lock';
    s.ordinaryHands = 0;
  }

  function play(state, i, slot = 0) {
    const black = preview(state, i, slot);
    if (!black) return null;
    const s = { ...state, board: state.board.slice(), bag: state.bag.slice(),
      borrow: [], lastWhite: null, defense: null,
      aim: state.threat ?? null, reply: null, replyAt: null };
    if (s.adventure) {
      s.event = event();
      s.terrain = state.terrain.slice();
    }
    if (s.adventure || black.lines.length) s.triggers = {...state.triggers};
    s.turn++;
    const master = C.master(state);
    if (routes(state)) {
      if (black.greedFactor>=3) s.greedStage=state.stage;
      if (black.greedFactor===1) s.heldAt=s.turn;
      if (black.greedFactor) delete s.holdGreed;
      // Cashing in and arming are mutually exclusive, even on a new duet.
      if (black.relayBonus) {
        s.relays=(state.relays||0)+1;
        s.relayLeft=0;
        delete s.strongRelay;
      } else if (black.lightsRelay) {
        s.strongRelay=true;
        s.relayLeft=4;
      } else if ((black.schoolHit || black.duets?.length) && (master || (s.relays||0)<2)) {
        s.relayLeft=4;
      } else if (state.relayLeft && !master) s.relayLeft--;
      if(master==='guard' && black.stops) s.pendingLock=true;
      else if(black.points) delete s.pendingLock;
    }
    s.bag.splice(slot, 1);
    s.board[i] = black.type;
    if (black.lines.length) {
      if (lineRules(s)) {
        if (black.lines.length===1) s.lineRun = nextLineRun(state,black);
        else delete s.lineRun;
      }
      s.clears++;
      s.lines += black.lines.length;
      s.score += black.points;
      if (black.tideBonus) s.tidePaid=true;
      if (black.schoolHit) s.school={...state.school,hits:state.school.hits+1,
        bonus:state.school.bonus+black.schoolHit.value};
      s.peak = Math.max(s.peak ?? 0, black.points);
      s.fused = false;
      for (const id of black.effects) s.triggers[id] = (s.triggers[id] ?? 0) + 1;
      for (const j of black.lines.flat()) if (s.board[j] === 'temp') s.board[j] = 'normal';
      for (const j of black.removed) s.board[j] = null;
      if (state.spentWood) s.spentWood=state.spentWood.filter(j=>s.board[j]==='temp');
      if (black.wood!=null) {
        s.board[black.wood]='temp';
        s.spentWood=(s.spentWood||[]).concat(black.wood);
      }
      // Forge changes one returned stone, never adds one. Preserve the next
      // hand when possible; a short bag puts the gold directly into play.
      const forge = black.effects.includes('forge');
      if (forge) s.bag.splice(3, 0, 'gold');
      // During the opening, mix refunds back into the reserve. Leave the
      // visible hand, next four draws and any pending spirit in place.
      const mix = spacedBag(s) && s.turn <= 22;
      const first = Math.max(7, (s.spirit?.slot ?? -1) + 1);
      for (let k = forge ? 1 : 0; k < black.returned; k++) {
        const converted=black.refundType && k===(mix ? Number(forge) : black.returned-1);
        const type=converted ? black.refundType : 'normal';
        if (mix) s.bag.splice(first + 4*k, 0, type);
        else s.bag.push(type);
      }
    }
    if (s.adventure) {
      stageReward(s, black);
      if (s.rulesVersion>=20 && !s.intro && (!s.demo || ['trace','duet','epic','harmony','school'].includes(s.drill))) {
        if (black.points) {
          // Keep only the last two lines. A paid mark cannot roll forward.
          if(master==='star' && state.trace && !black.traceHit) s.secondTrace=state.trace;
          else delete s.secondTrace;
          s.trace = {lines:black.lines.map(l=>l.slice()),left:4,
            points:black.points-(black.tideBonus||0)-(black.relayBonus||0)-black.traceBonus-(black.schoolHit?.value??0)};
          if(growth(s) && black.duets.includes('starfall')) s.trace.empowered=true;
          s.echoes = (state.echoes || []).filter(j=>!black.lines.some(l=>l.includes(j)));
          if (black.effects.includes('echo')) s.echoes.push(i);
          for (const id of black.duets) s.triggers[id]=(s.triggers[id]||0)+1;
          for (const key of ['trace','omen','spirit']) if (black[key+'Bonus']) s.triggers[key]=(s.triggers[key]||0)+1;
        } else if (state.trace && master!=='star') {
          s.trace = state.trace.left>1 ? {...state.trace,left:state.trace.left-1} : null;
        }
      }
      S.play(s,black,slot);
    }
    s.lastBlack = s.board[i] ? i : null;
    if (!s.bag.length) {
      s.over = 'empty';
      s.reply = 'ended';
    }
    // This reply belongs to the stage on which black placed. Only the
    // forecast for the following turn belongs to the new opponent.
    const white = s.over ? null : whiteMove(s, black, policy(state));
    if (black.points) delete s.tideReady;
    if (white?.lines.length && firstWave(s)) s.tideReady=true;
    if(master==='tide' && white?.lines.length) s.wave=true;
    else if(black.points) delete s.wave;
    // Take the white tax first. A conversion must still be in the bag
    // when the player sees the receipt, even with only one ordinary left.
    if (s.omen) O.advance(s,black,white);
    if(s.rulesVersion>=32 && s.event.stage && s.stage>7) s.omen=null;
    const type = black.points && infusion(s,s.clears);
    if (type) infuse(s,type);
    if (spacedBag(s) && !s.over) paceHand(s);
    // The starter and milestones determine lifetime grants, even after white tax.
    // Preserve the visible hand, queued specials and the spirit's original stone.
    if (s.rulesVersion>=30 && routes(s) && s.event.stage && !s.over &&
        (s.clears===10 || (s.clears===15 && s.starter!=='anchor'))) {
      const spare=s.bag.findIndex((v,j)=>j>=3 && v==='normal' && j!==s.spirit?.slot);
      const at=spare<0 ? s.bag.length : spare;
      s.bag.splice(at,0,'anchor');
      if (s.spirit?.slot!=null && s.spirit.slot>=at) s.spirit={...s.spirit,slot:s.spirit.slot+1};
      s.event.anchor=true;
    }
    let beforeExpand;
    // Resolve the existing forecast on the old board. Then grow the board,
    // even if it would otherwise be full, and only then forecast a new move.
    s.threat = null;
    if (s.adventure && s.event.stage) {
      s.level = s.stage < 1 ? 'casual' : s.stage < 3 ? 'standard' : 'expert';
      if (s.stage === 2 || s.stage === 3) {
        const edge = s.w <= s.h ? 'E' : 'S';
        if (canExpand(s, edge)) {
          beforeExpand = {...s, event:{...s.event}};
          expand(s, edge);
        }
      }
      replenish(s);
    }
    if (!s.over && !s.board.some((_, j) => legal(s, j))) {
      // Never turn the last playable intersection into a forced loss.
      if (s.lineRun?.some(run => run.closed)) delete s.lineRun;
      if (!s.board.some((_, j) => legal(s, j))) s.over = 'stuck';
    }
    if (s.over && s.path?.risk?.status==='active') {
      s.path={...s.path,risk:{...s.path.risk,status:'lost',left:0}};
      s.event.expired=true;
    }
    s.threat = s.over ? null : s.threat ?? chooseWhite(s, true);
    const refreshSky=O.endless(s) && s.clears===31 && black.points && !s.omen?.marks.length;
    if (s.adventure && (s.event.stage || refreshSky)) O.start(s);
    if(refreshSky && !s.over && s.omen) s.event.omenRefresh=true;
    const choices = milestonesFor(s);
    s.reward = !s.over && !s.demo && black.lines.length > 0 &&
      (s.clears === 2 || s.clears === 4 || (choices.includes(s.clears) && (s.skills?.length ?? 0) < choices.length));
    if(growth(s) && !s.over && s.event.stage && s.clears===21) {
      const options=C.recastOptions({...s,reward:true});
      s.reward=!!(options?.swap || options?.refresh);
    }
    return beforeExpand ? { state:s, black, white, beforeExpand } : { state:s, black, white };
  }

  function expand(s, side) {
    const oldWidth = s.w;
    if (side === 'E' || side === 'W') s.w++;
    else s.h++;
    const shift = side === 'N' ? s.w : side === 'W' ? 1 : 0;
    const remap = i => i === null ? null : shift + Math.floor(i / oldWidth) * s.w + i % oldWidth;
    for (const key of (s.adventure ? ['board', 'bans', 'terrain'] : ['board', 'bans'])) {
      const grid = Array(s.w * s.h).fill(null);
      s[key].forEach((v, i) => { grid[remap(i)] = v; });
      s[key] = grid;
    }
    s.lastWhite = remap(s.lastWhite);
    if (s.lineRun) s.lineRun = s.lineRun.map(run => ({...run,cells:run.cells.map(remap)}));
    s.lastBlack = remap(s.lastBlack);
    s.aim = remap(s.aim ?? null);
    s.replyAt = remap(s.replyAt ?? null);
    s.borrow = s.borrow.map(remap);
    if (s.trace) s.trace={...s.trace,lines:s.trace.lines.map(line=>line.map(remap))};
    if (s.secondTrace) s.secondTrace={...s.secondTrace,lines:s.secondTrace.lines.map(line=>line.map(remap))};
    if (s.spentWood) s.spentWood=s.spentWood.map(remap);
    if (s.echoes) s.echoes=s.echoes.map(remap);
    if (s.omen) s.omen=O.remap(s.omen,remap);
    S.expand(s,remap);
    P.remap(s,remap,oldWidth);
    if (s.adventure) {
      s.event = {...s.event, edge:side};
      if (s.skills.includes('land')) {
        s.event.land = 2;
        s.bag = s.bag.concat(Array(s.event.land).fill('normal'));
        s.triggers = {...s.triggers, land:(s.triggers.land ?? 0) + 1};
      }
    }
    // Preserve an announced target, or detect a new win on the open border.
    s.threat = s.threat === null ? chooseWhite(s, true) : remap(s.threat);
  }

  function offers(s) {
    const owned = s.skills ?? [];
    const picks = milestonesFor(s);
    if (!s.reward || s.over || s.demo || !picks.includes(s.clears) || owned.length >= picks.length) return [];
    // The fixed opening teaches the same three choices on every replay.
    if (!s.adventure && s.seed === 14793 && s.clears === 1 && !owned.length) return ['echo', 'slant', 'forge'];
    // Selection has its own random stream. Inspecting, saving or reopening
    // this prompt cannot alter white's next move or the bag.
    const draft = { rng: s.seed ^ Math.imul(P.drawNumber(s), 0x9e3779b9) };
    const available = id => !owned.includes(id);
    if (s.adventure) {
      // Keep a sustain option for every milestone. Land cannot pay out once
      // both automatic expansions have already occurred.
      const sustain = ['heal', 'spring', 'revive', 'wind', 'land', 'patience', 'cross'];
      const eligible = sustain.filter(id => available(id) && (id !== 'land' || s.clears < 10)
        && (s.clears > 1 || ['heal','land','spring','revive'].includes(id)));
      const choices = shuffle(draft, eligible).slice(0, 1);
      const scoring = [...skills, 'greed'].filter(available);
      choices.push(...shuffle(draft, scoring).slice(0, 3 - choices.length));
      if (current(s) && s.clears === 1) {
        // Keep seeded picks when possible. Defer situational skills to
        // the second draft and include an accessible scoring route.
        if (choices[0] === 'revive') choices[0] = 'spring';
        if (choices[0] === 'land') choices[0] = 'heal';
        const early = ['edgewise','forge','root'];
        const pool = shuffle(draft, early.filter(id => !choices.includes(id)));
        for (const k of [1,2]) if (['moon','storm'].includes(choices[k])) choices[k] = pool.pop();
        if (!choices.some(id => early.includes(id))) choices[2] = pool.pop();
      }
      return shuffle(draft, choices);
    }
    const choices = pools.flatMap(pool => shuffle(draft, pool.filter(available)).slice(0, 1));
    if (choices.length < 3) {
      const rest = skills.filter(id => available(id) && !choices.includes(id));
      choices.push(...shuffle(draft, rest).slice(0, 3 - choices.length));
    }
    return shuffle(draft, choices);
  }

  function fuse(s, type) {
    if (s.demo || s.over || s.reward || s.fused || !['gold','lock','temp'].includes(type)) return null;
    const bag = s.bag.slice();
    // Only the visible hand can pay for the fusion. Check both original
    // positions before removal so a fourth stone cannot be pulled in.
    const a = bag.indexOf('normal');
    const b = bag.indexOf('normal', a + 1);
    if (a < 0 || b < 0 || b > 2) return null;
    bag.splice(b, 1);
    bag.splice(a, 1);
    bag.unshift(type);
    const next={ ...s, bag, fused: true, fusions: (s.fusions ?? 0) + 1 };
    if (spacedBag(s)) next.ordinaryHands = 0;
    S.fuse(next,a,b);
    return next;
  }

  // Board upgrades convert one ordinary stone for the next draw. Keep
  // the visible hand if possible, and never replace an existing special.
  function prepare(s, type) {
    const i = s.bag.indexOf('normal', 3);
    const j = i < 0 ? s.bag.indexOf('normal') : i;
    if (j < 0) return false;
    s.bag = s.bag.slice();
    s.bag.splice(j, 1);
    s.bag.splice(Math.min(j, 3), 0, type);
    S.prepare(s,j);
    return true;
  }

  function upgrade(state, kind, target, major) {
    if (!state.reward || state.over) return null;
    if (growth(state) && state.clears===21)
      return target===undefined && major===undefined ? C.recast(state,kind) : null;
    if (growth(state) && major===false) return null;
    if (kind==='school' || kind==='schoolRisk') return C.upgrade(state,target,kind==='schoolRisk',major);
    const choosing=major!==undefined && major!==false;
    if (['inscribe','mine','well','legend'].includes(kind)) return choosing ? null : P.upgrade(state,kind,target);
    if (milestonesFor(state).includes(state.clears) && !state.demo) {
      if (!offers(state).includes(kind)) return null;
      if (state.adventure) return C.learn(state,kind,target==='risk',major);
      if (choosing || target==='risk') return null;
      const next = { ...state, skills: [...(state.skills ?? []), kind], reward: false };
      if (state.clears === 5) next.bag = state.bag.concat(Array(4).fill('normal'));
      return next;
    }
    if (choosing || target==='risk') return null;
    const s = { ...state, upgrades: [...state.upgrades, kind], reward: false };
    const branch = s.adventure && s.rulesVersion >= 16 && s.clears === 4 && !s.demo;
    if (kind === 'gold') {
      if (!prepare(s, 'gold')) return null;
    } else if (kind === 'temp' && valid(s, target) && s.board[target] === 'normal') {
      s.board = state.board.slice();
      s.board[target] = 'temp';
    } else if (kind === 'temp' && branch && target === undefined && !s.board.includes('normal')) {
      if (!prepare(s, 'temp')) return null;
    } else if (kind === 'edge' && canExpand(s, target)) {
      expand(s, target);
      if (branch && prepare(s, 'lock')) s.event.prepared = 'lock';
    } else return null;
    return s;
  }

  return Object.freeze({ same, rival, aiVersion, rulesVersion, routes, greedReady, infusion, create, demo, adventure, blocked, legal, threatLines, preview, play, upgrade,
    levels, milestones, skills, bonuses, offers, fuse, target, supply, nextGift, giftSize, refill, canRefill, tideReady, relayValue, cascade, decay, streakLeft, streakBonus,
    canExpand, resources, journeyMilestones, milestonesFor, growth, renewal, healReady, lineStatus, exhausted, validLineRun });
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Game;
