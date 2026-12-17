/* Turn-based rules for both the browser and node:test. All positions are
   zero-based, row-major indexes. Only a returned state needs to be saved. */
const Game = (() => {
  'use strict';

  const AXES = [[1, 0], [0, 1], [1, 1], [1, -1]];
  const EDGES = ['N', 'E', 'S', 'W'];
  const milestones = Object.freeze([1, 3, 5]);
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
  function create(seed = Date.now(), level = 'standard') {
    const s = {
      level: levels.includes(level) ? level : 'standard',
      seed: seed >>> 0, rng: seed >>> 0, w: 7, h: 7,
      board: Array(49).fill(null), bans: Array(49).fill(null),
      bag: [...Array(18).fill('normal'), 'gold', 'gold', 'anchor', 'anchor', 'lock', 'lock'],
      turn: 0, score: 0, clears: 0, lines: 0, borrow: [],
      lastBlack: null, lastWhite: null, threat: null,
      reward: false, over: null, upgrades: [], demo: false,
      skills: [], triggers: {}, peak: 0, fused: false, fusions: 0,
    };
    shuffle(s, s.bag);
    const positions = shuffle(s, s.board.map((_, i) => i).filter(i => i !== 24));
    for (let i = 0; i < 4; i++) s.bans[positions[i]] = i < 2 ? 'black' : 'white';
    return s;
  }

  // Training puzzle after the fourteenth white move. All replies and scoring
  // use the regular engine. No rewards interrupt either two-move route.
  function demo() {
    const s = create(15, 'casual');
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

  function legal(s, i, color = 'black') {
    return valid(s, i) && s.board[i] === null && s.bans[i] !== color &&
      (color === 'black' || (color === 'white' && !blocked(s, i)));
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
    const removed = hits.filter(j => !retained(j) && !(echo && j === i));
    const returned = Math.floor(removed.length * 3 / 5);
    const gold = hits.some(j => piece(j) === 'gold');
    const opened = hits.length > 0 && s.borrow.includes(i);
    const strict = opened && hits.includes(s.lastBlack);
    const moon = opened && owned.includes('moon');
    const borrow = strict || moon;
    const borrowFactor = 1 + Number(strict) + Number(moon);
    let flat = 0;
    const effects = [];
    // Each skill fires at most once for the whole move, even on a cross.
    if (hits.length && owned.length) {
      const onEdge = j => j < s.w || j >= s.board.length - s.w ||
        j % s.w === 0 || j % s.w === s.w - 1;
      const diagonal = line => Math.abs(Math.abs(line[1] - line[0]) - s.w) === 1;
      const active = {
        echo, moon, storm: s.bag.length <= 8, forge: returned > 0,
        root: hits.some(retained), slant: lines.some(diagonal),
        seal: hits.some(j => piece(j) === 'lock'), edgewise: hits.some(onEdge),
      };
      for (const id of owned) {
        if (!active[id]) continue;
        flat += bonuses[id] ?? 0;
        effects.push(id);
      }
    }
    const points = (lines.length * 100 + flat) * (gold ? 2 : 1) * borrowFactor *
      (effects.includes('storm') ? 2 : 1);
    // A black five can immediately reopen the promised white point.
    const next = s.threat;
    const adjacent = next !== null &&
      Math.abs(next % s.w - i % s.w) + Math.abs(Math.floor(next / s.w) - Math.floor(i / s.w)) === 1;
    const stops = !removed.includes(i) && (next === i || (type === 'lock' && adjacent));
    return { i, type, lines, length, removed, returned, net: returned - 1, points, gold,
      borrow, strict, borrowFactor, stops, flat, effects };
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

  function patterns(s, level) {
    const n = s.board.length;
    const canWhite = s.board.map((_, i) => legal(s, i, 'white'));
    const score = new Int32Array(n), wins = new Int16Array(n), blocks = new Int16Array(n);
    const pairs = [], triples = [], seen = new Set();
    const {attack, defend} = styles[level];
    const threats = new Uint8Array(n);
    for (const line of windows(s)) {
      let black = 0, white = 0, gold = false, noBlack = false, noWhite = false;
      const gaps = [];
      for (const i of line) {
        if (s.board[i] === 'white') white++;
        else if (s.board[i]) {
          black++;
          if (s.board[i] === 'gold') gold = true;
        } else {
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
          if (white === 3) threats[i] = 1;
        }
      }
      if (!white && !noBlack && black) {
        if (black === 4) blocks[gaps[0]] += gold && level !== 'casual' ? 2 : 1;
        else for (const i of gaps) score[i] += defend[black];
        if (level !== 'casual' && black === 3) {
          const key = gaps[0] * n + gaps[1];
          if (!seen.has(key)) { seen.add(key); pairs.push(gaps); }
        } else if (level === 'expert' && black === 2) triples.push(gaps);
      }
    }
    return {canWhite, score, wins, blocks, pairs, triples, threats};
  }

  // Assess every black reply that could produce a new pair. Working on
  // gaps instead of recursive play keeps draws, PRNG and rewards untouched.
  // Multiple pairs converging at a point signal a future fork. The next
  // white move may already be forced to answer a four elsewhere.
  function replyRisk(p, move, announced) {
    const {canWhite, triples, pairs} = p;
    const replies = [];
    for (const line of triples) {
      if (line.includes(move)) continue;
      for (let k = 0; k < 3; k++) {
        const reply = line[k], a = line[(k+1)%3], b = line[(k+2)%3];
        const r = replies[reply] ??= {targets:new Map(), value:0};
        if (r.targets.get(a)?.has(b)) continue;
        for (const [x,y] of [[a,b],[b,a]]) {
          if (!r.targets.has(x)) r.targets.set(x, new Set());
          r.targets.get(x).add(y);
        }
        r.value += !canWhite[a] || !canWhite[b] ? 90 : 14;
      }
    }
    let worst = 0;
    for (let i = 0; i < replies.length; i++) {
      const r = replies[i];
      if (!r) continue;
      let forced = -1;
      for (const [a,b] of pairs) {
        if (a === move || b === move) continue;
        if (a === i || b === i) forced = a === i ? b : a;
      }
      // After a four, only the mandatory defense can interrupt a new fork.
      for (const [x, targets] of r.targets) {
        if (x === forced || targets.has(forced)) continue;
        if (targets.size >= 2) r.value += forced >= 0 || announced ? 520 : 115;
        if (!canWhite[x] && [...targets].some(y => !canWhite[y])) r.value += 750;
      }
      worst = Math.max(worst, r.value);
    }
    return worst;
  }

  // A white clear can hand black an immediate scoring point. If several
  // wins are possible, compare what each reopens, including borrow bonuses.
  // Only use visible stones and learned skills. Never inspect black's bag.
  function exposedPoints(s, move) {
    const board = s.board.slice();
    const removed = new Set(scan(s, move, true).lines.flat());
    for (const i of removed) board[i] = null;
    const after = {...s, board};
    let risk = 0;
    for (const i of removed) {
      if (!legal(after, i)) continue;
      const {lines} = scan(after, i, false);
      if (!lines.length) continue;
      const stones = lines.flat();
      const borrow = Number(stones.includes(s.lastBlack)) + Number(s.skills?.includes('moon') ?? false);
      risk = Math.max(risk, lines.length * (1+borrow) * (stones.some(j => board[j] === 'gold') ? 2 : 1));
    }
    return risk;
  }

  function chooseWhite(s, forecastOnly) {
    const level = levels.includes(s.level) ? s.level : 'casual';
    const expert = level === 'expert';
    const p = patterns(s, level);
    const {canWhite, score, wins, blocks, pairs} = p;
    const winning = wins.some(Boolean);
    if (forecastOnly && !winning) return null;
    const choices = [], n = s.board.length;
    const degree = new Uint8Array(n);
    let best = -Infinity;
    for (let i = 0; i < n; i++) {
      if (!canWhite[i] || (winning && !wins[i])) continue;
      let value = score[i];
      if (level === 'casual') {
        value += wins[i] * (1e7 + 2400) + blocks[i] * 1e5;
      } else if (winning) {
        value += wins[i]*10000 + (s.bans[i] === 'black' ? 50000 : 0);
        if (expert) value -= exposedPoints(s, i)*100000;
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
        if (expert) {
          // Making our own four commits the next white reply. This can
          // accidentally give black two uninterrupted moves on another line.
          const announced = p.threats[i] === 1;
          if (announced && paths) value -= 6000;
          value -= replyRisk(p, i, announced);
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
      }
    }
    return pick;
  }

  function whiteMove(s) {
    // Commit to the displayed threat. A successful block skips this reply.
    const i = s.threat ?? chooseWhite(s, false);
    if (i === null || !legal(s, i, 'white')) return null;
    s.board[i] = 'white';
    const { lines } = scan(s, i, true);
    const removed = [...new Set(lines.flat())];
    for (const j of removed) s.board[j] = null;
    s.borrow = removed.slice();
    s.lastWhite = lines.length ? null : i;
    let cost = 0;
    if (lines.length && s.bag.length > 1) {
      // Protect the player's last move. Prefer an ordinary stone near the tail.
      const ordinary = s.bag.lastIndexOf('normal');
      s.bag.splice(ordinary, 1); // -1 removes the last special if no ordinary remains
      cost = 1;
    }
    return { i, lines, removed, cost };
  }

  function play(state, i, slot = 0) {
    const black = preview(state, i, slot);
    if (!black) return null;
    const s = { ...state, board: state.board.slice(), bag: state.bag.slice(),
      borrow: [], lastWhite: null, defense: null };
    s.turn++;
    s.bag.splice(slot, 1);
    s.board[i] = black.type;
    if (black.lines.length) {
      s.clears++;
      s.lines += black.lines.length;
      s.score += black.points;
      s.peak = Math.max(s.peak ?? 0, black.points);
      s.fused = false;
      s.triggers = { ...state.triggers };
      for (const id of black.effects) s.triggers[id] = (s.triggers[id] ?? 0) + 1;
      for (const j of black.lines.flat()) if (s.board[j] === 'temp') s.board[j] = 'normal';
      for (const j of black.removed) s.board[j] = null;
      // Forge changes one returned stone, never adds one. Preserve the next
      // hand when possible; a short bag puts the gold directly into play.
      const forge = black.effects.includes('forge');
      if (forge) s.bag.splice(3, 0, 'gold');
      for (let k = forge ? 1 : 0; k < black.returned; k++) s.bag.push('normal');
    }
    s.lastBlack = s.board[i] ? i : null;
    if (!s.bag.length) s.over = 'empty';
    const white = s.over ? null : whiteMove(s);
    if (!s.over && !s.board.some((_, j) => legal(s, j))) s.over = 'stuck';
    s.threat = s.over ? null : chooseWhite(s, true);
    s.reward = !s.over && !s.demo && black.lines.length > 0 &&
      (s.clears === 2 || s.clears === 4 || (milestones.includes(s.clears) && (s.skills?.length ?? 0) < 3));
    return { state: s, black, white };
  }

  function expand(s, side) {
    const oldWidth = s.w;
    if (side === 'E' || side === 'W') s.w++;
    else s.h++;
    const shift = side === 'N' ? s.w : side === 'W' ? 1 : 0;
    const remap = i => i === null ? null : shift + Math.floor(i / oldWidth) * s.w + i % oldWidth;
    for (const key of ['board', 'bans']) {
      const grid = Array(s.w * s.h).fill(null);
      s[key].forEach((v, i) => { grid[remap(i)] = v; });
      s[key] = grid;
    }
    s.lastWhite = remap(s.lastWhite);
    s.lastBlack = remap(s.lastBlack);
    s.borrow = s.borrow.map(remap);
    // Preserve an announced target, or detect a new win on the open border.
    s.threat = s.threat === null ? chooseWhite(s, true) : remap(s.threat);
  }

  function offers(s) {
    const owned = s.skills ?? [];
    if (!s.reward || s.over || s.demo || !milestones.includes(s.clears) || owned.length >= 3) return [];
    // The fixed opening teaches the same three choices on every replay.
    if (s.seed === 14793 && s.clears === 1 && !owned.length) return ['echo', 'slant', 'forge'];
    // Selection has its own random stream. Inspecting, saving or reopening
    // this prompt cannot alter white's next move or the bag.
    const draft = { rng: s.seed ^ Math.imul(s.clears, 0x9e3779b9) };
    const available = id => !owned.includes(id);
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
    return { ...s, bag, fused: true, fusions: (s.fusions ?? 0) + 1 };
  }

  function upgrade(state, kind, target) {
    if (!state.reward || state.over) return null;
    if (milestones.includes(state.clears) && !state.demo) {
      if (!offers(state).includes(kind)) return null;
      const next = { ...state, skills: [...(state.skills ?? []), kind], reward: false };
      if (state.clears === 5) next.bag = state.bag.concat(Array(4).fill('normal'));
      return next;
    }
    const s = { ...state, upgrades: [...state.upgrades, kind], reward: false };
    if (kind === 'gold') {
      s.bag = state.bag.slice();
      const i = s.bag.indexOf('normal', 3);
      if (i !== -1) {
        s.bag.splice(i, 1);
        s.bag.splice(3, 0, 'gold');
      } else {
        const inHand = s.bag.indexOf('normal');
        if (inHand === -1) return null;
        s.bag[inHand] = 'gold';
      }
    } else if (kind === 'temp' && valid(s, target) && s.board[target] === 'normal') {
      s.board = state.board.slice();
      s.board[target] = 'temp';
    } else if (kind === 'edge' && EDGES.includes(target)) {
      expand(s, target);
    } else return null;
    return s;
  }

  return Object.freeze({ create, demo, blocked, legal, threatLines, preview, play, upgrade,
    levels, milestones, skills, bonuses, offers, fuse });
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Game;
