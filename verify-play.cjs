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
for(const mobile of [true]){
const browser=await chromium.launch({executablePath:await headless.executablePath(),args:['--disable-gpu','--no-sandbox','--disable-dev-shm-usage','--disable-software-rasterizer']});
try {
  const ctx=await browser.newContext({viewport:mobile?{width:375,height:812}:{width:1420,height:970},hasTouch:mobile,isMobile:mobile,reducedMotion:mobile?'reduce':'no-preference'});
  await ctx.route('**/*',r=>r.request().url().startsWith(url)?r.continue():!r.request().url().includes('/functions/v1/ranking')?r.abort():r.fulfill({headers:{'access-control-allow-origin':'*'},json:{board:r.request().postDataJSON().board,count:0,leaders:[],mine:null}}));
  const page=await ctx.newPage(), $=x=>page.locator(x).first(), click=x=>mobile?$(x).tap():$(x).click(), body=()=>page.locator('body').innerText();
  page.setDefaultTimeout(12500);
  await page.addInitScript(()=>localStorage.setItem('yijing.v1.mute','true'));
  page.on('pageerror',x=>{console.error(x);issues.push(x.message)});
  try{
    await page.goto(url+'?updates=1');
    await click('[data-act=watch]');
    await page.waitForFunction(()=>document.querySelector('#watch').textContent.includes('再次播放'),null,{timeout:12500});
    for (const width of [375,320,390,430]){
      await page.setViewportSize({width,height:812});
      await page.waitForTimeout(160);
      console.log('bounds',width,await page.evaluate(()=>[innerWidth,document.documentElement.scrollWidth,Array.from(document.querySelectorAll('body *:not(svg *)')).map(el=>{const b=el.getBoundingClientRect();return [el.id||el.className||el.nodeName,Math.round(b.x),Math.round(b.width),Math.round(b.right)]}).filter(a=>a[3]>screen.width||a[1]<-1).slice(0,10),['main','header','#theater','#arena','#build','#sceneNote','.numbers','.bloom-card'].map(k=>{let e=document.querySelector(k),b=e.getBoundingClientRect();return [k,Math.round(b.x),Math.round(b.width),e.scrollWidth]})]));
    }
  }catch(e){console.error(e.message);console.log((await body()).slice(0,550));throw e}
  }finally{await browser.close()}
}
assert.deepEqual(issues,[]);console.log('PASS desktop and touch');
server.close();
})().catch(e=>{console.error(e);process.exit(1)})
