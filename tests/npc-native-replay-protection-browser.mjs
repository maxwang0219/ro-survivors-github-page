// Actual native NPC dialog. Synthetic account only; all external requests blocked.
import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../ro-survivors-frontend-2026-12-02/',import.meta.url)),origin='http://localhost/',main=fs.readFileSync(path.join(root,'build/main-B5fPZH1M.js'),'utf8');
const hook=`window.__customJewelAudit={
 async setup(kind){
  cl();Ws();Gt.hide();Es.ticker.stop();$uP0Q=true;verifiedTrainingUser='isolated-owner';
  const id='custom-jewel-audit',jobId=kind.startsWith('legacy-')?'gunslinger':'lord_knight',job=LOADOUT_JOBS.find(j=>j.id===jobId),row=RO_VERIFIED_LOADOUTS[kind==='no-plan-raid'?'lord_knight/raid/abyss_03':jobId+'/clear'];
  const hero={...OI(job.baseJob),id,name:'Isolated Custom',slot:0,job:job.baseJob,look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:1,level:99,jobLevel:100,spec:row.spec??0,secondarySpec:row.secondarySpec??2,talents:{...row.talents},stats:{...row.attributes},inventory:[],equipped:{},cards:{},starterGiven:true};hero.advancedJob=glastAdvancement(hero)?.id??jobId;
  for(const [slot,g] of Object.entries(row.gear)){
   const i={...Lh(g.id,ig(g.id,5)),uid:'fixture-'+slot,tier:4,quality:5,ilvl:72,refine:au(Ae[g.id])?10:0,cards:g.cards.slice(),jewels:g.jewels.slice(),affixes:[...g.roll.map(x=>({...x})),g.affix==='basic'?{stat:'basic',value:.2}:{stat:'skill',skill:g.affix,value:.2}]};hero.inventory.push(i);hero.equipped[slot]=i.uid;
  }
  if(kind.startsWith('spare-')){
   const old=hero.inventory.find(i=>i.uid===hero.equipped.weapon),spare={...structuredClone(old),uid:'protected-spare',refine:10};
   if(kind.includes('jewel'))spare.jewelLocked=true;if(kind.includes('card'))spare.cardLocked=true;if(kind.includes('socket'))spare.socketLocked=true;
   if(!kind.includes('compatible')&&!kind.includes('no-alternate')){if(spare.jewelLocked||spare.socketLocked)spare.jewels=old.jewels.map(()=>null);if(spare.cardLocked||spare.socketLocked)spare.cards=old.cards.map(()=>null)}
   if(kind.includes('no-alternate')){spare.jewels=old.jewels.map(()=>null);old.tier=3}
   old.refine=0;hero.inventory.push(spare);
  }
  if(kind==='current-jewel-lock'){const old=hero.inventory.find(i=>i.uid===hero.equipped.weapon);old.jewelLocked=true;old.jewels[0]='g.str.4'}
  if(kind==='undo-invalid')hero.inventory.find(i=>i.uid===hero.equipped.weapon).jewels[0]='r.venom_knife.4';
  const preset={name:'Synthetic Old Custom',equipped:Object.fromEntries(Object.entries(hero.equipped).map(([slot,uid])=>[slot,{uid,itemId:hero.inventory.find(i=>i.uid===uid).itemId}])),cards:Object.fromEntries(hero.inventory.map(i=>[i.uid,i.cards.slice()])),jewels:Object.fromEntries(hero.inventory.map(i=>[i.uid,i.jewels.slice()])),talents:{...hero.talents},spec:hero.spec,secondarySpec:hero.secondarySpec};
  let key=null,slot=null;if(kind==='wrong-color'){key='r.bowling_bash.4';slot='head_top'}if(kind==='wrong-skill'){key='r.venom_knife.4';slot='weapon'}if(kind==='valid'||kind==='undo-invalid'||kind.startsWith('no-plan')){key='g.str.4';slot='weapon'}if(kind.includes('lock')){key='r.bowling_bash.4';slot='weapon'}
  if(kind.startsWith('legacy-')){const r=skillJewels.groupsFor(hero,'r').flatMap(g=>g.entries).find(r=>skillJewels.canUse(hero,{color:'r',what:r.what,quality:4})&&!skillJewels.official.canCraft(hero,{color:'r',what:r.what,quality:4}));if(!r)throw Error('No real manual-only red recipe found for '+jobId);key='r.'+r.what+'.4';slot='weapon'}
  const jewel=na(key),item=hero.inventory.find(i=>i.uid===hero.equipped[slot]);if(!jewel||!item)throw Error('bad fixture '+kind);
  const beforeGem=item.jewels[0];preset.jewels[item.uid][0]=key;const native={color:tx(jewel.color,Ae[item.itemId].slot),skill:skillJewels.official.canUse(hero,jewel),manualSkill:skillJewels.canUse(hero,jewel),manualCraft:skillJewels.canCraft(hero,jewel),officialCraft:skillJewels.official.canCraft(hero,jewel)};
  Yo({inventory:hero.inventory,cards:{},kafra:kind==='legacy-missing'?100000:0,dust:kind==='legacy-missing'?10000:0,materials:{},unlocks:[],jewels:{[key]:kind==='legacy-missing'?0:1},customLoadouts:kind.startsWith('no-plan')?{}:{[jobId]:[preset]}});sd([hero]);await outfitStorage.flush();
  writePref('learning',false);writePref('flowSupply',false);if(!kind.startsWith('no-plan'))ds.setItem('leiji.plan.v1.'+id,JSON.stringify({stage:'prontera',skills:row.skills,focus:row.focus,deity:row.deity,raidChoice:{raid:3,pace:1}}));await os(id);Es.ticker.start();if(ce?.world3d?.whenReady)await ce.world3d.whenReady();$uP0Q=true;verifiedTrainingUser='isolated-owner';syncOwnerNpcs?.();this.id=id;return {key,slot,kind,jobId,native,beforeGem,snapshot:await this.snapshot()};
 },
 launch(){const n=ce?.npcs?.find(n=>n.id==='loadout-manager');if(!n)return false;n.onTalk();return !!document.querySelector('.lm-dialog[open]')},
 async snapshot(){await outfitStorage.flush();const h=st(this.id),a=Pt();return {equipped:h.equipped,inventory:a.inventory.map(i=>({uid:i.uid,itemId:i.itemId,cards:i.cards,jewels:i.jewels,refine:i.refine,affixes:i.affixes,locked:!!i.locked,cardLocked:!!i.cardLocked,jewelLocked:!!i.jewelLocked,gemLocked:!!i.gemLocked,socketLocked:!!i.socketLocked,owner:i.owner??null})).sort((a,b)=>a.uid.localeCompare(b.uid)),cards:a.cards,jewels:a.jewels,kafra:a.kafra,dust:a.dust,materials:a.materials,stats:h.stats,talents:h.talents};}
};`;
const patch=process.env.NPC_CUSTOM_PATCH,fixed=process.env.NPC_EXPECT_BASELINE!=='1';
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH,args:['--enable-unsafe-swiftshader','--no-sandbox']});try{
 for(const kind of (process.env.NPC_LEGACY?['legacy-owned','legacy-missing']:process.env.NPC_FRESH?['no-plan-clear','no-plan-raid']:process.env.NPC_SOCKET_LOCK?['spare-jewel-lock','spare-card-lock','spare-socket-lock','spare-jewel-lock-compatible','spare-jewel-lock-no-alternate','current-jewel-lock']:['no-plan-clear','no-plan-raid','wrong-color','wrong-skill','valid','undo-invalid','legacy-owned','legacy-missing','spare-jewel-lock','spare-card-lock','spare-socket-lock','spare-jewel-lock-compatible','spare-jewel-lock-no-alternate','current-jewel-lock'])){
  if(!fixed&&kind==='legacy-missing')continue; // baseline proof does not intentionally craft a manual-only recipe
  const ctx=await browser.newContext({locale:'zh-TW',viewport:{width:1000,height:750},serviceWorkers:'block'});try{const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
  await ctx.route('**/*',async r=>{if(!r.request().url().startsWith(origin))return r.abort();const f=decodeURIComponent(new URL(r.request().url()).pathname.slice(1))||'index.html';if(f==='build/main-B5fPZH1M.js')return r.fulfill({contentType:'application/javascript',body:main+'\n'+hook});if(patch&&f==='standalone-loadout-manager.js')return r.fulfill({path:patch,contentType:'application/javascript'});const full=path.resolve(root,f),rel=path.relative(root,full);if(rel.startsWith('..')||path.isAbsolute(rel)||!fs.existsSync(full)||!fs.statSync(full).isFile())return r.fulfill({status:404,body:''});return r.fulfill({path:full})});
  await ctx.addInitScript(()=>localStorage.setItem('ro-survivors:settings',JSON.stringify({lang:'zh-TW',muted:true})));await page.goto(origin,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__customJewelAudit&&!document.querySelector('#sp-play').disabled,undefined,{timeout:120000});
  const before=await page.evaluate(k=>window.__customJewelAudit.setup(k),kind);assert.equal(before.native.color,kind!=='wrong-color');if(kind==='wrong-skill')assert.equal(before.native.skill,false);if(kind.startsWith('legacy-')){assert.equal(before.native.manualSkill,true);assert.equal(before.native.manualCraft,true);assert.equal(before.native.officialCraft,false);assert.notEqual(before.beforeGem,before.key)}if(kind==='valid'||kind==='undo-invalid'){assert.equal(before.native.skill,true);assert.notEqual(before.beforeGem,before.key)}
  if(kind.startsWith('no-plan')){
   const result=await page.evaluate(()=>{try{return {opened:window.__customJewelAudit.launch()}}catch(e){return {error:String(e)}}});
   if(fixed){
     assert.equal(result.opened,true,JSON.stringify(result));assert.deepEqual(await page.evaluate(()=>window.__customJewelAudit.snapshot()),before.snapshot);
     const mode=kind==='no-plan-raid'?'raid':'clear';if(mode==='raid')await page.locator('.lm-dialog [data-raid-stage]').first().selectOption('abyss_03');
     await page.locator('.lm-dialog [data-act="apply-builtin"][data-job="lord_knight"][data-mode="'+mode+'"]').click();await page.locator('#lm-status.show').waitFor({timeout:30000});
     const status=await page.locator('#lm-status').innerText();assert.equal(await page.locator('#lm-status.err').count(),0,status);result.status=status.slice(0,120);
   }else{assert.match(result.error,/raidChoice/);assert.deepEqual(await page.evaluate(()=>window.__customJewelAudit.snapshot()),before.snapshot)}
   assert.deepEqual(errors,[]);console.log('NPC FRESH NO PLAN',JSON.stringify({kind,...result}));continue
  }
  await page.waitForFunction(()=>window.__customJewelAudit.launch(),undefined,{timeout:30000,polling:500});await page.locator(kind.includes('lock')?'.lm-dialog [data-act="apply-builtin"][data-job="lord_knight"][data-mode="clear"]':'.lm-dialog [data-act="apply-custom"][data-job="'+before.jobId+'"][data-slot="0"]').click();await page.locator('#lm-status.show').waitFor({timeout:30000});
  const status=await page.locator('#lm-status').innerText(),err=!!await page.locator('#lm-status.err').count(),after=await page.evaluate(()=>window.__customJewelAudit.snapshot()),mounted=after.inventory.find(i=>i.uid===after.equipped[before.slot]).jewels[0];
  if(kind.includes('lock')){
   const compatible=kind==='spare-jewel-lock-compatible',impossible=kind==='spare-jewel-lock-no-alternate'||kind==='current-jewel-lock';
   assert.equal(err,impossible||!fixed&&!compatible,status);
   assert.equal(after.equipped.weapon,compatible?'protected-spare':before.snapshot.equipped.weapon);
   const oldSpare=before.snapshot.inventory.find(i=>i.uid==='protected-spare'),newSpare=after.inventory.find(i=>i.uid==='protected-spare');
   if(oldSpare){if(oldSpare.jewels)assert.deepEqual(newSpare.jewels,oldSpare.jewels);if(!compatible)assert.deepEqual(newSpare,oldSpare)}
   if(err)assert.deepEqual(after,before.snapshot);
   const total=(a,field)=>{const counts={...a[field]};for(const item of a.inventory)for(const k of item[field]||[])if(k)counts[k]=(counts[k]??0)+1;return Object.fromEntries(Object.entries(counts).filter(([,v])=>v>0).sort())};
   assert.deepEqual(total(after,'jewels'),total(before.snapshot,'jewels'));assert.deepEqual(total(after,'cards'),total(before.snapshot,'cards'));
  }else if(fixed&&kind!=='valid'&&kind!=='undo-invalid'&&kind!=='legacy-owned'){assert.equal(err,true,status);assert.deepEqual(after,before.snapshot)}else{assert.equal(err,false,status);assert.equal(mounted,before.key);assert.equal(after.dust,before.snapshot.dust);assert.equal(after.kafra,before.snapshot.kafra);assert.equal(after.jewels[before.key]??0,0);assert.equal(after.jewels[before.beforeGem],(before.snapshot.jewels[before.beforeGem]??0)+1)}
  if(kind==='valid'||kind==='undo-invalid'){
   await page.locator('#lm-undo').click();await page.locator('#lm-status.show').waitFor({timeout:30000});
   await page.waitForFunction(()=>document.querySelector('#lm-status.err')||/已恢復/.test(document.querySelector('#lm-status')?.innerText||''),undefined,{timeout:30000});
   const restored=await page.evaluate(()=>window.__customJewelAudit.snapshot()),undoStatus=await page.locator('#lm-status').innerText(),undoErr=!!await page.locator('#lm-status.err').count();
   if(kind==='undo-invalid'&&fixed){assert.equal(undoErr,true,undoStatus);assert.deepEqual(restored,after)}
   else{assert.equal(undoErr,false,undoStatus);assert.equal(restored.inventory.find(i=>i.uid===restored.equipped.weapon).jewels[0],before.beforeGem);
    const nonzero=x=>Object.fromEntries(Object.entries(x).filter(([,n])=>n>0).sort());assert.deepEqual(nonzero(restored.jewels),nonzero(before.snapshot.jewels));assert.deepEqual(restored.inventory,before.snapshot.inventory);assert.deepEqual(restored.equipped,before.snapshot.equipped)}
   console.log('NPC CUSTOM UNDO',JSON.stringify({kind,fixed,undoErr,undoStatus:undoStatus.slice(0,150)}));
  }
  assert.deepEqual(errors,[]);console.log('CUSTOM JEWEL NATIVE',JSON.stringify({kind,fixed,native:before.native,err,mounted,unchanged:JSON.stringify(before.snapshot)===JSON.stringify(after),status:status.slice(0,150)}));
  }finally{await ctx.close()}
 }
}finally{await browser.close()}
