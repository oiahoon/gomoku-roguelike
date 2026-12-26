'use strict';
// Run against a local static server with Playwright available to Node.
// Each viewport gets an isolated context. No data is sent to the leaderboard.
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const G = require('../engine.js');
const site = new URL(process.argv[2] || 'http://127.0.0.1:8000/');

function journey() {
  const history=[G.adventure(24,'plain',24)];
  for(const [line,reward] of [
    ['D3 E3 D4 D5 D2 D1','echo'],['D2 C1 F4 F2 F3 F6 F5','gold'],
    ['G5 E2 F4','heal'],['D2 C2 B2','gold'],['D3 F3','greed'],['D7 D5 D6']
  ]) {
    for(const point of line.split(' ')) {
      const s=history.at(-1), i=point.charCodeAt(0)-65+(Number(point.slice(1))-1)*s.w;
      history.push(G.play(s,i).state);
    }
    if(reward) history.push(G.upgrade(history.pop(),reward));
  }
  return history;
}

async function check(browser,width,height,boardWidth) {
  const touch=!!boardWidth;
  const page=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,reducedMotion:'reduce'});
  const errors=[];
  page.setDefaultTimeout(6000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>new URL(route.request().url()).origin===site.origin?
    route.continue():route.fulfill({json:{leaders:[]},headers:{'access-control-allow-origin':'*'}}));
  const state=()=>page.evaluate(()=>JSON.parse(window.render_game_to_text()));
  const measure=()=>page.evaluate(()=>{
    const rect=selector=>document.querySelector(selector).getBoundingClientRect();
    return {board:rect('#frame').width,top:rect('#frame').top,hand:rect('#hand').top,
      width:document.body.scrollWidth,height:document.body.scrollHeight};
  });
  const tap=selector=>page.locator(selector).tap();
  const history=journey();
  const load=async n=>{
    await page.evaluate(data=>localStorage.setItem('yijing.v1.history',JSON.stringify(data)),history.slice(0,n));
    await page.reload();
    assert.equal((await state()).turn,String(n));
  };
  await page.addInitScript(()=>localStorage.setItem('yijing.v1.mute','true'));
  await page.goto(site.href);
  const loaded=await page.evaluate(async()=>{
    const assets=[...document.querySelectorAll('link[rel=preload][as=image]')];
    return Promise.all(assets.map(async link=>{
      const image=new Image();
      image.src=link.href;
      await image.decode();
      return new URL(link.href).pathname.split('/').pop();
    }));
  });
  for(const texture of ['obsidian.webp','ivory.webp','kaya.webp']) assert(loaded.includes(texture));
  const initial=await measure();
  assert(initial.width<=width && initial.height<=height);
  if(touch)assert.equal(initial.board,boardWidth);
  await load(21);
  assert.match((await state()).info,/传势.*250\s*连击.*75/);
  if(touch)assert.deepEqual(await measure(),initial);
  await load(25);
  for(const piece of ['gold','lock','anchor']){
    const symbol=page.locator('#board .stone.'+piece+' svg').first();
    assert(await symbol.isVisible());
  }
  if(touch) {
    assert.deepEqual(await measure(),initial);
    await tap('#runSummary');
    await tap('[data-act=log]');
    assert.equal((await state()).dialog,'对局手记');
    await tap('#close');
    await tap('#menu');
    await tap('[data-act=rules]');
    await tap('#confirmMove');
    await tap('#close');
    await tap('[data-i="24"]');
    assert.match((await state()).phase,/发动.*1,800.*余 14/);
    assert.match((await state()).info,/保留.*600.*余 15/);
    assert.equal(await page.locator('#board.aiming .win-line').count(),5);
    assert.equal(await page.locator('#rays .win-ray').count(),1);
    await tap('#greedToggle');
    assert.match((await state()).phase,/保留.*600.*余 15/);
    await tap('[data-i="24"]');
    await page.waitForFunction(()=>!JSON.parse(window.render_game_to_text()).busy);
    assert.equal(await page.locator('.win-line,.aiming,.win-ray').count(),0);
    assert.equal((await state()).stock,'15');
    assert.equal((await state()).score,'4,765');
    assert.deepEqual(await measure(),initial);
    await tap('#undo');
    assert.equal((await state()).score,'4,165');
  } else {
    await page.locator('[data-i="24"]').hover();
    assert.match((await state()).phase,/发动.*1,800.*余 14/);
    assert.equal((await measure()).height,height);
  }
  assert.deepEqual(errors,[]);
  console.log(width+' × '+height+' passed');
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||undefined});
  try {
    for(const viewport of [[320,568,304],[375,667,359],[390,844,374],[844,390,358],[1280,800],[1366,768]])
      await check(browser,...viewport);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
