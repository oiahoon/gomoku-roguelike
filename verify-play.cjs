const headless=require('@sparticuz/chromium'), fs=require('node:fs');
const server=require('node:http').createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
  if(!/^[a-z.-]+\.(js|html|css|svg|webp)$/.test(path)||!fs.existsSync(path))return res.writeHead(404).end();
  res.writeHead(200,{'content-type':({'js':'text/javascript','html':'text/html','css':'text/css','svg':'image/svg+xml','webp':'image/webp'})[path.split('.').at(-1)]+'; charset=utf-8'}).end(fs.readFileSync(path));
}).listen(8181,'127.0.0.1');
const { chromium }=require('playwright-core'), assert=require('node:assert/strict');
const G=require('./engine.js'),R=require('./replay.js'),P=require('./paths.js'),UI=require('./paths-ui.js');
const url='http://127.0.0.1:8181/', issues=[];
const fixtures={};let s=G.adventure(676,'anchor');let hist=[s];
for(const t of UI.example.split('.').at(-1).match(/../g)){
  if(s.reward) fixtures[t]=hist.slice();
  s=R.step(s,parseInt(t,36));
  if(R.isReward(parseInt(t,36))) hist[hist.length-1]=s; else hist.push(s);
}
let extra=1;
do{s={...G.adventure(extra++),clears:5,reward:true,turn:21,skills:['root','spring']}}while(!P.legend(s));
fixtures.legend=[s];
(async()=>{
for(const mobile of [false,true]){
const browser=await chromium.launch({executablePath:await headless.executablePath(),args:['--disable-gpu','--no-sandbox','--disable-dev-shm-usage','--disable-software-rasterizer']});
try {
  const ctx=await browser.newContext({viewport:mobile?{width:375,height:812}:{width:1420,height:970},hasTouch:mobile,isMobile:mobile,reducedMotion:mobile?'reduce':'no-preference'});
  await ctx.route('**/*',r=>r.request().url().startsWith(url)?r.continue():!r.request().url().includes('/functions/v1/ranking')?r.abort():r.fulfill({headers:{'access-control-allow-origin':'*'},json:{board:r.request().postDataJSON().board,count:0,leaders:[],mine:null}}));
  const page=await ctx.newPage(), $=x=>page.locator(x).first(), click=x=>mobile?$(x).tap():$(x).click(), body=()=>page.locator('body').innerText();
  page.setDefaultTimeout(12500);
  if(mobile) await page.addInitScript(()=>localStorage.setItem('yijing.v1.mute','true'));
  page.on('pageerror',x=>{console.error(x);issues.push(x.message)});
  page.on('console',m=>{if(m.type()==='error') console.log('error',m.text())});
  const shot=async n=>{const overflow=await page.evaluate(()=>[document.documentElement.scrollWidth,window.innerWidth,document.querySelector('#dialog').scrollWidth,document.querySelector('#dialog').clientWidth]);if(overflow[0]>page.viewportSize().width+1 || overflow[0]>overflow[1] || overflow[2]>overflow[3]+1)issues.push([n,overflow]);console.log('view',mobile?'375':'1420',n,overflow.join('/'))};
  const get=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('yijing.v1.history')).at(-1));
  try{
    await page.goto(url+'?tutorial=harmony');
    assert.equal(await $('#version').textContent(),'v1.25.0');
    const original=await get();await shot(1);
    assert.equal(await $('[data-slot="1"]').getAttribute('aria-pressed'),'true');
    await click('[data-i="40"]');
    await page.waitForFunction(()=>document.querySelector('#turn').textContent==='18'&&!document.querySelector('[data-slot="0"]').disabled);
    await shot(2);
    await click('[data-i="8"]');if(!mobile){await page.waitForTimeout(1290);await shot(3)}
    await $('#dialog[open]').waitFor({timeout:18000});await shot(4);
    assert.match(await $('#dialog').innerText(),/试炼成功 · 山海同鸣/);
    assert.match(await $('#dialog').innerText(),/3,680/);
    await click('[data-act=back]');assert.deepEqual(await get(),original);
    await page.goto(url+'?updates=1');await shot(5);
    await click('[data-act=watch]');
    await page.waitForFunction(()=>document.querySelector('#watch').textContent.includes('再次播放'),null,{timeout:18000});
    console.log('gallery',await $('#sceneNote').textContent());
    assert.equal(await $('#stock').textContent(),'7');await shot(6);
    if(mobile){
      for (const width of [320,360,390,430,375]){
        await page.setViewportSize({width,height:812});
        await page.waitForTimeout(130);
        await shot('highlight'+width);
        const arena=await $('#arena').boundingBox(), theater=await $('#theater').boundingBox();
        console.log('bounds',width,arena.x,arena.width,theater.y-arena.y-arena.height);
        assert(arena.x>=0 && arena.x+arena.width<=width && theater.y>=arena.y+arena.height-1);
      }
    }
    await click('#leaveShow');await $('#dialog[open]').waitFor();
    assert.deepEqual(await get(),original);
    for(const [id,action,target] of [['a0','inscribe',24],['g4','risk'],['cp','mine',40],['cp','well',40],['legend','legend']]){
      console.log({mobile,action});
      const start=fixtures[id].at(-1);
      await page.evaluate(st=>localStorage.setItem('yijing.v1.history',JSON.stringify(st)),fixtures[id]);await page.goto(url);
      await $('#dialog[open]').waitFor();await shot(action);
      if(action==='risk'){
        assert(!await $('#takeRisk').isChecked());await click('#takeRisk');await click('[data-act="'+G.offers(start)[1]+'"]');
      }else{
        await click('[data-act="'+action+'"]');
        if(target!=null){
          await shot(action+'choice');
          assert(await $('.choose').isVisible());
          await click('#undo');
          await click('[data-act="'+action+'"]');
          await click('[data-i="'+target+'"]');
        }
      }
      const after=await get();assert.equal(after.path.last.kind,action);
      if(action==='risk')assert.equal(after.bag.length,start.bag.length-1);
      await page.reload();assert.deepEqual((await get()).path,after.path);
      if(action==='inscribe')assert(await $('.dragon-mark').isVisible());
      if(action==='legend')assert(await $('#inscriptions .relic').isVisible());
      await shot(action+'done');
      await click('#build');await $('#dialog[open]').waitFor();await shot(action+'stats');
    }
  }catch(e){console.error(e.message);console.log((await body()).slice(0,550));await shot('err');throw e}
  }finally{await browser.close()}
}
assert.deepEqual(issues,[]);console.log('PASS desktop and touch');
server.close();
})().catch(e=>{console.error(e);process.exit(1)})
