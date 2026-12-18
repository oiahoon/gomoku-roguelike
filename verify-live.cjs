// Read only. Compare both public distributions with this release and check
// the four list endpoints as a fresh guest. Never log rows or identifiers.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {day}=require('./campaign.js'), {ordinary,week}=require('./standings.js');
const source=fs.readFileSync('rank.js','utf8');
const key=source.match(/const apikey = '([^']+)'/)[1];
const url=source.match(/const url = '([^']+)'/)[1];
const now=day(), token=randomBytes(32).toString('hex');
async function assets(host) {
  for (const path of ['index.html','seal.svg','mountains.webp',...fs.readFileSync('index.html','utf8').matchAll(/(?:href|src)="([a-z.-]+\.(?:css|js))\?v=1\.25\.0"/g)].map(x=>typeof x==='string'?x:x[1])) {
    const res=await fetch(host+path+'?v=1.25.0',{signal:AbortSignal.timeout(10000)});
    assert(res.ok && Buffer.from(await res.arrayBuffer()).equals(fs.readFileSync(path)),'asset mismatch '+host+path+' '+res.status);
  }
  console.log('47 production assets verified',host);
}
async function list(origin,board) {
  const res=await fetch(url,{method:'POST',headers:{apikey:key,origin,'Content-Type':'application/json'},
    body:JSON.stringify({op:'list',board,token}),signal:AbortSignal.timeout(15000)});
  assert(res.ok,'list failed '+board+' '+res.status);
  assert.equal(res.headers.get('access-control-allow-origin'),origin);
  const data=await res.json();
  assert.equal(data.board,board);
  assert(data.mine===null && Array.isArray(data.leaders) && Number.isInteger(data.count));
  assert(!JSON.stringify(data).includes(token));
  if(board.startsWith('week:')) {
    for(const row of data.leaders) {
      assert(!('dates' in row || 'player' in row || 'played' in row));
      assert.equal(row.used,Math.min(row.days,3));
    }
  }
  console.log('list verified',origin,board,data.count);
}
(async()=>{
  const jobs=[];
  for(const host of ['https://gomoku.miaowu.org/','https://oiahoon.github.io/gomoku-roguelike/']) {
    jobs.push(assets(host));
    for(const board of [ordinary(now),'journey',now,week(now)]) jobs.push(list(new URL(host).origin,board));
  }
  const results=await Promise.allSettled(jobs);
  for (const result of results) if(result.status==='rejected') {
    console.error(result.reason.message);
    process.exitCode=1;
  }
})();
