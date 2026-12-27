'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const G=require('./engine.js');
const R=require('./realms.js');

test('the six views follow the actual stage, and endless keeps one sky',()=>{
  assert.deepEqual([undefined,0,1,2,3,4,5,6,7,18].map(R.realm),[0,0,1,2,3,4,5,5,5,5]);
});

test('gift trails reach the stock without covering the board on short phones and desktops',()=>{
  for(const [viewport,frame,stock] of [
    [320,[8,74,304],[239,18,27,24]],
    [390,[8,161,374],[292,37,34,29]],
    [1024,[34,80,603],[693,281,96,28]],
    [1280,[143,85,625],[833,298,110,32]]
  ]){
    const [x,y,size]=frame,[left,top,width,height]=stock;
    const r=R.giftBounds({left:x,top:y,right:x+size,width:size},
      {left,top,width,height,bottom:top+height},viewport);
    assert.ok(r.left>=0 && r.left+r.w<=viewport && r.top>=0);
    assert.ok(r.top+r.h<=y || r.left>=x+size);
    assert.ok(r.X>0 && r.X<r.w && r.Y>0 && r.Y<r.h);
    assert.equal(r.left+r.X,left+width/2);
    assert.equal(r.top+r.Y,top+height/2);
  }
});

test('inverse expansion puts all old intersections back in place on each edge',()=>{
  const unit=s=>100/(Math.max(s.w,s.h)+.84);
  const center=(j,n,s)=>(j-(n-1)/2)*unit(s);
  const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' ≠ '+b);
  for(const w of [7,8,9]) for(const h of [7,8,9]) for(const edge of 'NESW'){
    const across=edge==='E'||edge==='W';
    const a={w,h},b={w:w+Number(across),h:h+Number(!across)};
    const {scale,dx,dy,inset}=R.expansion(a,b,edge,unit);
    near(unit(b)*scale,unit(a));
    near(50-inset,center((across?w:h)-1,across?b.w:b.h,b));
    for(let y=0;y<h;y++) for(let x=0;x<w;x++){
      near(center(x,w,a),center(x+Number(edge==='W'),b.w,b)*scale+dx);
      near(center(y,h,a),center(y+Number(edge==='N'),b.h,b)*scale+dy);
    }
  }
});

test('display the stock that survives white and never repay an earlier gift on manual expansion',()=>{
  const a={bag:['normal']}, b={stage:5,bag:Array(3),event:{stage:4,edge:null}};
  assert.deepEqual(R.plan(a,b),{count:3,start:0,edge:null,stage:5,last:true,edgeText:''});
  const extra={stage:2,w:8,h:7,bag:Array(16),event:{stage:4,land:2,edge:'W'}};
  assert.deepEqual(R.plan(a,extra),{count:6,start:10,edge:'W',stage:2,last:false,edgeText:'向左扩盘 · 8 × 7'});
  assert.equal(R.plan(a,extra,true).count,2);
  assert.equal(R.plan(a,{...b,event:{revive:4}}).last,false);
  assert.equal(R.plan({bag:Array(2)},b).last,false);
});

test('one continuous v26 game covers both expansions, last-stone entry and the next endless supply',()=>{
  const {select,upgrade}=require('./scripts/adventure.cjs');
  let s=G.adventure(13,'plain',26);
  const notes=[];
  while(s.turn<106 && !s.over) {
    const {s:a,move:m}=select(s,true);
    const {state:b,black}=G.play(a,m.i,m.slot);
    if(b.event.stage){
      const snapshot=JSON.stringify(b);
      const p=R.plan(a,b);
      assert.equal(JSON.stringify(b),snapshot);
      assert.equal(p.start+p.count,b.bag.length);
      assert.equal(p.start,a.bag.length-1+black.returned);
      notes.push([b.turn,R.realm(p.stage),p.edge,p.start,p.count,p.last]);
    }
    s=b.reward?upgrade(b,true):b;
  }
  assert.deepEqual(notes,[
    [15,1,null,19,3,false],[35,2,'E',12,4,false],[49,3,'S',14,4,false],
    [71,4,null,12,4,false],[95,5,null,4,4,true],[106,5,null,6,4,false]
  ]);
});

test('a golden refill joins the stock once and the milestone anchor arrives last',()=>{
  const from={bag:['gold']};
  const after={stage:4,bag:Array(13),event:{stage:4,reserve:7,anchor:true}};
  const info=R.plan(from,after);
  assert.equal(info.count,12);
  assert.equal(info.start,1);
  assert.equal(info.anchor,true);
  assert.equal(R.plan(from,after,true).count,0);
  assert.equal(R.plan(from,{...after,event:{reserve:7}}).count,7);
});
