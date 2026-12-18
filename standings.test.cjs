'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {ordinary,shift,estimate,gain,cache}=require('./standings.js');
const {day}=require('./campaign.js');
const line=(rank,score,turn=40)=>({rank,score,turn});
const board=(n=4)=>({board:'day:2026-12-18',count:n,mine:null,
  leaders:Array.from({length:Math.min(n,30)},(_,i)=>line(i+1,5000-100*i))});
const game=(score,turn=41)=>({score,turn});

test('Beijing dates roll independently of the local timezone at month and year boundaries',()=>{
  assert.equal(ordinary(day(Date.parse('2026-12-31T15:59:59Z'))),'day:2026-12-31');
  assert.equal(ordinary(day(Date.parse('2026-12-31T16:00:00Z'))),'day:2027-01-01');
  assert.equal(shift('2027-01-01',-1),'2026-12-31');
  assert.equal(shift('2028-03-01',-1),'2028-02-29');
});

test('empty, unplayed and unavailable boards never show invented places',()=>{
  assert.equal(estimate(game(5100),board(0)),null);
  assert.equal(estimate(game(0),board()),null);
  assert.equal(estimate(game(5100),null),null);
});

test('estimates use fewer turns then prior arrival, measure gaps without adding a point',()=>{
  const b=board();
  assert.equal(estimate(game(4900,39),b).rank,2);
  assert.equal(estimate(game(4900,40),b).rank,3);
  assert.equal(estimate(game(4900,41),b).next,0);
  assert.deepEqual(estimate(game(4625),b),{rank:5,retained:false,passed:0,next:75,top3:175,cutoff:null});
});

test('estimate replaces own row and retains a higher score from the same board',()=>{
  const b=board();
  b.mine=b.leaders[2]; b.ahead=b.leaders[1];
  assert.equal(estimate(game(4950),b).passed,1);
  assert.equal(estimate(game(4850),b).rank,3);
  assert.equal(estimate(game(4850),b).next,50);
  assert.equal(estimate(game(4750),b).retained,true);
  assert.equal(estimate(game(4800,39),b).retained,false);
  assert.equal(estimate(game(4900,40),b).passed,0);
});

test('no exact estimate outside a partial 30-player listing, except for a known personal rank',()=>{
  const b=board(66);
  const result=estimate(game(2025),b);
  assert.equal(result.rank,null);
  assert.equal(result.cutoff,75);
  assert.equal(result.top3,2775);
  assert.equal(estimate(game(2150),b).rank,30);
  b.mine=line(37,1900);b.ahead=line(36,1925);
  assert.equal(estimate(game(1850),b).rank,37);
  assert.equal(estimate(game(1850),b).next,75);
  assert.equal(estimate(game(2025),b).rank,null);
  b.mine=line(31,2000);
  assert.equal(estimate(game(2025),b).rank,31);
});

test('count includes the player after posting and excludes them before posting',()=>{
  const before=board(2);
  assert.equal(estimate(game(5500),before).passed,2);
  const result={...board(3),mine:line(1,5500),changed:true};
  assert.equal(gain(result),2);
  assert.equal(gain({...result,count:1}),0);
  assert.equal(gain({...result,previousRank:2}),1);
  assert.equal(gain({...result,changed:false}),0);
});

test('simultaneous reads share a snapshot and the cache expires per board',async()=>{
  let calls=0,clock=0;
  const c=cache(async id=>{calls++;return {...board(),board:id}},()=>clock);
  await Promise.all([c.read('journey'),c.read('journey',true)]);
  await c.read('journey');assert.equal(calls,1);
  await c.read('2026-12-18');assert.equal(calls,2);
  clock=60000;await c.read('journey');assert.equal(calls,3);
  await c.read('journey',true);assert.equal(calls,4);
});

test('slow reads cannot replace a confirmed submission or withdrawal',async()=>{
  let done;
  const c=cache(()=>new Promise(resolve=>{done=resolve}));
  const b=board(),reading=c.read(b.board);
  await Promise.resolve();
  const posted={...b,mine:line(1,5500)};
  c.remember(posted);done(b);
  assert.equal(await reading,posted);
  const stale=c.read(b.board,true);
  await Promise.resolve();
  c.remember(b);done(posted);
  assert.equal(await stale,b);
  assert.equal(c.get(b.board).mine,null);
});

test('network errors remain distinguishable from a real empty board and can be retried',async()=>{
  let fails=true;
  const c=cache(async()=>{if(fails) throw Error('offline');return board(0)});
  await assert.rejects(c.read(board().board),/offline/);
  assert.equal(c.get(board().board),undefined);
  fails=false;
  assert.equal((await c.read(board().board)).count,0);
});

test('weekly boards start on Monday in Beijing and cross the calendar year',()=>{
  const {monday,week}=require('./standings.js');
  assert.equal(monday('2026-12-20'),'2026-12-14');
  assert.equal(week('2026-12-21'),'week:2026-12-21');
  assert.equal(week('2027-01-03'),'week:2026-12-28');
  assert.equal(week(day(Date.parse('2026-12-20T15:59:59Z'))),'week:2026-12-14');
  assert.equal(week(day(Date.parse('2026-12-20T16:00:00Z'))),'week:2026-12-21');
});
test('the weekly calendar separates scored, played, future and absent days',()=>{
  const {calendar}=require('./standings.js');
  const dates=['2026-12-14','2026-12-15','2026-12-16'];
  const days=calendar(dates[0],'2026-12-18',{dates,played:[...dates,'2026-12-17']});
  assert.equal(days.length,7);
  assert.deepEqual(days.filter(d=>d.used).map(d=>d.date),dates);
  assert.deepEqual(days[3],{date:'2026-12-17',played:true,used:false,future:false});
  assert.equal(days[4].played,false);
  assert.equal(days[5].future,true);
  assert(!calendar(dates[0],'2026-12-18',null).some(d=>d.used || d.played));
});
