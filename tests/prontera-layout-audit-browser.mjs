import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {chromium} from 'playwright';
const root=fileURLToPath(new URL('../ro-survivors-frontend-2026-12-02/',import.meta.url)),origin='http://localhost/';
const base=fs.readFileSync(path.join(root,'build/main-B5fPZH1M.js'),'utf8');
const hook=`
window.pronteraAudit={
 async seed(owner=true){Ws();Gt.hide();$uP0Q=owner;verifiedTrainingUser=owner?'isolated-prontera-owner':null;Be.lang='zh-TW';
  const id='isolated-prontera',h={...OI('swordsman'),id,name:'城鎮測試',slot:0,job:'swordsman',look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level:35,jobLevel:20};
  io(h);await outfitStorage.flush();await os(id);return true;
 },
 ready(){return ce&&ce.map.name==='prontera_plaza'&&ce.npcs.length>=20&&!gi('loading')},
 freeze(){Es.ticker.stop();ce.keys.clear();ce.movePath=null;},
 setPlayer(x,y){ce.player.x=ce.center.x+x;ce.player.y=ce.center.y+y;ce.keys.clear();ce.movePath=null;ce.talkTo=null;ce.world3d.setView(ce.player.x,ce.player.y);ce.render()},
 rows(){return ce.npcs.map(n=>({id:n.id,name:n.name,x:n.x-ce.center.x,y:n.y-ce.center.y,walkable:ce.walk.walkable(n.x,n.y),label:{role:n.label.getAttribute('role'),pointer:getComputedStyle(n.label).pointerEvents,tab:n.label.tabIndex,rect:n.label.getBoundingClientRect().toJSON()},top:n.top,loaded:n.view.children.length>0}))},
 trace(id,x,y,{open=false}={}){
  this.setPlayer(x,y);const npc=ce.npcs.find(n=>n.id===id);if(!npc)throw Error('missing '+id);
  const talk=npc.onTalk;let invoked=0;if(!open)npc.onTalk=()=>{invoked++};
  ce.moveTo(npc.x,npc.y);const path=ce.movePath?.map(p=>[p.x-ce.center.x,p.y-ce.center.y]),target=path?.at(-1);let ticks=0;
  while(ce.movePath&&ticks++<2000)ce.tick(.05);if(!ce.movePath)ce.tick(.05);
  if(!open)npc.onTalk=talk;
  return {id,start:[x,y],target,final:[ce.player.x-ce.center.x,ce.player.y-ce.center.y],distance:Math.hypot(ce.player.x-npc.x,ce.player.y-npc.y),ticks,invoked,talkTo:ce.talkTo?.id??null,modal:document.querySelector('dialog[open]')?.id??null};
 },
 approaches(){
 const npc=ce.npcs.find(n=>n.id==='leiji'),cx=ce.center.x,cy=ce.center.y,cells=new Set();
 for(let j=0;j<ce.walk.h;j++)for(let i=0;i<ce.walk.w;i++){const x=(i+.5)*ta,y=(j+.5)*ta;if(ce.walk.walkable(x,y)&&Math.abs(x-cx)+Math.abs(y-cy)<=1152&&Math.max(Math.abs(x-cx),Math.abs(y-cy))<=1024)cells.add(j*ce.walk.w+i)}
 const start=Math.floor((cy+330)/ta)*ce.walk.w+Math.floor(cx/ta),seen=new Set([start]),todo=[start];while(todo.length){const p=todo.pop(),i=p%ce.walk.w,j=Math.floor(p/ce.walk.w);for(const [a,b] of [[i-1,j],[i+1,j],[i,j-1],[i,j+1]]){const q=b*ce.walk.w+a;if(a>=0&&a<ce.walk.w&&b>=0&&b<ce.walk.h&&cells.has(q)&&!seen.has(q)){seen.add(q);todo.push(q)}}}
 let bad=0,max=0;for(const p of seen){const x=(p%ce.walk.w+.5)*ta,y=(Math.floor(p/ce.walk.w)+.5)*ta,d=Math.hypot(x-npc.x,y-npc.y)||1,o=Math.min(d,npc.approachDistance??T0*.6),[u,v]=ce.walk.nearestWalkable(...ce.inPlaza(npc.x+(x-npc.x)*o/d,npc.y+(y-npc.y)*o/d));const dist=Math.hypot(u-npc.x,v-npc.y);max=Math.max(max,dist);if(dist>=T0||Math.abs(u-cx)+Math.abs(v-cy)>1152.001)bad++}
 return {reachable:seen.size,total:cells.size,bad,max,approach:npc.approachDistance};
 },
 advance(){let ticks=0;while(ce.movePath&&ticks++<2000)ce.tick(.05);if(!ce.movePath)ce.tick(.05);return {ticks,talkTo:ce.talkTo?.id??null,modal:document.querySelector('dialog[open]')?.id??null}},
 saveSnapshot(){return [outfitStorage.getItem(saveKey(Ir)),outfitStorage.getItem(saveKey(Cw))]},
 render(){ce.render()},
 clicked(){return ce.talkTo?.id??null},
 close(){for(const d of document.querySelectorAll('dialog[open]'))d.close();ve('npc-dialog')},
};`;
let browser;try{
 const pageErrors=[];browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{}),args:['--enable-unsafe-swiftshader']});
 const ctx=await browser.newContext({locale:'zh-TW',viewport:{width:1280,height:900},serviceWorkers:'block',hasTouch:true});
 await ctx.route('**/*',r=>{if(!r.request().url().startsWith(origin))return r.abort();const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||'index.html';if(f==='build/main-B5fPZH1M.js')return r.fulfill({contentType:'application/javascript',body:base+hook});if(f==='cloud-save-config.json')return r.fulfill({json:{}});const full=path.resolve(root,f);if(!full.startsWith(root)||!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:''});return r.fulfill({path:full})});
 await ctx.addInitScript(()=>localStorage.setItem('ro-survivors:settings',JSON.stringify({lang:'zh-TW',muted:true})));
 const page=await ctx.newPage();page.on('pageerror',e=>{pageErrors.push(e.message);console.log('PAGE_ERROR',e.message)});
 await page.goto(origin,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.pronteraAudit&&!document.querySelector('#sp-play').disabled,null,{timeout:180000});
 await page.evaluate(()=>pronteraAudit.seed());await page.waitForFunction(()=>pronteraAudit.ready()&&pronteraAudit.rows().some(n=>n.id==='leiji'),null,{timeout:180000});await page.evaluate(()=>pronteraAudit.freeze());
 const rows=await page.evaluate(()=>pronteraAudit.rows());console.log('NPC_ROWS',JSON.stringify(rows));
 for(const id of ['local-mvp','loadout-manager','presets','postman','smith','jeweler','battle-analyst','adventure-center','card-gacha','leiji','event'])assert.ok(rows.some(n=>n.id===id&&n.walkable&&n.loaded),id);
 const initialSave=await page.evaluate(()=>pronteraAudit.saveSnapshot());
 const routeModel=await page.evaluate(()=>pronteraAudit.approaches());console.log('ALL_ORIGINS',JSON.stringify(routeModel));assert.equal(routeModel.reachable,2279);assert.equal(routeModel.bad,0);assert.equal(routeModel.approach,64);
 const trace=await page.evaluate(()=>pronteraAudit.trace('leiji',272,48));console.log('LEIJI_FIXED',JSON.stringify(trace));assert.equal(trace.invoked,1);assert.ok(trace.distance<170);
 const gacha=await page.evaluate(()=>pronteraAudit.trace('card-gacha',0,330));console.log('GACHA',JSON.stringify(gacha));assert.equal(gacha.invoked,1);
 for(const id of ['local-mvp','loadout-manager','presets','postman','battle-analyst','adventure-center','leiji']){
   const n=rows.find(n=>n.id===id);assert.equal(n.label.role,'button',id);assert.equal(n.label.pointer,'auto',id);assert.equal(n.label.tab,0,id);
 }
 for(const id of ['vendor','smith','jeweler','stylist','captain','chronicle'])assert.equal(rows.find(n=>n.id===id).label.role,null,id);
 await page.evaluate(()=>pronteraAudit.setPlayer(272,48));
 await page.locator('[data-town-service="leiji"]').click();assert.equal(await page.evaluate(()=>pronteraAudit.clicked()),'leiji');
 await page.evaluate(()=>pronteraAudit.advance());await page.waitForFunction(()=>!!document.getElementById('leiji-plan')||!!document.querySelector('dialog[open]'));
 await page.evaluate(()=>pronteraAudit.close());
 await page.evaluate(()=>pronteraAudit.setPlayer(0,550));await page.screenshot({path:'../outputs/prontera-layout-desktop-fixed.png'});
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>pronteraAudit.setPlayer(-310,540));
 await page.locator('[data-town-service="local-mvp"]').tap();assert.equal(await page.evaluate(()=>pronteraAudit.clicked()),'local-mvp');
 await page.evaluate(()=>pronteraAudit.advance());await page.waitForFunction(()=>!!document.querySelector('dialog[open]')||!document.querySelector('#npc-dialog').classList.contains('hidden'));
 await page.evaluate(()=>pronteraAudit.close());await page.evaluate(()=>pronteraAudit.setPlayer(0,550));await page.screenshot({path:'../outputs/prontera-layout-mobile-fixed.png'});
 const mobile=await page.evaluate(()=>pronteraAudit.rows());console.log('MOBILE_LABELS',JSON.stringify(mobile.filter(n=>['local-mvp','loadout-manager','card-gacha','leiji','battle-analyst','adventure-center'].includes(n.id))));
 assert.deepEqual(await page.evaluate(()=>pronteraAudit.saveSnapshot()),initialSave,'town interactions do not change the roster or inventory');assert.deepEqual(pageErrors,[]);console.log('PAGE_ERRORS',pageErrors);
}finally{await browser?.close()}
