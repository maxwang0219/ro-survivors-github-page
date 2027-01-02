#!/usr/bin/env node
// Read-only upstream compatibility gate. Import the shipped native data instead
// of scraping minified IDs or guessing whether a missing parser found no rows.
// Run with --upstream <local Git ref>, or explicitly --catalog-only for an
// isolated checkout. No fetching, save access, or changes to the game.
import {execFileSync} from "node:child_process";
import fs from "node:fs";
import vm from "node:vm";
import {createHash} from "node:crypto";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const repoRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const fe=path.join(repoRoot,"ro-survivors-frontend-2026-12-02");
const read=(f)=>fs.readFileSync(f,"utf8");
const pin=JSON.parse(read(path.join(repoRoot,"scripts/upstream-audit-pin.json")));
const importFe=(p)=>import(pathToFileURL(path.join(fe,p)).href);
const keys=x=>Object.keys(x);
const values=x=>Object.values(x);
const own=(obj,key)=>Object.hasOwn(obj,key);
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
const canonical=x=>typeof x==="function"?String(x):Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(key=>[key,canonical(x[key])])):x;
const digest=x=>createHash("sha256").update(JSON.stringify(canonical(x))).digest("hex");
const sorted=xs=>[...xs].sort((a,b)=>String(a).localeCompare(String(b),"en",{numeric:true}));
const missing=(xs,has)=>sorted([...xs].filter(x=>!has(x)));
const ordinaryCard=id=>id!==94147&&id!==94148;
const registry=(table,label,valid)=>{
  assert(table&&typeof table==="object"&&!Array.isArray(table)&&keys(table).length>0,`Empty or absent ${label} catalogue`);
  assert(Object.entries(table).every(([id,row])=>valid(row,id)),`Unrecognized ${label} row shape`);
  return table;
};
const cardShape=(d,id)=>d&&String(d.id)===id&&Number.isSafeInteger(d.id)&&typeof d.compound==="string"&&Array.isArray(d.bonuses)&&d.bonuses.every(b=>Number.isSafeInteger(b.group?.id)&&Number.isFinite(b.group?.value));
const itemShape=(d,id)=>d&&String(d.id)===id&&Number.isSafeInteger(d.id)&&typeof d.slot==="string"&&Array.isArray(d.bonuses)&&Number.isInteger(d.cardSlots);
const skillShape=(d,id)=>d&&d.id===id&&typeof d.name==="string"&&typeof d.kind==="string";
const stageShape=(d,id)=>d&&typeof d.map==="string"&&Array.isArray(d.waves)&&Array.isArray(d.bosses);
const cardCompound=slot=>slot.startsWith("head_")?"headgear":slot==="acc"?"accessory":slot;
const validName=(x)=>typeof x==="string"&&x.trim().length>0;
function findRegistry(namespace,label,shape){
  const rows=Object.entries(namespace).filter(([,table])=>table&&typeof table==="object"&&!Array.isArray(table)&&keys(table).length>0&&Object.entries(table).every(([id,d])=>shape(d,id)));
  assert(rows.length===1,`Could not identify exactly one native ${label} registry (found ${rows.map(([name])=>name).join(", ")||"none"})`);
  return rows[0];
}
function exactTagData(html,id){
  // The only extraction here locates the explicit application/json element;
  // the contents must be valid JSON, not guessed JS syntax or translated text.
  const result=[...html.matchAll(new RegExp('<script\\s+type="application/json"\\s+id="'+id+'"\\s*>([\\s\\S]*?)<\\/script>','g'))];
  assert(result.length===1,`Missing or duplicate structured HTML catalogue ${id}`);
  return JSON.parse(result[0][1]);
}
export function readTipsPets(html){
  const rows=exactTagData(html,"pet-catalog-data");
  assert(Array.isArray(rows)&&rows.length>0,"Empty tips pet catalogue");
  const ids=new Set();
  for(const r of rows){
    assert(r&&/^[a-z0-9_]+$/.test(r.id)&&!ids.has(r.id)&&typeof r.hasAcc==="boolean"&&["name","loyal","max","src"].every(key=>validName(r[key])),"Invalid or duplicate structured tips pet");
    ids.add(r.id);
  }
  return rows;
}
function nativeGemSyntax(key){
  if(typeof key!=="string"||key.length>100)return false;
  const p=key.split(".");
  if(p.at(-1)!=="4")return false;
  if(["o","g","b"].includes(p[0]))return p.length===3&&/^[\w]+$/.test(p[1]);
  return (p[0]==="r"&&p.length===3||p[0]==="y"&&p.length===4)&&/^(?:basic-)?[\w]+$/.test(p[1])&&(p[0]!=="y"||/^[\w]+$/.test(p[2]));
}

export function nativeFingerprint(input){
 const {items,cards,skills,nativeStages,talents,petDeclaration,gemRules,smithPool,cardSlots}=input;
 const pools=Object.keys(items).flatMap(id=>[1,2,3,4].map(tier=>[id,tier,[...smithPool(+id,tier)].sort(),cardSlots(+id,tier)]));
 return Object.fromEntries(Object.entries({items,cards,skills,nativeStages,talents,petDeclaration,gemRules:{slots:gemRules.slots,generic:gemRules.generic,values:gemRules.values,capacity:[0,1,2,3,4].flatMap(t=>[0,5,10].map(r=>gemRules.capacity(t,r)))},pools}).map(([k,v])=>[k,digest(v)]));
}
export function auditCatalog(input){
  const {items,cards,skills,labels,audited,effectSignature,referenceGroups,petNames,petReference,tipsPets,upstreamItems,upstreamRecipes,bosses,nativeStages,browserSnapshot,gemRules,smithPool,cardSlots}=input;
  assert(gemRules&&typeof smithPool==="function"&&typeof cardSlots==="function","Missing native legality rules");
  registry(items,"native equipment",itemShape);
  registry(cards,"native card",cardShape);
  registry(skills,"native skill",skillShape);
  registry(audited,"reviewed card effects",v=>validName(v));
  registry(labels,"skill fallback names",v=>validName(v));
  registry(petNames,"pet names",v=>validName(v));
  registry(petReference,"pet recommendations",v=>v&&validName(v.first));
  registry(nativeStages,"native stage",stageShape);
  registry(bosses,"MVP",v=>v&&validName(v.stage)&&Number.isSafeInteger(v.card)&&Array.isArray(v.gear)&&v.gear.length>0);
  assert(typeof effectSignature==="function","Missing live audited card signature function");
  assert(Array.isArray(tipsPets)&&tipsPets.length>0,"Empty tips pet catalogue");
  assert(Array.isArray(upstreamItems?.ids)&&upstreamItems.ids.length>0&&validName(upstreamItems.revision),"Missing upstream gear snapshot");
  assert(upstreamRecipes?.jobs&&keys(upstreamRecipes.jobs).length>0&&validName(upstreamRecipes.revision),"Missing upstream gem recipes snapshot");
  const officialItems=new Set(upstreamItems.ids);
  const newNativeItems=missing(keys(items).map(Number),id=>officialItems.has(id));
  const allCards=new Set(values(cards).map(d=>d.id));
  const auditedIds=new Set(keys(audited).map(Number));
  const permanentCards=new Set([...allCards].filter(ordinaryCard));
  const exactCard=id=>own(cards,id)&&own(audited,id)&&audited[id]===effectSignature(cards[id]);
  const newCards=missing(permanentCards,id=>own(audited,id));
  const removedCards=missing(auditedIds,id=>own(cards,id));
  const changedCards=sorted([...permanentCards].filter(id=>own(audited,id)&&!exactCard(id)));
  const unexpectedPrizeReview=sorted([...auditedIds].filter(id=>!ordinaryCard(id)));
  const verifiedGear=new Set(),verifiedCards=new Set(),verifiedSkills=new Set(),verifiedJewels=new Set(),badSlots=[],badCompounds=[],badRecipe=[],badRows=[],badAffixes=[];
  const refCounts={};
  for(const [name,group] of Object.entries(referenceGroups)){
    assert(group&&typeof group==="object"&&!Array.isArray(group)&&keys(group).length>0,`Missing/empty verified reference group: ${name}`);
    refCounts[name]=keys(group).length;
    for(const [key,row] of Object.entries(group)){
      const id=key.split("/")[0];
      assert(row&&Array.isArray(row.skills)&&row.skills.length>0&&row.skills.every(validName)&&row.gear&&keys(row.gear).length>0,`Unrecognized reference: ${name}/${key}`);
      if(!row.skills.includes(row.focus)||!row.skills.includes(row.deity)||new Set(row.skills).size!==row.skills.length)badRows.push(key);
      for(const skill of row.skills)verifiedSkills.add(skill);
      if(row.focus)verifiedSkills.add(row.focus);
      if(row.deity)verifiedSkills.add(row.deity);
      const usedCards=new Set();
      for(const [slot,g] of Object.entries(row.gear)){
        assert(g&&Number.isSafeInteger(g.id)&&Array.isArray(g.cards)&&Array.isArray(g.jewels),`Unrecognized gear reference: ${name}/${key}/${slot}`);
        verifiedGear.add(g.id);
        const def=items[g.id],slotKind=slot.startsWith("acc")?"acc":slot;
        if(def&&def.slot!==slotKind&&!(slot==="shield"&&def.slot==="weapon"&&id==="assassin_cross"))badSlots.push({key,slot,id:g.id,nativeSlot:def.slot});
        if(g.affix&&g.affix!=="basic"){
          verifiedSkills.add(g.affix);
          if(!own(skills,g.affix)||def&&!smithPool(g.id,4).includes(g.affix))badAffixes.push({key,slot,affix:g.affix});
        }
        if(def&&g.cards.filter(c=>c!=null).length>cardSlots(g.id,4))badCompounds.push({key,slot,id:g.id,reason:"card-capacity"});
        if(g.jewels.filter(j=>j!=null).length>gemRules.capacity(4,10))badRecipe.push({key,slot,reason:"gem-capacity"});
        for(const c of g.cards){
          if(c==null)continue;
          verifiedCards.add(c);
          const card=cards[c];
          if(card&&def&&card.compound!==cardCompound(def.slot)||card?.uniquePerCharacter&&usedCards.has(c)||!ordinaryCard(c))badCompounds.push({key,slot,id:c});
          usedCards.add(c);
        }
        for(const jewel of g.jewels){
          if(jewel==null)continue;
          verifiedJewels.add(jewel);
          const [color,what,util]=String(jewel).split(".");
          const recipe=upstreamRecipes.jobs[id]?.[what];
          if(!nativeGemSyntax(jewel)||!gemRules.slot(color,def?.slot??slotKind)||(["g","o","b"].includes(color)&&!gemRules.generic[color].includes(what))||color==="r"&&recipe?.dmg!==true||color==="y"&&!recipe?.utils?.includes(util))badRecipe.push({key,slot,jewel});
        }
      }
    }
  }
  assert(verifiedGear.size&&verifiedCards.size&&verifiedSkills.size&&verifiedJewels.size,"Verified reference data unexpectedly empty");
  const unknownGear=missing(verifiedGear,id=>own(items,id)),unlistedVerifiedGear=missing(verifiedGear,id=>officialItems.has(id));
  const unknownCards=missing(verifiedCards,id=>own(cards,id)),unknownSkills=missing(verifiedSkills,id=>own(skills,id));
  const unmodeledVerifiedCards=missing(verifiedCards,exactCard);
  const missingSkillZh=missing(verifiedSkills,id=>own(labels,id));
  const tipIds=new Set(tipsPets.map(p=>p.id));
  assert(tipIds.size===tipsPets.length,"Duplicate tips pet ID");
  const names=new Set(keys(petNames));
  const petsMissingInTips=missing(names,id=>tipIds.has(id)),petsMissingInModule=missing(tipIds,id=>names.has(id));
  const petRecommendationMissing=Object.entries(petReference).flatMap(([kit,r])=>["first","output","survival","movement"].filter(field=>r[field]&&!names.has(r[field])).map(field=>({kit,field,id:r[field]})));
  // The comparison with the real main-bundle pet registry is performed in
  // upstream-compat-browser.mjs. Static reference agreement alone is not proof
  // that the game itself did not add an unlisted pet.
  const petsMissingInNative=browserSnapshot?missing(names,id=>browserSnapshot.petIds.includes(id)):null;
  const nativePetsMissingReference=browserSnapshot?missing(browserSnapshot.petIds,id=>names.has(id)):null;
  const bossInvalid=Object.entries(bosses).flatMap(([id,b])=>{
    const rows=[];if(!own(cards,b.card))rows.push({id,reason:"missing-card",card:b.card});
    for(const g of b.gear)if(!own(items,g.id))rows.push({id,reason:"missing-gear",gear:g.id});
    if(!own(nativeStages,b.stage))rows.push({id,reason:"missing-stage",stage:b.stage});
    return rows;
  });
  const issues={unknownGear,unlistedVerifiedGear,newNativeItems,unknownCards,unknownSkills,unmodeledVerifiedCards,newCards,removedCards,changedCards,unexpectedPrizeReview,missingSkillZh,badSlots,badCompounds,badRecipe,badRows,badAffixes,petsMissingInTips,petsMissingInModule,petRecommendationMissing,bossInvalid,
    ...(browserSnapshot?{petsMissingInNative,nativePetsMissingReference}:{})};
  const requiresReview=Object.fromEntries(Object.entries(issues).filter(([,v])=>v.length));
  return {passed:keys(requiresReview).length===0,requiresReview,catalogIds:{equipment:sorted(keys(items).map(Number)),cards:sorted(allCards),skills:sorted(keys(skills)),pets:sorted(names)},scan:{
    references:{groups:refCounts,total:values(refCounts).reduce((a,b)=>a+b,0)},
    gear:{nativeEquipmentCount:keys(items).length,verifiedGearCount:verifiedGear.size,unknownGear,unlistedVerifiedGear,newNativeItems,verifiedNativeRecognition:unknownGear.length===0,upstreamSnapshotRevision:upstreamItems.revision},
    skills:{nativeSkillCount:keys(skills).length,verifiedSkillsCount:verifiedSkills.size,skillZhCount:keys(labels).length,unknownSkills,missingSkillZh},
    cards:{bundleDetectedCards:allCards.size,ordinaryNativeCards:permanentCards.size,auditedCardEffectsCount:auditedIds.size,exactReviewedCardCount:[...permanentCards].filter(exactCard).length,verifiedCardsCount:verifiedCards.size,unmodeledVerifiedCardsCount:unmodeledVerifiedCards.length,unmodeledVerifiedCards,unmodeledAllCardsCount:newCards.length,newCards,changedCards,removedCards,excludedArenaCards:sorted([...allCards].filter(id=>!ordinaryCard(id)))},
    jewels:{verifiedJewelsCount:verifiedJewels.size,recipeSnapshotRevision:upstreamRecipes.revision,invalidReferences:badRecipe},
    pets:{referencePetCount:names.size,tipsPetCount:tipIds.size,referenceKitCount:keys(petReference).length,petsMissingInTips,petsMissingInModule,nativePetCount:browserSnapshot?.petIds?.length??null,nativePetsMissingReference,petsMissingInNative,nativeBrowserVerified:!!browserSnapshot},
    mvps:{registeredBosses:keys(bosses),invalidNativeReferences:bossInvalid},
  }};
}

function isolatedDom(){
  const node=()=>({relList:{supports:()=>true},style:{},getContext:()=>({}),setAttribute(){},append(){},appendChild(){},addEventListener(){}});
  globalThis.document={createElement:node,documentElement:node(),body:node(),querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},getElementById:()=>null};
  globalThis.window=globalThis;globalThis.addEventListener=()=>{};globalThis.matchMedia=()=>({matches:false,addEventListener(){},addListener(){}});
  globalThis.location={href:"http://localhost/",origin:"http://localhost",protocol:"http:",search:""};
  globalThis.localStorage={getItem:()=>null,setItem(){},removeItem(){}};
}
export function coreBundlePath(){
  const matches=[...read(path.join(fe,"index.html")).matchAll(/href="(\.\/build\/soul_linker-[\w-]+\.js)"/g)].map(m=>m[1]);
  assert(new Set(matches).size===1,"Could not resolve one native core bundle from the actual entry page");
  return matches[0];
}
export async function loadAuditInput(){
  isolatedDom();
  const core=coreBundlePath(),native=await importFe(core);
  const [itemExport,items]=findRegistry(native,"equipment",itemShape);
  const [cardExport,cards]=findRegistry(native,"cards",cardShape);
  const [skillExport,skills]=findRegistry(native,"skills",skillShape);
  const [stageExport,nativeStages]=findRegistry(native,"stages",stageShape);
  // Main registers the advanced skill definitions using the same native
  // function. The static audit only needs their IDs, not combat simulation.
  const {registerAdvancedSkills,registerAdvancedTalents}=await importFe("standalone-advanced-skills.js");
  assert(typeof native.ActiveWeapon==="function","Native ActiveWeapon export missing");
  registerAdvancedSkills(skills,native.ActiveWeapon,{text:(en,zh)=>zh||en,ring(){},decal(){},sound(){},random:()=>.5});
  const {auditedCardEffects:audited,effectSignature,SKILL_ZH:labels}=await importFe("standalone-loadout-manager.js");
  const {PET_NAMES:petNames,PET_REFERENCE:petReference}=await importFe("standalone-pet-selection.js");
  const {BOSSES:bosses}=await importFe("standalone-world-boss-protocol.js");
  await importFe("standalone-verified-loadouts.js");
  const referenceGroups={default:globalThis.RO_VERIFIED_LOADOUTS,alternatives:globalThis.RO_VERIFIED_ALTERNATIVES,knightVariants:globalThis.RO_KNIGHT_VARIANTS};
  const tipsPets=readTipsPets(read(path.join(fe,"tips.html")));
  const upstreamItems=JSON.parse(read(path.join(repoRoot,"scripts/upstream-equipment-catalog.json")));
  const upstreamRecipes=JSON.parse(read(path.join(repoRoot,"scripts/upstream-gem-recipes.json")));
  const mainSource=read(path.join(fe,"build/main-B5fPZH1M.js"));
  const gemRules=loadNativeGemRules(mainSource);
  const talents=registry(native.d,"talents",(t,id)=>t?.id===id&&typeof t.job==="string");
  registerAdvancedTalents(talents,Object.values(native.cd),(en,zh)=>zh||en);
  const petStart=mainSource.indexOf("Fo=[];function Ft("),petEnd=mainSource.indexOf("const $n=Object.fromEntries(Fo.map",petStart);
  assert(petStart>=0&&petEnd>petStart,"Native pet declaration changed");
  const petDeclaration=mainSource.slice(petStart,petEnd).replace(/\r\n/g,"\n");
  const smithPool=native.smithSkillPool,cardSlots=native.cf;
  assert(smithPool(1813,4)?.length>0&&cardSlots(1813,4)===4,"Native affix/card rules unavailable");
  return {items,cards,skills,labels,audited,effectSignature,referenceGroups,petNames,petReference,tipsPets,upstreamItems,upstreamRecipes,bosses,nativeStages,talents,petDeclaration,gemRules,smithPool,cardSlots,bundle:{path:core,exports:{itemExport,cardExport,skillExport,stageExport}}};
}
export function loadNativeGemRules(main){
  // Extract only the closed, literal rule declaration and pure capacity functions;
  // no executing the large application module or using network/save data.
  const rule=main.match(/\bh_=({g:null,r:\["weapon","shield"\][^;]+?}),fw=({g:\["str"[^;]+?}),hy=({str:\[1,2,3,4,5\][^;]+?}),Ti="basic"/g);
  assert(rule?.length===1,"Native gem declarations changed; review new source before updating audit");
  const capacity=main.match(/\bL5=(\d+);\s*function na\(/);
  const capFn=main.match(/const g_=(\d+);function ub\(a,e\)\{return\(a\?\?1\)<L5\?0:\(e\?\?0\)>=g_\?2:1\}/);
  assert(capacity&&capFn,"Native gem capacity changed");
  const rules=vm.runInNewContext("const "+rule[0].slice(0,rule[0].lastIndexOf(",Ti="))+";({slots:h_,generic:fw,values:hy})",{}, {timeout:1000});
  return {...rules,slot:(color,slot)=>Object.hasOwn(rules.slots,color)&&(!rules.slots[color]||rules.slots[color].includes(slot)),capacity:(tier,refine)=>tier<Number(capacity[1])?0:refine>=Number(capFn[1])?2:1};
}
function gitDiff(upstream,catalogOnly){
  const git=(args)=>execFileSync("git",args,{cwd:repoRoot,encoding:"utf8",stdio:["ignore","pipe","pipe"],maxBuffer:32*1024*1024}).trim();
  const headSha=git(["rev-parse","--verify","HEAD"]);
  if(catalogOnly)return {headSha,gitDiffSummary:{status:"not-requested"}};
  // Resolve and verify the object before diff. In a shallow checkout this
  // intentionally fails instead of reporting a zero-file comparison.
  const ref=git(["rev-parse","--verify",upstream+"^{commit}"]);
  assert(ref===pin.commit,"Requested ref differs from audited upstream pin");
  const files=git(["diff","--name-status",ref+"..HEAD"]).split("\n").filter(Boolean);
  const count=(status)=>files.filter(l=>l.startsWith(status+"\t")).length;
  return {headSha,gitDiffSummary:{status:"compared",upstreamSha:ref,shortstat:git(["diff","--shortstat",ref+"..HEAD"]),files:files.length,modified:count("M"),added:count("A"),deleted:count("D")}};
}
async function main(){
  const args=process.argv.slice(2),flags={};
  for(let i=0;i<args.length;i++){
    const a=args[i];
    assert(["--catalog-only","--upstream","--json"].includes(a)&&!own(flags,a),"Unknown or duplicate option: "+a);
    if(a==="--catalog-only")flags[a]=true;
    else {assert(args[i+1]&&!args[i+1].startsWith("--"),"Missing value for "+a);flags[a]=args[++i];}
  }
  assert(!flags["--catalog-only"]||!flags["--upstream"],"Choose --catalog-only or --upstream, not both");
  const upstreamRef=flags["--catalog-only"]?null:flags["--upstream"]||pin.commit;
  assert(JSON.parse(read(path.join(fe,"release.json"))).version===pin.version,"Game release differs from audited pin");
  const input=await loadAuditInput(),audit=auditCatalog(input);
  const snapshot=JSON.parse(read(path.join(repoRoot,"scripts/upstream-native-catalog-audit.json")));
  assert(snapshot.upstreamCommit===pin.commit,"Native catalog fingerprint pin differs");
  const actual=nativeFingerprint(input);
  const mismatches=Object.keys(actual).filter(k=>actual[k]!==snapshot.fingerprint?.[k]);
  if(mismatches.length){audit.requiresReview.nativeFingerprint=mismatches;audit.passed=false;}
  let comparison;
  try{comparison=gitDiff(upstreamRef,!!flags["--catalog-only"])}catch(error){
    comparison={headSha:null,gitDiffSummary:{status:"unavailable",error:"Unable to resolve/read requested local upstream Git ref. Fetch the correct ref or explicitly use --catalog-only."}};
    audit.passed=false;
  }
  const report={generatedAt:new Date().toISOString(),upstreamRef,reviewedUpstream:pin,bundle:input.bundle,evidenceType:"Shipped native core registries and structured reference data; not combat proof; native main pet catalogue requires browser test.",...comparison,...audit};
  if(flags["--json"])fs.writeFileSync(flags["--json"],JSON.stringify(report,null,2)+"\n","utf8");
  console.log(JSON.stringify(report,null,2));
  if(!audit.passed)process.exitCode=1;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(error=>{console.error("Upstream compatibility check failed:",error.message);process.exitCode=1;});
