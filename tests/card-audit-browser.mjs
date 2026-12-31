import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';import fs from 'node:fs';import assert from 'node:assert/strict';
const repo=fileURLToPath(new URL('../',import.meta.url));
const server=spawn('python3',['serve_local.py','--no-browser','--port','0'],{cwd:repo});
const url=await new Promise((resolve,reject)=>{let b='';let timer=setTimeout(()=>reject(Error('server timeout')),15000);server.stdout.on('data',d=>{b+=d;const m=b.match(/http:\/\/127\.0\.0\.1:\d+\//);if(m){clearTimeout(timer);resolve(m[0])}});server.once('error',reject);server.once('exit',c=>{if(c)reject(Error('server exit '+c))})});
let browser;
try{
 const lambda=process.env.RO_LAMBDA_CHROMIUM?(await import(process.env.RO_LAMBDA_CHROMIUM)).default:null,chrome=process.env.CHROME_PATH;
 browser=await chromium.launch({headless:true,...(lambda?{executablePath:await lambda.executablePath(),args:[...lambda.args,'--enable-unsafe-swiftshader']}:chrome?{executablePath:chrome,args:['--enable-unsafe-swiftshader']}:{args:['--enable-unsafe-swiftshader']})});
 const context=await browser.newContext({viewport:{width:1280,height:900},locale:'zh-TW',serviceWorkers:'block'}),page=await context.newPage();
 await context.route('**/*',r=>r.request().url().startsWith(url)?r.continue():r.abort());
 page.on('pageerror',e=>console.error('page error',e.message));page.on('console',m=>{if(m.text().startsWith('AUDIT '))console.log(m.text())});
 const root=repo+'ro-survivors-frontend-2026-12-02/';
 const main=fs.readFileSync(root+'build/main-B5fPZH1M.js','utf8');
 await page.route('**/build/main-B5fPZH1M.js',r=>r.fulfill({contentType:'text/javascript',body:main+'\nwindow.__cardAudit={OI,Lh,ig,ub,K5,Ae,Zt,we,It,ao,Mv,PE,ob,specializationLimit,activeAdvancedTalents,advancedTalentIdsFor,glastAdvancement,flowSkills,skillJewels,jt,wn,Wm,pt,Es,yg,We,jr};'}));
 let manager=fs.readFileSync(root+'standalone-loadout-manager.js','utf8');
 manager=manager.replace('  let best=score();','  let best=score();if(ctx.auditRecord)ctx.auditRecord.before={score:best,stats:latestCardStats,life:latestCardLife};');
 const end='  return requireOsiris(ctx)?fixedOsirisCards(cards):cards;';
 assert.ok(manager.includes(end));
 manager=manager.replace(end,'  if(ctx.auditRecord){const v=score();ctx.auditRecord.after={score:v,stats:latestCardStats,life:latestCardLife}}\n'+end)+'\nexport {planCards,auditedCardEffects,effectSignature};';
 await page.route('**/standalone-loadout-manager.js',r=>r.fulfill({contentType:'text/javascript',body:manager}));
 await page.goto(url,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.__cardAudit&&!document.querySelector('#sp-play').disabled,undefined,{timeout:120000});
 const html=fs.readFileSync(root+'builds.html','utf8'),jobs=JSON.parse(html.match(/const JOBS = (.*?);\n/)[1]),raids=JSON.parse(html.match(/const RAID_BUILDS = (.*?);\n/)[1]);
 const statsFor=st=>st?.example?.lv99??Object.fromEntries([...st.lv99.matchAll(/(STR|AGI|VIT|INT|DEX|LUK) (\d+)/g)].map(x=>[x[1].toLowerCase(),Number(x[2])]));
 const examples=Object.fromEntries(jobs.map(j=>[j.id,{clear:statsFor(j.clear.stats),boss:statsFor(j.boss.stats),abyss_03:statsFor(raids.abyss_03.jobs[j.id].stats),abbey_03:statsFor(raids.abbey_03.jobs[j.id].stats)}]));
 const upstream=Object.keys(JSON.parse(fs.readFileSync(root+'standalone-guild-war-cards.json','utf8')).cards).map(Number);
 const result=await page.evaluate(async({examples,upstream})=>{
  const t=window.__cardAudit;t.Es.ticker.stop();
  const {LOADOUT_JOBS}=await import('/standalone-loadout-data.js');
  const {planCards,planTalents,raidVariant,stageBuild,waveAttributes,recommendedJewelsForSlot,slotSkills,auditedCardEffects,effectSignature}=await import('/standalone-loadout-manager.js');
  const upstreamSet=new Set(upstream),registry=Object.values(t.Zt);
  const {indexCardUpdates,copyClearRaidAccessories}=await import('/standalone-loadout-manager.js');
  const scan=indexCardUpdates(t.Zt);
  const special=registry.filter(c=>c.bonuses?.some(b=>b.group.id>=62&&b.group.id<=71));
  if(special.length!==10)throw Error("Unexpected special effect count "+special.length);
  for(const card of special){
    if(!scan.review.includes(card.id))throw Error('Unmeasured effect not held for review '+card.id);
    if([...scan.profiles.values()].some(p=>Object.values(p).flat().includes(card.id)))throw Error('Unmeasured effect recommended '+card.id);
  }
  for(const id of upstreamSet)if(auditedCardEffects[id]!==effectSignature(t.Zt[id]))throw Error("Signature mismatch "+id);
  if(Object.keys(auditedCardEffects).length!==219||auditedCardEffects[94147]||auditedCardEffects[94148])throw Error("Bad ordinary pool");
  const cardInfo=Object.fromEntries(registry.map(x=>[x.id,{id:x.id,compound:x.compound,name:t.jt(x.id),effects:t.wn(x.bonuses).join(' · '),groups:x.bonuses.map(b=>[b.group.id,b.group.value]),unique:!!x.uniquePerCharacter,upstream:upstreamSet.has(x.id)}]));
  const output=[];
  const scenarios=[['clear','ice_dun03'],['raid','abyss_03'],['raid','abbey_03'],['boss','world_boss']];
  for(const original of LOADOUT_JOBS)for(const [mode,stage] of scenarios)for(const dual of original.id==='assassin_cross'&&mode==='raid'?[false,true]:[false]){
    const j=dual?raidVariant(original,1):original;
    const source=mode==='raid'?stageBuild(j,mode,stage).modes.raid:j.modes[mode];
    // Supply the same four accessory cards as the live raid preset.
    const spec={...source,cards:copyClearRaidAccessories(j,mode,structuredClone(source.cards))};
    const c={...t.OI(j.baseJob),id:'all-card-audit-'+j.id+'-'+mode+'-'+stage+(dual?'-dual':''),job:j.baseJob,look:{gender:j.gender||'m',hair:1,hairColor:0,cloth:0},level:99,jobLevel:100,talents:{},stats:structuredClone(examples[j.id][dual?'clear':mode==='raid'?stage:mode]),inventory:[],cards:{},equipped:{}};
    c.advancedJob=t.glastAdvancement(c)?.id;
    const ctx={talentsRegistry:t.It,lineage:t.ao,talentSelection:t.Mv,validateTalents:t.PE,canRankTalent:t.ob,specializationLimit:t.specializationLimit,activeAdvancedTalents:t.activeAdvancedTalents,advancedTalentIdsFor:t.advancedTalentIdsFor,flowSkills:t.flowSkills,isOwner:true,makeOwnerItem:()=>{},stats:t.K5,cardsRegistry:t.Zt,itemsRegistry:t.Ae,skillRegistry:t.we,skillJewels:t.skillJewels,jewelHoles:t.ub,stageCatalog:t.We,mobTraits:t.jr,flowStage:stage,raidTier:mode==='raid'?3:undefined,scoringParty:mode==='raid'?{enabled:true,count:5,members:spec.squad?.members||[{role:'tank'},{role:'heal'},{role:'strike'},{role:'strike'}]}:{enabled:false}};
    planTalents(ctx,j,mode,c);
    const stock={};
    for(const [slot,ids] of Object.entries(spec.gear)){
      if(!ids.length||slot==='shield'&&spec.twoHand)continue;
      const id=ids[0],item={...t.Lh(id,t.ig(id,5)),itemId:id,tier:4,quality:5,refine:10,cards:spec.cards[slot].slice(),affixes:[],jewels:[]};
      const statKeys=[...new Set([...spec.primaryStats,...spec.secondaryStats])].slice(0,2);
      item.affixes=[...statKeys.map(stat=>({stat,value:4})),{stat:'cd',value:.04},{stat:'spd',value:.04}];
      const sk=slotSkills(spec,slot).find(k=>k==='basic'||t.we[k]);
      if(sk)item.affixes.push(sk==='basic'?{stat:'basic',value:.2}:{stat:'skill',skill:sk,value:.2});
      item.jewels=recommendedJewelsForSlot(spec,mode,slot,t.skillJewels).slice(0,t.ub(4,5));for(const k of item.jewels)stock[k]=(stock[k]||0)+1;
      c.inventory.push(item);c.equipped[slot]=item.uid;
    }
    const effective=waveAttributes(ctx,j.id,mode,spec);
    const before=JSON.stringify(c),baseline=structuredClone(spec.cards),fail=[];
    ctx.auditRecord={};
    const actual=planCards(ctx,c,j,mode,effective,slot=>c.inventory.find(it=>it.uid===c.equipped[slot])?.jewels||[],stock,{},null,false);
    const record=ctx.auditRecord;
    const all=Object.values(actual).flat().filter(Boolean);
    for(const [slot,row] of Object.entries(actual)){
      if(row.length!==baseline[slot].length)fail.push('wrong slots '+slot);
      const compound=slot.startsWith('head')?'headgear':slot.startsWith('acc')?'accessory':slot==='shield'&&spec.cards.shield.length===4?'weapon':slot;
      for(const id of row)if(!upstreamSet.has(id)||cardInfo[id]?.compound!==compound)fail.push('invalid '+slot+' '+id);
      for(const id of row)if(cardInfo[id]?.unique&&all.filter(x=>x===id).length>1)fail.push('duplicate unique '+id);
    }
    if(all.filter(id=>id===4144).length!==1)fail.push('osiris');
    if(mode!=='boss'&&!actual.weapon.includes(4147))fail.push('baphomet');
    if(mode==='raid'){
      if(actual.armor[0]!==4386)fail.push('raid protection');
      for(const slot of ['acc1','acc2'])if(JSON.stringify(actual[slot])!==JSON.stringify(globalThis.RO_VERIFIED_LOADOUTS[j.id+'/clear'].gear[slot].cards))fail.push('raid accessories '+slot);
    }
    if(JSON.stringify(c)!==before)fail.push('live data mutation');
    if(!record.before||!record.after)fail.push('missing scoring');
    const lifeRatio=record.after.life/record.before.life,hpRatio=record.after.stats.maxHp/record.before.stats.maxHp;
    if(lifeRatio<.95-1e-8||hpRatio<.95-1e-8)fail.push('life regression '+lifeRatio+' hp '+hpRatio);
    // Non-owner with zero loose stock must never receive newly created cards.
    const restricted={...ctx,isOwner:false,auditRecord:{}};
    const noSupply=planCards(restricted,c,j,mode,effective,slot=>c.inventory.find(it=>it.uid===c.equipped[slot])?.jewels||[],stock,{},null,false);
    const count=rows=>Object.values(rows).flat().filter(Boolean).reduce((a,id)=>(a[id]=(a[id]||0)+1,a),{});
    const have=count(baseline),need=count(noSupply);
    for(const [id,n] of Object.entries(need))if(n>(have[id]||0))fail.push('unowned '+id+' '+n+' > '+have[id]);
    const r={job:j.id,mode,stage,dual,focus:effective.skill,baseline,actual,lifeRatio,hpRatio,scoreGain:record.after.score-record.before.score,fail};
    output.push(r);console.log('AUDIT '+output.length+' '+j.id+' '+mode+' '+stage+' '+dual+' '+JSON.stringify({lifeRatio,hpRatio,fail}));
  }
  return {rows:output,cards:cardInfo};
 },{examples,upstream});
 if(process.env.RO_CARD_AUDIT_OUTPUT)fs.writeFileSync(process.env.RO_CARD_AUDIT_OUTPUT,JSON.stringify(result,null,2));
 console.log(JSON.stringify({profiles:result.rows.length,errors:result.rows.filter(r=>r.fail?.length),cards:Object.keys(result.cards).length}));assert.equal(result.rows.length,70);assert.equal(result.rows.filter(r=>r.fail?.length).length,0);
 const guide=await context.newPage();const errors=[];guide.on('pageerror',e=>errors.push(e.message));await guide.goto(url+'builds.html',{waitUntil:'domcontentloaded'});await guide.locator('[data-jump=assassin_cross]').click();await guide.locator('[data-mode=clear]').click();await guide.locator('[data-socket-review]').waitFor({state:'visible',timeout:15000});
 const sockets=await guide.locator('[data-socket-review]').innerText();
 assert.match(sockets,/巴風特卡片 \(#4147\) ＋ 巴風特卡片 \(#4147\)/);
 assert.match(sockets,/俄塞里斯卡片 \(#4144\) ＋ 火焰龜卡片 \(#4331\)/);
 assert.match(await guide.locator('#detail-body').innerText(),/毒刃直接增傷/);
 for(const id of [4160,4175,4208,4215,4230,4231,4263,4282,4286,4431,95103]){
   await guide.evaluate(id=>openCardEffectPopup(id),id);
   const popup=guide.locator('#card-effect-dialog');
   assert.equal(await popup.locator('.card-pop-title').textContent(),result.cards[id].name);
   assert.equal(await popup.locator('.card-pop-eff').textContent(),result.cards[id].effects);
   await popup.locator('[data-close-card-pop]').click();
 }
 assert.deepEqual(errors,[]);
}finally{await browser?.close();server.kill()}
