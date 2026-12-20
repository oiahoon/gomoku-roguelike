/* Calendar, unlocks and reproducible links are independent of the DOM.
   Only the preset goes into a challenge link, never the player's save. */
const Campaign = (() => {
  'use strict';
  const starters = Object.freeze({
    plain:  {name:'平衡', need:0, piece:'normal', description:'翻倍、封锁、永恒棋各 2 颗。起手随机来 1 颗，其余分批出现。'},
    gold:   {name:'流光', need:1, piece:'gold', description:'用 2 颗普通棋换 2 颗翻倍棋，冲击单手高分。'},
    lock:   {name:'守势', need:3, piece:'lock', description:'用 2 颗普通棋换 2 颗封锁棋，抢占关键落点。'},
    anchor: {name:'长青', need:6, piece:'anchor', description:'用 1 颗普通棋换 1 颗永恒棋，起手就能留下永久支点。'}
  });
  const names = ['松间','听泉','过涧','登峰','问月'];
  const stage = n => names[n] || '无尽 ' + (n - names.length + 1);
  const day = (now = Date.now()) => new Date(now + 8*3600000).toISOString().slice(0,10);
  const seedFor = date => Number(date.replaceAll('-',''));
  function isDay(date) {
    return typeof date === 'string' && /^20\d\d-\d\d-\d\d$/.test(date) &&
      Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10) === date;
  }
  function daily(date = day()) {
    if (!isDay(date)) throw RangeError('Invalid daily date');
    return {adventure:true, seed:seedFor(date), starter:'plain', daily:date};
  }
  function fromQuery(params) {
    const challenge = parseOpening(params);
    const n = params.get('goal');
    if (challenge && /^[1-9][0-9]{0,7}$/.test(n)) challenge.goal=Number(n);
    return challenge;
  }
  // Keep existing Pages links usable, and never publish a local or preview
  // hostname in invitations or the scorecard.
  function shareSite(origin) {
    return origin==='https://gomoku.miaowu.org'
      ? 'gomoku.miaowu.org/' : 'oiahoon.github.io/gomoku-roguelike/';
  }
  function invitation(state) {
    const goal=state.score;
    return query(state)+(Number.isSafeInteger(goal)&&goal>0&&goal<1e8?'&goal='+goal:'');
  }
  function parseOpening(params) {
    if (params.get('daily') === 'today') return daily();
    if (params.has('daily')) return isDay(params.get('daily')) && params.get('daily') <= day()
      ? daily(params.get('daily')) : null;
    const seed = params.get('seed'), level = params.get('level'), starter = params.get('starter');
    if (!/^\d{1,10}$/.test(seed) || Number(seed) > 0xffffffff) return null;
    if (params.get('mode') === 'adventure') return {adventure:true, seed:Number(seed),
      starter:Object.hasOwn(starters, starter) ? starter : 'plain'};
    return {seed:Number(seed), level:['casual','standard','expert'].includes(level) ? level : 'standard'};
  }
  function query(s) {
    if (s.daily) return '?daily=' + s.daily;
    if (s.adventure) return '?mode=adventure&seed=' + s.seed + '&starter=' + s.starter;
    return '?seed=' + s.seed + '&level=' + s.level;
  }
  function unlocked(previous, current) {
    return Object.values(starters).filter(t => t.need > previous && t.need <= current).map(t => t.name);
  }
  function recordId(s) {
    return s.daily ? 'daily.' + s.daily : s.adventure ? 'adventure' : s.level;
  }
  return Object.freeze({starters,stage,day,isDay,daily,fromQuery,query,shareSite,invitation,unlocked,recordId});
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Campaign;
