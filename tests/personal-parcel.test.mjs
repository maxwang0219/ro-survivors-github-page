import test from "node:test";
import assert from "node:assert/strict";
import { LOADOUT_JOBS } from "../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js";
import vm from "node:vm";
import {NEW_YEAR} from "../ro-survivors-frontend-2026-12-02/extensions/new-year/index.js";
import {readFileSync} from "node:fs";
const file = readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url),"utf8");
const src = file.slice(file.indexOf("const parcelKey="),file.indexOf("async function hT()"));
function fixture(includeNewYear=false){
  const store=new Map([["account",JSON.stringify({inventory:[],cards:{4318:3},unlocks:["old",...(includeNewYear?[]:["parcel-v2171-amatsu-headwear18-v1","parcel-v2171-amatsu-cards3x100-v1","parcel-v2171-rev615-fix12-v1","parcel-v2171-rev615-all-p1-v1","parcel-v2171-rev615-all-p2-v1","parcel-v2171-rev615-all-p3-v1","parcel-v2171-rev615-all-p4-v1","parcel-v2171-rev615-sup-p1-v1","parcel-v2171-rev615-sup-p2-v1","parcel-v2171-rev615-sup-p3-v1","parcel-v2171-rev615-sup-p4-v1","parcel-v2171-rev615-sup-p5-v1","parcel-v2171-rev615-sup-p6-v1","parcel-v2171-rev615-sup-p7-v1","parcel-v2171-rev618-ninja16-v1"])],kafra:93})],["pets",JSON.stringify({pets:{poring:{intimacy:810,acc:true}}})]]);
  const get=k=>JSON.parse(store.get(k));
  const ctx={LOADOUT_JOBS,Ir:"account",bw:"pets",xa:k=>k,ds:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)},Lw:get,
    encodeLocal:(_,v)=>v,$wQ0Z:()=>true,D5:250,Aa:k=>k,d:k=>k,notifyCloudCheckpoint(){},
    festivalOfStage:stage=>stage==="newyear"?NEW_YEAR:null,_a:Object.fromEntries(NEW_YEAR.cosmetics.map(x=>[x.id,x])),Zt:new Proxy({},{get:()=>true}),Fo:[{id:"poring",egg:9001},{id:"mastering",egg:9069},{id:"garm",egg:9150},{id:"later",egg:99999}]};
  vm.runInNewContext(src,ctx);
  return {get,ctx,store};
}
test("personal mail checks ownership, grants only missing pets and adds 19 stacks once",()=>{
  const {get,ctx}=fixture();
  const letter=ctx.parcelInbox().mail[0];
  assert.deepEqual(Array.from(letter.attach.pets,p=>p.item),[9069,9150]);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.parcelInbox().pending,0);
  assert.throws(()=>ctx.claimParcel(letter));
  ctx.$wQ0Z=()=>true;
  ctx.claimParcel(letter);
  assert.equal(ctx.parcelInbox().pending,0);
  assert.throws(()=>ctx.claimParcel(letter));
  assert.deepEqual(get("pets").pets.poring,{intimacy:810,acc:true});
  assert.equal(get("pets").pets.garm.intimacy,250);
  assert.equal(get("pets").pets.mastering.intimacy,250);
  assert.equal(get("pets").pets.later,undefined);
  const account=get("account");
  assert.equal(account.cards[4318],13);
  assert.equal(account.kafra,93);
  assert.equal(Object.values(account.cards).filter(v=>v===10).length,18);
  assert.ok(account.unlocks.includes("old"));
});
test("failed inventory write restores pet data and allows retry",()=>{
  const {ctx,store}=fixture(),before=new Map(store),save=ctx.ds.setItem;
  ctx.ds.setItem=(k,v)=>{if(k==="account")throw Error();save(k,v)};
  const letter=ctx.parcelInbox().mail[0];
  assert.throws(()=>ctx.claimParcel(letter));
  assert.deepEqual(store,before);
  ctx.ds.setItem=save;
  ctx.claimParcel(letter);
  assert.equal(ctx.parcelInbox().pending,0);
});
test("a full pet collection still receives cards and a changed collection needs a refresh",()=>{
  const {ctx,store,get}=fixture(),old=ctx.parcelInbox().mail[0];
  store.set("pets",JSON.stringify({pets:{poring:{},garm:{},mastering:{}}}));
  assert.throws(()=>ctx.claimParcel(old));
  const current=ctx.parcelInbox().mail[0];
  assert.equal(current.attach.pets.length,0);
  ctx.claimParcel(current);
  assert.equal(get("account").cards[4318],13);
});

test("coronets and six card stacks are owner-only and independent of the earlier mail",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{Ae:{2234:{}},we:new Proxy({},{get:()=>true}),ig:()=>2,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.previousParcelInbox();
  assert.equal(inbox.pending,2);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.previousParcelInbox().pending,0);
  assert.throws(()=>ctx.claimCoronets());
  ctx.$wQ0Z=()=>true;
  ctx.claimParcel(inbox.mail[1]);
  assert.equal(ctx.previousParcelInbox().pending,1);
  ctx.claimCoronets();
  const account=get("account");
  assert.equal(account.inventory.length,4);
  for(const id of [4147,4054,4174,4047,4137,4140])assert.equal(account.cards[id],50);
  assert.equal(ctx.previousParcelInbox().pending,0);
  assert.throws(()=>ctx.claimCoronets());
  assert.deepEqual(get("account"),account);
});

test("owner field set requires verification on display and claim, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{Ae:{5038:{slot:"head_top"},1734:{slot:"weapon"},1370:{slot:"weapon"}},
    we:{beast_strafing:{},blitz_beat:{},acid_terror:{},demonstration:{}},
    ig:()=>2,Lh:itemId=>({itemId,uid:String(++uid)})});
  const inbox=ctx.fieldSetInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(inbox.mail[0].attach.gear.length,6);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.fieldSetInbox().mail.length,0);
  assert.throws(()=>ctx.claimFieldSet());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimFieldSet();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[5038,5038,1734,1734,1370,1370]);
  assert.equal(new Set(items.map(g=>g.uid)).size,6);
  assert.deepEqual(items.map(g=>g.affixes[4].skill),["beast_strafing","acid_terror","beast_strafing","blitz_beat","acid_terror","demonstration"]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.deepEqual(g.affixes.map(a=>a.value),[4,4,.04,.04,.20]);
  }
  assert.deepEqual(Array.from(ctx.fieldSetInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimFieldSet());
  assert.deepEqual(get("account").inventory,items);
});

test("owner giant whisper card parcel requires verification on display and claim, and adds 20 cards once",()=>{
  const {ctx,get,store}=fixture();
  const seeded=get("account");
  seeded.cards[4303]=2;
  store.set("account",JSON.stringify(seeded));
  const inbox=ctx.giantWhisperInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.deepEqual(Object.entries(inbox.mail[0].attach.cards),[["4303",20]]);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.giantWhisperInbox().pending,0);
  assert.equal(ctx.giantWhisperInbox().mail.length,0);
  assert.throws(()=>ctx.claimGiantWhisper());
  assert.equal(get("account").cards[4303],2);
  ctx.$wQ0Z=()=>true;
  ctx.claimGiantWhisper();
  const account=get("account");
  assert.equal(account.cards[4303],22);
  assert.equal(account.cards[4318],3);
  assert.deepEqual(Array.from(ctx.giantWhisperInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimGiantWhisper());
  assert.deepEqual(get("account"),account);
});

test("owner alchemist cross and buckler set requires verification on display and claim, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{Ae:{1528:{slot:"weapon"},2114:{slot:"shield"}},
    we:{acid_terror:{},demonstration:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.alchemistSetInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(inbox.mail[0].attach.gear.length,4);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.alchemistSetInbox().pending,0);
  assert.equal(ctx.alchemistSetInbox().mail.length,0);
  assert.throws(()=>ctx.claimAlchemistSet());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimAlchemistSet();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[1528,1528,2114,2114]);
  assert.equal(new Set(items.map(g=>g.uid)).size,4);
  assert.deepEqual(items.map(g=>g.affixes[4].skill),["acid_terror","demonstration","acid_terror","demonstration"]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.deepEqual(g.affixes.map(a=>a.stat),["str","vit","cd","area","skill"]);
    assert.deepEqual(g.affixes.map(a=>a.value),[4,4,.04,.04,.20]);
  }
  assert.deepEqual(Array.from(ctx.alchemistSetInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimAlchemistSet());
  assert.deepEqual(get("account").inventory,items);
});

test("owner goblin leader masks require verification on display and claim, and leave earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{Ae:{5090:{slot:"head_mid"}},
    we:{acid_terror:{},blitz_beat:{},beast_strafing:{},sonic_blow:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.goblinMaskInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(inbox.mail[0].attach.gear.length,4);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.goblinMaskInbox().pending,0);
  assert.equal(ctx.goblinMaskInbox().mail.length,0);
  assert.throws(()=>ctx.claimGoblinMasks());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimGoblinMasks();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[5090,5090,5090,5090]);
  assert.equal(new Set(items.map(g=>g.uid)).size,4);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.stat)),[
    ["vit","str","crit","cd","skill"],
    ["agi","dex","crit","cd","skill"],
    ["luk","dex","crit","cd","skill"],
    ["str","vit","crit","cd","skill"]
  ]);
  assert.deepEqual(items.map(g=>g.affixes[4].skill),["acid_terror","blitz_beat","beast_strafing","sonic_blow"]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.deepEqual(g.affixes.map(a=>a.value),[4,4,.04,.04,.20]);
  }
  assert.deepEqual(Array.from(ctx.goblinMaskInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimGoblinMasks());
  assert.deepEqual(get("account").inventory,items);
});

test("owner goibne greaves require verification on display and claim, and leave earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{Ae:{2419:{slot:"shoes"}},
    we:{acid_terror:{},blitz_beat:{},beast_strafing:{},sonic_blow:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.goibneBootsInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(inbox.mail[0].attach.gear.length,4);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.goibneBootsInbox().pending,0);
  assert.equal(ctx.goibneBootsInbox().mail.length,0);
  assert.throws(()=>ctx.claimGoibneBoots());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimGoibneBoots();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[2419,2419,2419,2419]);
  assert.equal(new Set(items.map(g=>g.uid)).size,4);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.stat)),[
    ["vit","str","cd","skill"],
    ["agi","dex","cd","skill"],
    ["luk","dex","cd","skill"],
    ["str","vit","cd","skill"]
  ]);
  assert.deepEqual(items.map(g=>g.affixes[3].skill),["acid_terror","blitz_beat","beast_strafing","sonic_blow"]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.deepEqual(g.affixes.map(a=>a.value),[4,4,.04,.20]);
  }
  assert.deepEqual(Array.from(ctx.goibneBootsInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimGoibneBoots());
  assert.deepEqual(get("account").inventory,items);
});

test("owner pipes require verification on display and claim, and leave earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{Ae:{2268:{slot:"head_low"}},
    we:{acid_terror:{},blitz_beat:{},beast_strafing:{},sonic_blow:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.pipeSetInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(inbox.mail[0].attach.gear.length,4);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.pipeSetInbox().pending,0);
  assert.equal(ctx.pipeSetInbox().mail.length,0);
  assert.throws(()=>ctx.claimPipeSet());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimPipeSet();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[2268,2268,2268,2268]);
  assert.equal(new Set(items.map(g=>g.uid)).size,4);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.stat)),[
    ["str","luk","crit","cd","skill"],
    ["dex","luk","crit","cd","skill"],
    ["agi","dex","crit","cd","skill"],
    ["luk","str","crit","cd","skill"]
  ]);
  assert.deepEqual(items.map(g=>g.affixes[4].skill),["acid_terror","blitz_beat","beast_strafing","sonic_blow"]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.deepEqual(g.affixes.map(a=>a.value),[4,4,.04,.04,.20]);
  }
  assert.deepEqual(Array.from(ctx.pipeSetInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimPipeSet());
  assert.deepEqual(get("account").inventory,items);
});

test("owner sniping suits require verification on display and claim, and leave earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{Ae:{2367:{slot:"armor"}},
    we:{acid_terror:{},blitz_beat:{},beast_strafing:{},sonic_blow:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.snipingSuitInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(inbox.mail[0].attach.gear.length,4);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.snipingSuitInbox().pending,0);
  assert.equal(ctx.snipingSuitInbox().mail.length,0);
  assert.throws(()=>ctx.claimSnipingSuits());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimSnipingSuits();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[2367,2367,2367,2367]);
  assert.equal(new Set(items.map(g=>g.uid)).size,4);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.stat)),[
    ["luk","str","cd","skill"],
    ["vit","dex","cd","skill"],
    ["vit","dex","cd","skill"],
    ["str","agi","cd","skill"]
  ]);
  assert.deepEqual(items.map(g=>g.affixes[3].skill),["acid_terror","blitz_beat","beast_strafing","sonic_blow"]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.deepEqual(g.affixes.map(a=>a.value),[4,4,.04,.20]);
  }
  assert.deepEqual(Array.from(ctx.snipingSuitInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimSnipingSuits());
  assert.deepEqual(get("account").inventory,items);
});

test("owner crit sniping suits require verification on display and claim, and leave earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{Ae:{2367:{slot:"armor"}},
    we:{acid_terror:{},blitz_beat:{},beast_strafing:{},sonic_blow:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.snipingSuitCritInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(inbox.mail[0].attach.gear.length,4);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.snipingSuitCritInbox().pending,0);
  assert.equal(ctx.snipingSuitCritInbox().mail.length,0);
  assert.throws(()=>ctx.claimSnipingSuitsCrit());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimSnipingSuitsCrit();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[2367,2367,2367,2367]);
  assert.equal(new Set(items.map(g=>g.uid)).size,4);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.stat)),[
    ["luk","str","cd","crit","skill"],
    ["vit","dex","cd","crit","skill"],
    ["vit","dex","cd","crit","skill"],
    ["str","agi","cd","crit","skill"]
  ]);
  assert.deepEqual(items.map(g=>g.affixes[4].skill),["acid_terror","blitz_beat","beast_strafing","sonic_blow"]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.deepEqual(g.affixes.map(a=>a.value),[4,4,.04,.04,.20]);
  }
  assert.deepEqual(Array.from(ctx.snipingSuitCritInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimSnipingSuitsCrit());
  assert.deepEqual(get("account").inventory,items);
});

test("owner crit goibne greaves require verification on display and claim, and leave earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{Ae:{2419:{slot:"shoes"}},
    we:{acid_terror:{},blitz_beat:{},beast_strafing:{},sonic_blow:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.goibneBootsCritInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(inbox.mail[0].attach.gear.length,4);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.goibneBootsCritInbox().pending,0);
  assert.equal(ctx.goibneBootsCritInbox().mail.length,0);
  assert.throws(()=>ctx.claimGoibneBootsCrit());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimGoibneBootsCrit();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[2419,2419,2419,2419]);
  assert.equal(new Set(items.map(g=>g.uid)).size,4);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.stat)),[
    ["vit","str","cd","crit","skill"],
    ["agi","dex","cd","crit","skill"],
    ["luk","dex","cd","crit","skill"],
    ["str","vit","cd","crit","skill"]
  ]);
  assert.deepEqual(items.map(g=>g.affixes[4].skill),["acid_terror","blitz_beat","beast_strafing","sonic_blow"]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.deepEqual(g.affixes.map(a=>a.value),[4,4,.04,.04,.20]);
  }
  assert.deepEqual(Array.from(ctx.goibneBootsCritInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimGoibneBootsCrit());
  assert.deepEqual(get("account").inventory,items);
});

test("owner heavens drive 7-piece set requires verification on display and claim, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{2333:{slot:"armor"},2234:{slot:"head_top"},5090:{slot:"head_mid"},2268:{slot:"head_low"},2507:{slot:"garment"},2419:{slot:"shoes"},1557:{slot:"weapon"}},
    we:{heavens_drive:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.heavensSetInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(inbox.mail[0].attach.gear.length,7);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.heavensSetInbox().pending,0);
  assert.equal(ctx.heavensSetInbox().mail.length,0);
  assert.throws(()=>ctx.claimHeavensSet());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimHeavensSet();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[2333,2234,5090,2268,2507,2419,1557]);
  assert.equal(new Set(items.map(g=>g.uid)).size,7);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.stat)),[
    ["dex","int","cd","area","skill"],
    ["vit","int","cd","area","skill"],
    ["vit","dex","cd","area","skill"],
    ["agi","int","cd","area","skill"],
    ["dex","vit","cd","area","skill"],
    ["int","vit","cd","area","skill"],
    ["dex","int","cd","area","skill"]
  ]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.equal(g.affixes[4].skill,"heavens_drive");
    assert.deepEqual(g.affixes.map(a=>a.value),[4,4,.04,.04,.20]);
  }
  assert.deepEqual(Array.from(ctx.heavensSetInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimHeavensSet());
  assert.deepEqual(get("account").inventory,items);
});

test("owner sonic and heavens deviruchi hats require verification on display and claim, and leave earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{5038:{slot:"head_top"}},
    we:{sonic_blow:{},heavens_drive:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.deviruchiPairInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(inbox.mail[0].attach.gear.length,2);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.deviruchiPairInbox().pending,0);
  assert.equal(ctx.deviruchiPairInbox().mail.length,0);
  assert.throws(()=>ctx.claimDeviruchiPair());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimDeviruchiPair();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[5038,5038]);
  assert.equal(new Set(items.map(g=>g.uid)).size,2);
  assert.deepEqual(items.map(g=>g.affixes[4].skill),["sonic_blow","heavens_drive"]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.deepEqual(g.affixes.map(a=>a.stat),["str","luk","cd","area","skill"]);
    assert.deepEqual(g.affixes.map(a=>a.value),[4,4,.04,.04,.20]);
  }
  assert.deepEqual(Array.from(ctx.deviruchiPairInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimDeviruchiPair());
  assert.deepEqual(get("account").inventory,items);
});

test("owner asura strike 6-piece set requires verification on display and claim, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{1812:{slot:"weapon"},2114:{slot:"shield"},5090:{slot:"head_mid"},2367:{slot:"armor"},2507:{slot:"garment"},2418:{slot:"shoes"}},
    we:{asura_strike:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.asuraSetInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(inbox.mail[0].attach.gear.length,6);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.asuraSetInbox().pending,0);
  assert.equal(ctx.asuraSetInbox().mail.length,0);
  assert.throws(()=>ctx.claimAsuraSet());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimAsuraSet();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[1812,2114,5090,2367,2507,2418]);
  assert.equal(new Set(items.map(g=>g.uid)).size,6);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.stat)),[
    ["dex","int","cd","crit","skill"],
    ["vit","int","cd","crit","skill"],
    ["vit","luk","cd","spd","skill"],
    ["agi","dex","cd","crit","skill"],
    ["int","dex","cd","hp","skill"],
    ["vit","dex","cd","spd","skill"]
  ]);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.value)),[
    [4,4,.04,.04,.20],
    [4,4,.04,.04,.20],
    [4,4,.04,.04,.20],
    [4,4,.04,.04,.20],
    [4,4,.04,20,.20],
    [4,4,.04,.04,.20]
  ]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.equal(g.affixes[4].skill,"asura_strike");
  }
  assert.deepEqual(Array.from(ctx.asuraSetInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimAsuraSet());
  assert.deepEqual(get("account").inventory,items);
});

test("owner earth spike 8-piece set requires verification on display and claim, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{5038:{slot:"head_top"},2333:{slot:"armor"},2234:{slot:"head_top"},5090:{slot:"head_mid"},2268:{slot:"head_low"},2507:{slot:"garment"},2419:{slot:"shoes"},1557:{slot:"weapon"}},
    we:{earth_spike:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.earthSpikeSetInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(inbox.mail[0].attach.gear.length,8);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.earthSpikeSetInbox().pending,0);
  assert.equal(ctx.earthSpikeSetInbox().mail.length,0);
  assert.throws(()=>ctx.claimEarthSpikeSet());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimEarthSpikeSet();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[5038,2333,2234,5090,2268,2507,2419,1557]);
  assert.equal(new Set(items.map(g=>g.uid)).size,8);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.stat)),[
    ["str","luk","cd","area","skill"],
    ["dex","int","cd","area","skill"],
    ["vit","int","cd","area","skill"],
    ["vit","dex","cd","area","skill"],
    ["agi","int","cd","area","skill"],
    ["dex","vit","cd","area","skill"],
    ["int","vit","cd","area","skill"],
    ["dex","int","cd","area","skill"]
  ]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.equal(g.affixes[4].skill,"earth_spike");
    assert.deepEqual(g.affixes.map(a=>a.value),[4,4,.04,.04,.20]);
  }
  assert.deepEqual(Array.from(ctx.earthSpikeSetInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimEarthSpikeSet());
  assert.deepEqual(get("account").inventory,items);
});

test("owner physical asura strike 7-piece set requires verification on display and claim, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{1812:{slot:"weapon"},2114:{slot:"shield"},5090:{slot:"head_mid"},2268:{slot:"head_low"},2367:{slot:"armor"},2507:{slot:"garment"},2418:{slot:"shoes"}},
    we:{asura_strike:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.asuraPhysSetInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.equal(inbox.mail[0].attach.gear.length,7);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.asuraPhysSetInbox().pending,0);
  assert.equal(ctx.asuraPhysSetInbox().mail.length,0);
  assert.throws(()=>ctx.claimAsuraPhysSet());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimAsuraPhysSet();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[1812,2114,5090,2268,2367,2507,2418]);
  assert.equal(new Set(items.map(g=>g.uid)).size,7);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.stat)),[
    ["vit","str","cd","crit","skill"],
    ["vit","agi","cd","crit","skill"],
    ["vit","luk","cd","spd","skill"],
    ["luk","str","cd","crit","skill"],
    ["agi","str","cd","crit","skill"],
    ["str","luk","cd","hp","skill"],
    ["vit","agi","cd","spd","skill"]
  ]);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.value)),[
    [4,4,.04,.04,.20],
    [4,4,.04,.04,.20],
    [4,4,.04,.04,.20],
    [4,4,.04,.04,.20],
    [4,4,.04,.04,.20],
    [4,4,.04,20,.20],
    [4,4,.04,.04,.20]
  ]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.equal(g.affixes[4].skill,"asura_strike");
  }
  assert.deepEqual(Array.from(ctx.asuraPhysSetInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimAsuraPhysSet());
  assert.deepEqual(get("account").inventory,items);
});

test("owner physical asura deviruchi hat requires verification on display and claim, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{5038:{slot:"head_top"}},
    we:{asura_strike:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.deviruchiAsuraInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.equal(inbox.mail[0].attach.gear.length,1);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.deviruchiAsuraInbox().pending,0);
  assert.equal(ctx.deviruchiAsuraInbox().mail.length,0);
  assert.throws(()=>ctx.claimDeviruchiAsura());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimDeviruchiAsura();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[5038]);
  assert.equal(items[0].tier,4);
  assert.equal(items[0].quality,5);
  assert.equal(items[0].ilvl,72);
  assert.equal(items[0].refine,0);
  assert.deepEqual(items[0].affixes.map(a=>a.stat),["str","vit","cd","crit","skill"]);
  assert.deepEqual(items[0].affixes.map(a=>a.value),[4,4,.04,.04,.20]);
  assert.equal(items[0].affixes[4].skill,"asura_strike");
  assert.deepEqual(Array.from(ctx.deviruchiAsuraInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimDeviruchiAsura());
  assert.deepEqual(get("account").inventory,items);
});

test("owner crit asura cape of ancient lord requires verification on display and claim, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{2507:{slot:"garment"}},
    we:{asura_strike:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.capeAsuraCritInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.equal(inbox.mail[0].attach.gear.length,1);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.capeAsuraCritInbox().pending,0);
  assert.equal(ctx.capeAsuraCritInbox().mail.length,0);
  assert.throws(()=>ctx.claimCapeAsuraCrit());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimCapeAsuraCrit();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[2507]);
  assert.equal(items[0].tier,4);
  assert.equal(items[0].quality,5);
  assert.equal(items[0].ilvl,72);
  assert.equal(items[0].refine,0);
  assert.deepEqual(items[0].affixes.map(a=>a.stat),["str","luk","cd","crit","skill"]);
  assert.deepEqual(items[0].affixes.map(a=>a.value),[4,4,.04,.04,.20]);
  assert.equal(items[0].affixes[4].skill,"asura_strike");
  assert.deepEqual(Array.from(ctx.capeAsuraCritInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimCapeAsuraCrit());
  assert.deepEqual(get("account").inventory,items);
});

test("owner upstream-compliant asura hat and cape pair requires verification on display and claim, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{5038:{slot:"head_top"},2507:{slot:"garment"}},
    we:{asura_strike:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.asuraLegitPairInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.equal(inbox.mail[0].attach.gear.length,2);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.asuraLegitPairInbox().pending,0);
  assert.equal(ctx.asuraLegitPairInbox().mail.length,0);
  assert.throws(()=>ctx.claimAsuraLegitPair());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimAsuraLegitPair();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[5038,2507]);
  assert.equal(new Set(items.map(g=>g.uid)).size,2);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.stat)),[
    ["str","vit","cd","armor","skill"],
    ["str","luk","cd","spd","skill"]
  ]);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.value)),[
    [4,4,.04,1.6,.20],
    [4,4,.04,.04,.20]
  ]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.equal(g.affixes[4].skill,"asura_strike");
  }
  assert.deepEqual(Array.from(ctx.asuraLegitPairInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimAsuraLegitPair());
  assert.deepEqual(get("account").inventory,items);
});

test("owner upstream-compliant ifrit rings pair requires verification on display and claim, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{2678:{slot:"acc"},2679:{slot:"acc"}},
    we:{asura_strike:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.ifritRingsInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.equal(inbox.mail[0].attach.gear.length,2);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.ifritRingsInbox().pending,0);
  assert.equal(ctx.ifritRingsInbox().mail.length,0);
  assert.throws(()=>ctx.claimIfritRings());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimIfritRings();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[2678,2679]);
  assert.equal(new Set(items.map(g=>g.uid)).size,2);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.stat)),[
    ["str","agi","cd","armor","skill"],
    ["vit","luk","cd","spd","skill"]
  ]);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.value)),[
    [4,4,.04,1.6,.20],
    [4,4,.04,.04,.20]
  ]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.equal(g.affixes[4].skill,"asura_strike");
  }
  assert.deepEqual(Array.from(ctx.ifritRingsInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimIfritRings());
  assert.deepEqual(get("account").inventory,items);
});

test("owner 16-class upstream-compliant ifrit ring bundle requires verification, avoids duplicate stats and discovery, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  const expectedSkills=[
    "pierce","grand_cross","meteor_storm","earth_spike",
    "beast_strafing","arrow_vulcan","arrow_vulcan","magnus_exorcismus",
    "sonic_blow","back_stab","axe_tornado","acid_terror",
    "falling_star","esma","kunai","tracking"
  ];
  Object.assign(ctx,{
    Ae:{2678:{slot:"acc"},2679:{slot:"acc"}},
    we:Object.fromEntries(expectedSkills.map(s=>[s,{}])),
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.allJobRingsInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.equal(inbox.mail[0].attach.gear.length,32);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.allJobRingsInbox().pending,0);
  assert.equal(ctx.allJobRingsInbox().mail.length,0);
  assert.throws(()=>ctx.claimAllJobRings());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimAllJobRings();
  const items=get("account").inventory;
  assert.equal(items.length,32);
  assert.equal(new Set(items.map(g=>g.uid)).size,32);
  const allowedS4=new Map([["hp",20],["armor",1.6],["spd",.04],["flee",.04]]);
  const primarySet=new Set(["str","agi","vit","int","dex","luk"]);
  for(let i=0;i<16;i++){
    const f=items[i*2],r=items[i*2+1];
    assert.equal(f.itemId,2678);
    assert.equal(r.itemId,2679);
    const pairPrimaries=[f.affixes[0].stat,f.affixes[1].stat,r.affixes[0].stat,r.affixes[1].stat];
    assert.equal(new Set(pairPrimaries).size,4);
    for(const st of pairPrimaries)assert.ok(primarySet.has(st));
    for(const g of [f,r]){
      assert.equal(g.tier,4);
      assert.equal(g.quality,5);
      assert.equal(g.ilvl,72);
      assert.equal(g.refine,0);
      assert.equal(g.affixes[0].value,4);
      assert.equal(g.affixes[1].value,4);
      assert.equal(g.affixes[2].stat,"cd");
      assert.equal(g.affixes[2].value,.04);
      assert.notEqual(g.affixes[3].stat,"discovery");
      assert.equal(g.affixes[3].value,allowedS4.get(g.affixes[3].stat));
      assert.equal(g.affixes[4].stat,"skill");
      assert.equal(g.affixes[4].skill,expectedSkills[i]);
      assert.equal(g.affixes[4].value,.20);
    }
  }
  assert.deepEqual(Array.from(ctx.allJobRingsInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimAllJobRings());
  assert.deepEqual(get("account").inventory,items);
});

test("owner creator 9-piece BiS set and 150 sphinx cards require verification, follow upstream pools, and leave earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{1528:{slot:"weapon"},2115:{slot:"shield"},5038:{slot:"head_top"},2234:{slot:"head_top"},5090:{slot:"head_mid"},2292:{slot:"head_low"},2367:{slot:"armor"},2507:{slot:"garment"},2418:{slot:"shoes"}},
    we:{acid_terror:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.creatorBiSInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.equal(inbox.mail[0].attach.gear.length,9);
  assert.deepEqual(Object.entries(inbox.mail[0].attach.cards),[["4126",50],["4138",50],["4148",50]]);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.creatorBiSInbox().pending,0);
  assert.equal(ctx.creatorBiSInbox().mail.length,0);
  assert.throws(()=>ctx.claimCreatorBiS());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimCreatorBiS();
  const account=get("account");
  const items=account.inventory;
  assert.deepEqual(items.map(g=>g.itemId),[1528,2115,5038,2234,5090,2292,2367,2507,2418]);
  assert.equal(new Set(items.map(g=>g.uid)).size,9);
  const allowedStats=new Set(["int","dex","vit","agi"]);
  const allowedS4=new Map([["hp",20],["armor",1.6],["spd",.04],["flee",.04]]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.ok(allowedStats.has(g.affixes[0].stat));
    assert.ok(allowedStats.has(g.affixes[1].stat));
    assert.notEqual(g.affixes[0].stat,g.affixes[1].stat);
    assert.equal(g.affixes[0].value,4);
    assert.equal(g.affixes[1].value,4);
    assert.equal(g.affixes[2].stat,"cd");
    assert.equal(g.affixes[2].value,.04);
    assert.notEqual(g.affixes[3].stat,"discovery");
    assert.equal(g.affixes[3].value,allowedS4.get(g.affixes[3].stat));
    assert.equal(g.affixes[4].stat,"skill");
    assert.equal(g.affixes[4].skill,"acid_terror");
    assert.equal(g.affixes[4].value,.20);
  }
  for(const id of [4148,4126,4138])assert.equal(account.cards[id],50);
  assert.deepEqual(Array.from(ctx.creatorBiSInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimCreatorBiS());
  assert.deepEqual(get("account"),account);
});

test("owner sniper 10-piece BiS set (with rings) requires verification, follows upstream pools, excludes STR/INT/discovery, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{1722:{slot:"weapon"},5038:{slot:"head_top"},2234:{slot:"head_top"},5090:{slot:"head_mid"},2292:{slot:"head_low"},2367:{slot:"armor"},2507:{slot:"garment"},2418:{slot:"shoes"},2678:{slot:"acc"},2679:{slot:"acc"}},
    we:{beast_strafing:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.sniperBiSInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.equal(inbox.mail[0].attach.gear.length,10);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.sniperBiSInbox().pending,0);
  assert.equal(ctx.sniperBiSInbox().mail.length,0);
  assert.throws(()=>ctx.claimSniperBiS());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimSniperBiS();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[1722,5038,2234,5090,2292,2367,2507,2418,2678,2679]);
  assert.equal(new Set(items.map(g=>g.uid)).size,10);
  const allowedStats=new Set(["dex","luk","agi","vit"]);
  const allowedS4=new Map([["hp",20],["armor",1.6],["spd",.04],["flee",.04]]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.ok(allowedStats.has(g.affixes[0].stat));
    assert.ok(allowedStats.has(g.affixes[1].stat));
    assert.notEqual(g.affixes[0].stat,g.affixes[1].stat);
    assert.equal(g.affixes[0].value,4);
    assert.equal(g.affixes[1].value,4);
    assert.equal(g.affixes[2].stat,"cd");
    assert.equal(g.affixes[2].value,.04);
    assert.notEqual(g.affixes[3].stat,"discovery");
    assert.equal(g.affixes[3].value,allowedS4.get(g.affixes[3].stat));
    assert.equal(g.affixes[4].stat,"skill");
    assert.equal(g.affixes[4].skill,"beast_strafing");
    assert.equal(g.affixes[4].value,.20);
  }
  assert.deepEqual(Array.from(ctx.sniperBiSInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimSniperBiS());
  assert.deepEqual(get("account").inventory,items);
});

test("owner creator BiS rings pair requires verification, follows upstream pools, excludes STR/LUK/discovery, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{2678:{slot:"acc"},2679:{slot:"acc"}},
    we:{acid_terror:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.creatorBiSRingsInbox();
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.equal(inbox.mail[0].attach.gear.length,2);
  assert.equal(inbox.pending,oldIds.length+1);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.creatorBiSRingsInbox().pending,0);
  assert.equal(ctx.creatorBiSRingsInbox().mail.length,0);
  assert.throws(()=>ctx.claimCreatorBiSRings());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimCreatorBiSRings();
  const items=get("account").inventory;
  assert.deepEqual(items.map(g=>g.itemId),[2678,2679]);
  assert.equal(new Set(items.map(g=>g.uid)).size,2);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.stat)),[
    ["int","dex","cd","armor","skill"],
    ["vit","agi","cd","spd","skill"]
  ]);
  assert.deepEqual(items.map(g=>g.affixes.map(a=>a.value)),[
    [4,4,.04,1.6,.20],
    [4,4,.04,.04,.20]
  ]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.equal(g.affixes[4].skill,"acid_terror");
  }
  assert.deepEqual(Array.from(ctx.creatorBiSRingsInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimCreatorBiSRings());
  assert.deepEqual(get("account").inventory,items);
});

test("owner high priest, soul linker, and ninja 11-piece BiS sets require verification, follow upstream pools, exclude STR/LUK/discovery, and leave earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{1557:{slot:"weapon"},1613:{slot:"weapon"},13001:{slot:"weapon"},2115:{slot:"shield"},5038:{slot:"head_top"},2234:{slot:"head_top"},5090:{slot:"head_mid"},2292:{slot:"head_low"},2353:{slot:"armor"},2367:{slot:"armor"},2507:{slot:"garment"},2418:{slot:"shoes"},2678:{slot:"acc"},2679:{slot:"acc"}},
    we:{magnus_exorcismus:{},esma:{},lightning_strike:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.ninjaThunderBiSInbox();
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.equal(inbox.mail[0].attach.gear.length,11);
  assert.equal(inbox.mail[1].attach.gear.length,11);
  assert.equal(inbox.mail[2].attach.gear.length,11);
  const oldIds=Array.from(inbox.mail.slice(3),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.ninjaThunderBiSInbox().pending,0);
  assert.equal(ctx.ninjaThunderBiSInbox().mail.length,0);
  assert.throws(()=>ctx.claimHighPriestBiS());
  assert.throws(()=>ctx.claimSoulLinkerBiS());
  assert.throws(()=>ctx.claimNinjaThunderBiS());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimHighPriestBiS();
  ctx.claimSoulLinkerBiS();
  ctx.claimNinjaThunderBiS();
  const items=get("account").inventory;
  assert.equal(items.length,33);
  assert.equal(new Set(items.map(g=>g.uid)).size,33);
  assert.deepEqual(items.slice(0,11).map(g=>g.itemId),[1557,2115,5038,2234,5090,2292,2353,2507,2418,2678,2679]);
  assert.deepEqual(items.slice(11,22).map(g=>g.itemId),[1613,2115,5038,2234,5090,2292,2367,2507,2418,2678,2679]);
  assert.deepEqual(items.slice(22,33).map(g=>g.itemId),[13001,2115,5038,2234,5090,2292,2367,2507,2418,2678,2679]);
  const allowedStats=new Set(["int","dex","vit","agi"]);
  const allowedS4=new Map([["hp",20],["armor",1.6],["spd",.04],["flee",.04]]);
  items.forEach((g,idx)=>{
    const expectedSkill=idx<11?"magnus_exorcismus":idx<22?"esma":"lightning_strike";
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.ok(allowedStats.has(g.affixes[0].stat));
    assert.ok(allowedStats.has(g.affixes[1].stat));
    assert.notEqual(g.affixes[0].stat,g.affixes[1].stat);
    assert.equal(g.affixes[0].value,4);
    assert.equal(g.affixes[1].value,4);
    assert.equal(g.affixes[2].stat,"cd");
    assert.equal(g.affixes[2].value,.04);
    assert.notEqual(g.affixes[3].stat,"discovery");
    assert.equal(g.affixes[3].value,allowedS4.get(g.affixes[3].stat));
    assert.equal(g.affixes[4].stat,"skill");
    assert.equal(g.affixes[4].skill,expectedSkill);
    assert.equal(g.affixes[4].value,.20);
  });
  assert.deepEqual(Array.from(ctx.ninjaThunderBiSInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimHighPriestBiS());
  assert.throws(()=>ctx.claimSoulLinkerBiS());
  assert.throws(()=>ctx.claimNinjaThunderBiS());
  assert.deepEqual(get("account").inventory,items);
});

test("owner clown, gypsy, lord knight, and paladin BiS sets require verification, follow upstream pools, exclude unused stats and discovery, and leave earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{1913:{slot:"weapon"},1964:{slot:"weapon"},1466:{slot:"weapon"},1138:{slot:"weapon"},2115:{slot:"shield"},5038:{slot:"head_top"},2234:{slot:"head_top"},5090:{slot:"head_mid"},2292:{slot:"head_low"},2367:{slot:"armor"},2353:{slot:"armor"},2507:{slot:"garment"},2418:{slot:"shoes"},2678:{slot:"acc"},2679:{slot:"acc"}},
    we:{arrow_vulcan:{},pierce:{},holy_cross:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.paladinBiSInbox();
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.deepEqual(Array.from(inbox.mail.slice(0,4),l=>l.attach.gear.length),[11,10,11,11]);
  const oldIds=Array.from(inbox.mail.slice(4),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.paladinBiSInbox().pending,0);
  assert.equal(ctx.paladinBiSInbox().mail.length,0);
  assert.throws(()=>ctx.claimClownBiS());
  assert.throws(()=>ctx.claimGypsyBiS());
  assert.throws(()=>ctx.claimLordKnightBiS());
  assert.throws(()=>ctx.claimPaladinBiS());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimClownBiS();
  ctx.claimGypsyBiS();
  ctx.claimLordKnightBiS();
  ctx.claimPaladinBiS();
  const items=get("account").inventory;
  assert.equal(items.length,43);
  assert.equal(new Set(items.map(g=>g.uid)).size,43);
  assert.deepEqual(items.slice(0,11).map(g=>g.itemId),[1913,2115,5038,2234,5090,2292,2367,2507,2418,2678,2679]);
  assert.deepEqual(items.slice(11,22).map(g=>g.itemId),[1964,2115,5038,2234,5090,2292,2367,2507,2418,2678,2679]);
  assert.deepEqual(items.slice(22,32).map(g=>g.itemId),[1466,5038,2234,5090,2292,2367,2507,2418,2678,2679]);
  assert.deepEqual(items.slice(32,43).map(g=>g.itemId),[1138,2115,5038,2234,5090,2292,2353,2507,2418,2678,2679]);
  const bardStats=new Set(["dex","int","agi","vit"]);
  const meleeStats=new Set(["str","vit","agi","luk"]);
  const allowedS4=new Map([["hp",20],["armor",1.6],["spd",.04],["flee",.04]]);
  items.forEach((g,idx)=>{
    const expectedSkill=idx<22?"arrow_vulcan":idx<32?"pierce":"holy_cross";
    const statsAllowed=idx<22?bardStats:meleeStats;
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.ok(statsAllowed.has(g.affixes[0].stat));
    assert.ok(statsAllowed.has(g.affixes[1].stat));
    assert.notEqual(g.affixes[0].stat,g.affixes[1].stat);
    assert.equal(g.affixes[0].value,4);
    assert.equal(g.affixes[1].value,4);
    assert.equal(g.affixes[2].stat,"cd");
    assert.equal(g.affixes[2].value,.04);
    assert.notEqual(g.affixes[3].stat,"discovery");
    assert.equal(g.affixes[3].value,allowedS4.get(g.affixes[3].stat));
    assert.equal(g.affixes[4].stat,"skill");
    assert.equal(g.affixes[4].skill,expectedSkill);
    assert.equal(g.affixes[4].value,.20);
  });
  assert.deepEqual(Array.from(ctx.paladinBiSInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimClownBiS());
  assert.throws(()=>ctx.claimGypsyBiS());
  assert.throws(()=>ctx.claimLordKnightBiS());
  assert.throws(()=>ctx.claimPaladinBiS());
  assert.deepEqual(get("account").inventory,items);
});

test("owner 13-class non-duplicate clear-build 4-mail bundle requires verification, mixes pipe/welding & boots, excludes discovery, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  const slots={1138:"weapon",1557:"weapon",1813:"weapon",1613:"weapon",1304:"weapon",1722:"weapon",1262:"weapon",1265:"weapon",13303:"weapon",13160:"weapon",2115:"shield",5038:"head_top",2234:"head_top",5090:"head_mid",2268:"head_low",2292:"head_low",2367:"armor",2353:"armor",2507:"garment",2515:"garment",2418:"shoes",2419:"shoes",2678:"acc",2679:"acc"};
  const skills=["bowling_bash","grand_cross","finger_offensive","storm_gust","heavens_drive","axe_tornado","phantasmic_arrow","grimtooth","raid","solar_burst","estin","huuma","desperado"];
  Object.assign(ctx,{
    Ae:Object.fromEntries(Object.entries(slots).map(([id,slot])=>[id,{slot}])),
    we:Object.fromEntries(skills.map(s=>[s,{}])),
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.clearGroup4Inbox();
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.deepEqual(Array.from(inbox.mail.slice(0,4),l=>l.attach.gear.length),[42,31,33,33]);
  const oldIds=Array.from(inbox.mail.slice(4),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.clearGroup4Inbox().pending,0);
  assert.equal(ctx.clearGroup4Inbox().mail.length,0);
  assert.throws(()=>ctx.claimClearGroup1());
  assert.throws(()=>ctx.claimClearGroup2());
  assert.throws(()=>ctx.claimClearGroup3());
  assert.throws(()=>ctx.claimClearGroup4());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimClearGroup1();
  ctx.claimClearGroup2();
  ctx.claimClearGroup3();
  ctx.claimClearGroup4();
  const items=get("account").inventory;
  assert.equal(items.length,139);
  assert.equal(new Set(items.map(g=>g.uid)).size,139);
  assert.ok(items.some(g=>g.itemId===2268));
  assert.ok(items.some(g=>g.itemId===2292));
  assert.ok(items.some(g=>g.itemId===2418));
  assert.ok(items.some(g=>g.itemId===2419));
  const allowedS4=new Map([["hp",20],["armor",1.6],["spd",.04],["flee",.04]]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.notEqual(g.affixes[0].stat,g.affixes[1].stat);
    assert.equal(g.affixes[0].value,4);
    assert.equal(g.affixes[1].value,4);
    assert.equal(g.affixes[2].stat,"cd");
    assert.equal(g.affixes[2].value,.04);
    assert.notEqual(g.affixes[3].stat,"discovery");
    assert.equal(g.affixes[3].value,allowedS4.get(g.affixes[3].stat));
    assert.equal(g.affixes[4].stat,"skill");
    assert.ok(skills.includes(g.affixes[4].skill));
    assert.equal(g.affixes[4].value,.20);
  }
  assert.deepEqual(Array.from(ctx.clearGroup4Inbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimClearGroup1());
  assert.throws(()=>ctx.claimClearGroup2());
  assert.throws(()=>ctx.claimClearGroup3());
  assert.throws(()=>ctx.claimClearGroup4());
  assert.deepEqual(get("account").inventory,items);
});

test("owner high wizard, whitesmith, and gunslinger bossing BiS sets require verification, exclude unused stats and discovery, and leave earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{1613:{slot:"weapon"},1528:{slot:"weapon"},13160:{slot:"weapon"},2115:{slot:"shield"},5038:{slot:"head_top"},2234:{slot:"head_top"},5090:{slot:"head_mid"},2268:{slot:"head_low"},2292:{slot:"head_low"},2353:{slot:"armor"},2367:{slot:"armor"},2507:{slot:"garment"},2418:{slot:"shoes"},2419:{slot:"shoes"},2678:{slot:"acc"},2679:{slot:"acc"}},
    we:{meteor_storm:{},mammonite:{},tracking:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.gunslingerBossInbox();
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.deepEqual(Array.from(inbox.mail.slice(0,3),l=>l.attach.gear.length),[10,11,11]);
  const oldIds=Array.from(inbox.mail.slice(3),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.gunslingerBossInbox().pending,0);
  assert.equal(ctx.gunslingerBossInbox().mail.length,0);
  assert.throws(()=>ctx.claimHighWizardBoss());
  assert.throws(()=>ctx.claimWhitesmithBoss());
  assert.throws(()=>ctx.claimGunslingerBoss());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimHighWizardBoss();
  ctx.claimWhitesmithBoss();
  ctx.claimGunslingerBoss();
  const items=get("account").inventory;
  assert.equal(items.length,32);
  assert.equal(new Set(items.map(g=>g.uid)).size,32);
  const hwStats=new Set(["int","dex","vit","agi"]);
  const wsStats=new Set(["str","vit","luk","agi"]);
  const gsStats=new Set(["dex","luk","agi","vit"]);
  const allowedS4=new Map([["hp",20],["armor",1.6],["spd",.04],["flee",.04]]);
  items.forEach((g,idx)=>{
    const expectedSkill=idx<11?"meteor_storm":idx<22?"mammonite":"tracking";
    const statsAllowed=idx<11?hwStats:idx<22?wsStats:gsStats;
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.ok(statsAllowed.has(g.affixes[0].stat));
    assert.ok(statsAllowed.has(g.affixes[1].stat));
    assert.notEqual(g.affixes[0].stat,g.affixes[1].stat);
    assert.equal(g.affixes[0].value,4);
    assert.equal(g.affixes[1].value,4);
    assert.equal(g.affixes[2].stat,"cd");
    assert.equal(g.affixes[2].value,.04);
    assert.notEqual(g.affixes[3].stat,"discovery");
    assert.equal(g.affixes[3].value,allowedS4.get(g.affixes[3].stat));
    assert.equal(g.affixes[4].stat,"skill");
    assert.equal(g.affixes[4].skill,expectedSkill);
    assert.equal(g.affixes[4].value,.20);
  });
  assert.deepEqual(Array.from(ctx.gunslingerBossInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimHighWizardBoss());
  assert.throws(()=>ctx.claimWhitesmithBoss());
  assert.throws(()=>ctx.claimGunslingerBoss());
  assert.deepEqual(get("account").inventory,items);
});

test("owner remaining 3 bossing sets and sage shield require verification, exclude unused stats and discovery, and leave earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{1262:{slot:"weapon"},1265:{slot:"weapon"},1813:{slot:"weapon"},2115:{slot:"shield"},5038:{slot:"head_top"},2234:{slot:"head_top"},5090:{slot:"head_mid"},2268:{slot:"head_low"},2292:{slot:"head_low"},2367:{slot:"armor"},2507:{slot:"garment"},2515:{slot:"garment"},2418:{slot:"shoes"},2419:{slot:"shoes"},2678:{slot:"acc"},2679:{slot:"acc"}},
    we:{sonic_blow:{},back_stab:{},falling_star:{},earth_spike:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.profShieldBossInbox();
  assert.equal(new Set(Array.from(inbox.mail,letter=>letter.id)).size,inbox.mail.length);
  assert.deepEqual(Array.from(inbox.mail.slice(0,4),l=>l.attach.gear.length),[1,11,11,10]);
  const oldIds=Array.from(inbox.mail.slice(4),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.profShieldBossInbox().pending,0);
  assert.equal(ctx.profShieldBossInbox().mail.length,0);
  assert.throws(()=>ctx.claimSinCrossBoss());
  assert.throws(()=>ctx.claimStalkerBoss());
  assert.throws(()=>ctx.claimStarGladBoss());
  assert.throws(()=>ctx.claimProfShieldBoss());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimSinCrossBoss();
  ctx.claimStalkerBoss();
  ctx.claimStarGladBoss();
  ctx.claimProfShieldBoss();
  const items=get("account").inventory;
  assert.equal(items.length,33);
  assert.equal(new Set(items.map(g=>g.uid)).size,33);
  const sinStats=new Set(["str","luk","agi","vit"]);
  const stkStats=new Set(["str","dex","agi","vit"]);
  const sgStats=new Set(["str","vit","agi","luk"]);
  const profStats=new Set(["int","dex"]);
  const allowedS4=new Map([["hp",20],["armor",1.6],["spd",.04],["flee",.04]]);
  items.forEach((g,idx)=>{
    const expectedSkill=idx<10?"sonic_blow":idx<21?"back_stab":idx<32?"falling_star":"earth_spike";
    const statsAllowed=idx<10?sinStats:idx<21?stkStats:idx<32?sgStats:profStats;
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.ok(statsAllowed.has(g.affixes[0].stat));
    assert.ok(statsAllowed.has(g.affixes[1].stat));
    assert.notEqual(g.affixes[0].stat,g.affixes[1].stat);
    assert.equal(g.affixes[0].value,4);
    assert.equal(g.affixes[1].value,4);
    assert.equal(g.affixes[2].stat,"cd");
    assert.equal(g.affixes[2].value,.04);
    assert.notEqual(g.affixes[3].stat,"discovery");
    assert.equal(g.affixes[3].value,allowedS4.get(g.affixes[3].stat));
    assert.equal(g.affixes[4].stat,"skill");
    assert.equal(g.affixes[4].skill,expectedSkill);
    assert.equal(g.affixes[4].value,.20);
  });
  assert.deepEqual(Array.from(ctx.profShieldBossInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimSinCrossBoss());
  assert.throws(()=>ctx.claimStalkerBoss());
  assert.throws(()=>ctx.claimStarGladBoss());
  assert.throws(()=>ctx.claimProfShieldBoss());
  assert.deepEqual(get("account").inventory,items);
});

test("owner champion missing bossing gear (valkyrie shield + crown) requires verification, excludes int/dex/discovery, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    Ae:{2115:{slot:"shield"},2234:{slot:"head_top"}},
    we:{asura_strike:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.champBossMissingInbox();
  assert.equal(inbox.mail[0].attach.gear.length,2);
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.champBossMissingInbox().pending,0);
  assert.equal(ctx.champBossMissingInbox().mail.length,0);
  assert.throws(()=>ctx.claimChampBossMissing());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimChampBossMissing();
  const items=get("account").inventory;
  assert.equal(items.length,2);
  assert.deepEqual(items.map(g=>g.itemId),[2115,2234]);
  const allowedStats=new Set(["str","vit","luk"]);
  const allowedS4=new Map([["armor",1.6],["spd",.04]]);
  for(const g of items){
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.ok(allowedStats.has(g.affixes[0].stat));
    assert.ok(allowedStats.has(g.affixes[1].stat));
    assert.notEqual(g.affixes[0].stat,g.affixes[1].stat);
    assert.equal(g.affixes[0].value,4);
    assert.equal(g.affixes[1].value,4);
    assert.equal(g.affixes[2].stat,"cd");
    assert.equal(g.affixes[2].value,.04);
    assert.notEqual(g.affixes[3].stat,"discovery");
    assert.equal(g.affixes[3].value,allowedS4.get(g.affixes[3].stat));
    assert.equal(g.affixes[4].stat,"skill");
    assert.equal(g.affixes[4].skill,"asura_strike");
    assert.equal(g.affixes[4].value,.20);
  }
  assert.deepEqual(Array.from(ctx.champBossMissingInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimChampBossMissing());
  assert.deepEqual(get("account").inventory,items);
});

test("owner 14-piece welding mask upgrade parcel requires verification, follows upstream pools, excludes unused stats and discovery, and leaves earlier gifts intact",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  const expectedSkills=["asura_strike","earth_spike","mammonite","tracking","sonic_blow","falling_star","bowling_bash","storm_gust","axe_tornado","phantasmic_arrow","grimtooth","solar_burst","estin","huuma"];
  Object.assign(ctx,{
    Ae:{2292:{slot:"head_low"}},
    we:Object.fromEntries(expectedSkills.map(s=>[s,{}])),
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.weldingSwapInbox();
  assert.equal(inbox.mail[0].attach.gear.length,14);
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.weldingSwapInbox().pending,0);
  assert.equal(ctx.weldingSwapInbox().mail.length,0);
  assert.throws(()=>ctx.claimWeldingSwap());
  assert.equal(get("account").inventory.length,0);
  ctx.$wQ0Z=()=>true;
  ctx.claimWeldingSwap();
  const items=get("account").inventory;
  assert.equal(items.length,14);
  assert.deepEqual(items.map(g=>g.affixes[4].skill),expectedSkills);
  const magicSkills=new Set(["earth_spike","storm_gust","estin"]);
  items.forEach((g,idx)=>{
    assert.equal(g.itemId,2292);
    assert.equal(g.tier,4);
    assert.equal(g.quality,5);
    assert.equal(g.ilvl,72);
    assert.equal(g.refine,0);
    assert.notEqual(g.affixes[0].stat,g.affixes[1].stat);
    assert.equal(g.affixes[0].value,4);
    assert.equal(g.affixes[1].value,4);
    assert.equal(g.affixes[2].stat,"cd");
    assert.equal(g.affixes[2].value,.04);
    assert.notEqual(g.affixes[3].stat,"discovery");
    if(idx<6){
      assert.equal(g.affixes[3].stat,"armor");
      assert.equal(g.affixes[3].value,1.6);
    }else{
      assert.equal(g.affixes[3].stat,"spd");
      assert.equal(g.affixes[3].value,.04);
    }
    if(magicSkills.has(g.affixes[4].skill)){
      assert.ok(!["str","luk"].includes(g.affixes[0].stat)&&!["str","luk"].includes(g.affixes[1].stat));
    }else{
      assert.ok(!["int"].includes(g.affixes[0].stat)&&!["int"].includes(g.affixes[1].stat));
    }
    assert.equal(g.affixes[4].value,.20);
  });
  assert.deepEqual(Array.from(ctx.weldingSwapInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimWeldingSwap());
  assert.deepEqual(get("account").inventory,items);
});

test("owner 100x cards + jewels (+10 reserve) supply require verification and claim cleanly",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  const supplySkills=["bowling_bash","grand_cross","meteor_storm","earth_spike","beast_strafe","arrow_vulcan","magnus_exorcismus","asura_strike","sonic_blow","back_stab","mammonite","acid_terror","falling_star","esma","kunai","tracking"];
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:{1138:{slot:"weapon"},1613:{slot:"weapon"},1557:{slot:"weapon"},1722:{slot:"weapon"},1913:{slot:"weapon"},1964:{slot:"weapon"},1813:{slot:"weapon"},1262:{slot:"weapon"},1265:{slot:"weapon"},1304:{slot:"weapon"},1528:{slot:"weapon"},13303:{slot:"weapon"},13160:{slot:"weapon"},2115:{slot:"shield"},5038:{slot:"head_top"},2234:{slot:"head_top"},5090:{slot:"head_mid"},2292:{slot:"head_low"},2367:{slot:"armor"},2353:{slot:"armor"},2507:{slot:"garment"},2515:{slot:"garment"},2418:{slot:"shoes"},2419:{slot:"shoes"},2678:{slot:"acc"},2679:{slot:"acc"}},
    we:Object.fromEntries(supplySkills.map(s=>[s,{}])),
    skillJewels:{lookup:()=>({dmg:true,utils:["haste","area"]})},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.loadoutSupplyInbox();
  const expectedCards = new Set(LOADOUT_JOBS.flatMap(job =>
    ["clear", "boss", "raid"].flatMap(mode => Object.values(job.modes[mode].cards).flat())));
  const supplied = Array.from(inbox.mail[0].attach.cards);
  assert.ok(expectedCards.has(4137));
  assert.equal(supplied.length,expectedCards.size);
  assert.deepEqual(new Set(supplied.map(card=>card.id)),expectedCards);
  assert.ok(supplied.every(card=>card.count===100));
  assert.equal(inbox.mail[1].attach.gear.length,7);
  const oldIds=Array.from(inbox.mail.slice(2),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.loadoutSupplyInbox().pending,0);
  assert.throws(()=>ctx.claimBossShared());
  assert.throws(()=>ctx.claimLoadoutSupply());
  ctx.$wQ0Z=()=>true;
  ctx.claimBossShared();
  ctx.claimLoadoutSupply();
  const acc=get("account");
  assert.equal(acc.inventory.length,7);
  assert.equal(acc.cards[4140],100);
  assert.equal(acc.cards[4147],100);
  assert.equal(acc.jewels["b.dr.4"],17*3*3+10);
  assert.equal(acc.jewels["b.hp.4"],17*3*3+10);
  assert.equal(acc.jewels["o.cd.4"],17*3*3+10);
  assert.deepEqual(Array.from(ctx.loadoutSupplyInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimBossShared());
  assert.throws(()=>ctx.claimLoadoutSupply());
});

test("owner builds.html v2.9+ abyss alt gear (12 pcs) requires verification and claims cleanly",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  const skills=["bowling_bash","pierce","grand_cross","holy_cross","storm_gust","meteor_storm","esma","beast_strafe","tracking","desperado"];
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:{13420:{slot:"weapon"},1648:{slot:"weapon"},2527:{slot:"garment"},13152:{slot:"weapon"}},
    we:Object.fromEntries(skills.map(s=>[s,{}])),
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.abyssAltInbox();
  assert.equal(inbox.mail[0].attach.gear.length,12);
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.abyssAltInbox().pending,0);
  assert.throws(()=>ctx.claimAbyssAlt());
  ctx.$wQ0Z=()=>true;
  ctx.claimAbyssAlt();
  const items=get("account").inventory;
  assert.equal(items.length,12);
  assert.deepEqual(Array.from(ctx.abyssAltInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimAbyssAlt());
});

test("owner stalker daggers (4 pcs: 1228, 13046, 1234) require verification and claim cleanly",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:{1228:{slot:"weapon"},13046:{slot:"weapon"},1234:{slot:"weapon"}},
    we:{back_stab:{},raid:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.stalkerDaggersInbox();
  assert.equal(inbox.mail[0].attach.gear.length,4);
  const oldIds=Array.from(inbox.mail.slice(1),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.stalkerDaggersInbox().pending,0);
  assert.throws(()=>ctx.claimStalkerDaggers());
  ctx.$wQ0Z=()=>true;
  ctx.claimStalkerDaggers();
  const items=get("account").inventory;
  assert.equal(items.length,4);
  assert.deepEqual(items.map(g=>g.itemId),[1228,1228,13046,1234]);
  assert.deepEqual(Array.from(ctx.stalkerDaggersInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimStalkerDaggers());
});

test("owner v2.9.10 LK spears and Stalker stiletto (4 pcs) require verification and claim cleanly",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:{1477:{slot:"weapon"},1416:{slot:"weapon"},1216:{slot:"weapon"}},
    we:{pierce:{},back_stab:{},raid:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.customInbox();
  assert.equal(inbox.mail[20].attach.gear.length,4);
  const oldIds=Array.from(inbox.mail.filter((_,idx)=>idx!==20),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2910Weapons());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2910Weapons();
  const items=get("account").inventory;
  assert.equal(items.length,4);
  assert.deepEqual(items.map(g=>g.itemId),[1477,1416,1216,1216]);
  assert.deepEqual(Array.from(ctx.customInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimV2910Weapons());
});

test("owner v2.9.14 Raid weapons (1558, 13301) and cards (4099, 4112) require verification and claim cleanly",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:{1558:{slot:"weapon"},13301:{slot:"weapon"}},
    we:{heavens_drive:{},earth_spike:{},magnus_exorcismus:{},huuma:{},kunai:{}},
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.customInbox();
  assert.equal(inbox.mail[19].attach.gear.length,5);
  assert.deepEqual({...inbox.mail[19].attach.cards},{4099:100,4112:100});
  const oldIds=Array.from(inbox.mail.filter((_,idx)=>idx!==19),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2914Raid());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2914Raid();
  const acc=get("account");
  assert.deepEqual(acc.inventory.map(g=>g.itemId),[1558,1558,1558,13301,13301]);
  assert.equal(acc.cards[4099],100);
  assert.equal(acc.cards[4112],100);
  assert.deepEqual(Array.from(ctx.customInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimV2914Raid());
});

test("dismissCustomParcel removes broken or unwanted owner mail without claiming items",()=>{
  const {ctx,get}=fixture();
  Object.assign(ctx,{LOADOUT_JOBS});
  const before=ctx.customInbox();
  const target=before.mail[0];
  assert.ok(ctx.dismissCustomParcel(target.id));
  const after=ctx.customInbox();
  assert.equal(after.mail.length,before.mail.length-1);
  assert.ok(!after.mail.some(letter=>letter.id===target.id));
  const acc=get("account");
  assert.equal(acc.inventory.length,0);
  assert.equal(ctx.dismissCustomParcel(999999999),false);
});

test("owner v2.10.0 Turtle Island 7 cards x100 require verification and claim cleanly",()=>{
  const {ctx,get}=fixture();
  const turtleIds=[4305,4246,4331,4319,4220,4311,4315];
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Zt:Object.fromEntries(turtleIds.map(id=>[id,{id}]))});
  const inbox=ctx.customInbox();
  assert.deepEqual({...inbox.mail[18].attach.cards},Object.fromEntries(turtleIds.map(id=>[id,100])));
  const oldIds=Array.from(inbox.mail.filter((_,idx)=>idx!==18),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2100TurtleCards());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2100TurtleCards();
  const acc=get("account");
  for(const id of turtleIds)assert.equal(acc.cards[id],100);
  assert.deepEqual(Array.from(ctx.customInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimV2100TurtleCards());
});

test("owner v2.10.7 32 valid headgears (2212, 5113, 18893) require verification and claim cleanly",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  const skills=["bowling_bash","grand_cross","phantasmic_arrow","arrow_vulcan","finger_offensive","grimtooth","raid","axe_tornado","acid_terror","solar_burst","huuma","desperado","storm_gust","heavens_drive","magnus_exorcismus","estin","sonic_blow","meteor_storm","earth_spike","beast_strafe","asura_strike","back_stab","mammonite","esma","kunai","tracking"];
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:{2212:{slot:"head_mid"},5113:{slot:"head_low"},18893:{slot:"head_top"}},
    we:Object.fromEntries(skills.map(s=>[s,{}])),
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.customInbox();
  const g=inbox.mail[17].attach.gear;
  assert.equal(g.length,32);
  for(const it of g){
    assert.ok(it.itemId!==2260);
    assert.equal(it.tier,4);
    assert.equal(it.quality,5);
    assert.equal(it.refine,0);
    assert.ok(it.affixes.some(a=>a.stat==="cd"&&a.value===0.04));
    assert.ok(it.affixes.some(a=>a.stat==="skill"&&a.value===0.20));
    assert.ok(!it.affixes.some(a=>a.stat==="discovery"));
  }
  const oldIds=Array.from(inbox.mail.filter((_,idx)=>idx!==17),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2107HeadgearV2());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2107HeadgearV2();
  assert.equal(get("account").inventory.length,32);
  assert.deepEqual(Array.from(ctx.customInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimV2107HeadgearV2());
});

test("owner v2.11.4 Phreeoni card #4121 x100 and pet #9151 require verification and claim cleanly",()=>{
  const {ctx,get}=fixture();
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Fo:[{id:"phreeoni",egg:9151}],
    Zt:{4121:{id:4121}},
    D5:500});
  const inbox=ctx.customInbox();
  assert.equal(inbox.mail[16].attach.cards[4121],100);
  assert.deepEqual(JSON.parse(JSON.stringify(inbox.mail[16].attach.pets)),[{item:9151}]);
  const oldIds=Array.from(inbox.mail.filter((_,idx)=>idx!==16),letter=>letter.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2114Phreeoni());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2114Phreeoni();
  assert.equal(get("account").cards[4121],100);
  assert.equal(get("pets").pets.phreeoni.intimacy,500);
  assert.deepEqual(Array.from(ctx.customInbox().mail,letter=>letter.id),oldIds);
  assert.throws(()=>ctx.claimV2114Phreeoni());
});

test("owner v2.11.5 T4 gap-fill 109 historical pieces remain unchanged; corrected presets require on-demand supply with skill, cd and primary/secondary stats",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:new Proxy({},{get:()=>({slot:"gear"})}),
    we:new Proxy({},{get:()=>({})}),
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.customInbox();
  const letter=inbox.mail[15];
  const g=letter.attach.gear;
  assert.equal(g.length,109);
  const STAT=new Set(["str","agi","vit","int","dex","luk"]);
  for(const it of g){
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.refine,0);
    assert.equal(it.affixes.length,5);
    assert.ok(it.affixes.some(a=>a.stat==="cd"&&a.value===0.04));
    assert.ok(it.affixes.some(a=>(a.stat==="skill"||a.stat==="basic")&&a.value===0.20));
    assert.ok(!it.affixes.some(a=>a.stat==="discovery"));
    const stats=it.affixes.filter(a=>STAT.has(a.stat));
    assert.equal(stats.length,2);
    assert.notEqual(stats[0].stat,stats[1].stat);
  }
  // Every built-in preset slot now has a matching delivered item (previous parcels + this one).
  const all=inbox.mail.flatMap(m=>Array.isArray(m.attach?.gear)?m.attach.gear:[]);
  const canon=id=>id==="beast_strafe"?"beast_strafing":id;
  const affixId=a=>a.stat==="basic"?(a.value===.2?"basic":null):a.stat==="skill"?canon(a.skill):null;
  const slotSkills=(spec,slot)=>slot==="weapon"&&spec.weaponSkills?.length?spec.weaponSkills:spec.gearSkills?.length?spec.gearSkills:[spec.gearSkill];
  const blocked=[];
  for(const job of LOADOUT_JOBS)for(const mode of ["clear","boss","raid"]){
    const spec=job.modes[mode];
    const allowed=new Set([...(spec.primaryStats??job.primaryStats??[]),...(spec.secondaryStats??job.secondaryStats??[])].map(s=>s.toLowerCase()));
    const used=new Set();
    for(const slot of ["weapon","shield","head_top","head_mid","head_low","armor","garment","shoes","acc1","acc2"]){
      if(spec.twoHand&&slot==="shield")continue;
      const ids=spec.gear[slot]??[];
      if(!ids.length)continue;
      const skills=slotSkills(spec,slot).map(canon);
      const idx=all.findIndex((it,i)=>!used.has(i)&&it.tier===4&&it.quality===5&&ids.includes(it.itemId)
        &&it.affixes.some(a=>skills.includes(affixId(a)))
        &&it.affixes.some(a=>a.stat==="cd"&&a.value>=.04)
        &&it.affixes.every(a=>!STAT.has(a.stat)||allowed.has(a.stat)));
      if(idx<0)blocked.push(`${job.id}.${mode}.${slot}`);else used.add(idx);
    }
  }
  // The historical parcel is immutable. Corrected stat families and legal
  // skill-affix fallback intentionally need additional on-demand T4 items.
  const legacy=["sniper.raid.head_mid","champion.raid.weapon","champion.raid.head_mid","stalker.raid.head_mid"];
  assert.ok(legacy.every(x=>blocked.includes(x)));
  const affected=new Set(["clown.clear","gypsy.clear","assassin_cross.raid","stalker.clear","stalker.raid","ninja.raid"]);
  assert.ok(blocked.every(x=>legacy.includes(x)||affected.has(x.split(".").slice(0,2).join("."))),blocked.join(","));
  assert.ok(blocked.length>legacy.length);
  const oldIds=Array.from(inbox.mail.filter((_,idx)=>idx!==15),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2115GapFill());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2115GapFill();
  assert.equal(get("account").inventory.length,109);
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2115GapFill());
});

test("owner v2.11.5 Priest Grand Cross #1528 T4 relic (INT/VIT +4% CD +20% Magnus) requires verification and claims cleanly",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:{1528:{slot:"weapon"}},
    we:{magnus_exorcismus:{}},
    ig:()=>4,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.customInbox();
  const letter=inbox.mail[14];
  const g=letter.attach.gear;
  assert.equal(g.length,1);
  assert.equal(g[0].itemId,1528);
  assert.equal(g[0].tier,4);
  assert.equal(g[0].quality,5);
  assert.equal(g[0].refine,0);
  assert.deepEqual(JSON.parse(JSON.stringify(g[0].affixes)),[
    {stat:"int",value:4},{stat:"vit",value:4},{stat:"cd",value:0.04},
    {stat:"armor",value:1.6},{stat:"skill",skill:"magnus_exorcismus",value:0.20}
  ]);
  const oldIds=Array.from(inbox.mail.filter((_,idx)=>idx!==14),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2115PriestCross());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2115PriestCross();
  assert.equal(get("account").inventory.length,1);
  assert.equal(get("account").inventory[0].itemId,1528);
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2115PriestCross());
});

test("owner v2.13.0 Codex T4 suggested replacements (54 pcs) require verification and claim cleanly",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:new Proxy({},{get:()=>({slot:"gear"})}),
    we:new Proxy({},{get:()=>({})}),
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.customInbox();
  const letter=inbox.mail[13];
  const g=letter.attach.gear;
  assert.equal(g.length,54);
  const STAT=new Set(["str","agi","vit","int","dex","luk"]);
  for(const it of g){
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.refine,0);
    assert.equal(it.affixes.length,5);
    assert.ok(it.affixes.some(a=>a.stat==="cd"&&a.value===0.04));
    assert.ok(it.affixes.some(a=>(a.stat==="skill"||a.stat==="basic")&&a.value===0.20));
    assert.ok(!it.affixes.some(a=>a.stat==="discovery"));
    const stats=it.affixes.filter(a=>STAT.has(a.stat));
    assert.equal(stats.length,2);
    assert.notEqual(stats[0].stat,stats[1].stat);
  }
  assert.ok(g.some(it=>it.itemId===1219&&it.affixes.some(a=>a.skill==="back_stab")));
  assert.ok(g.some(it=>it.itemId===2288&&it.affixes.some(a=>a.skill==="grimtooth")));
  assert.ok(g.some(it=>it.itemId===1812&&it.affixes.some(a=>a.skill==="falling_star")));
  const oldIds=Array.from(inbox.mail.filter((_,idx)=>idx!==13),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2130CodexAlts());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2130CodexAlts();
  assert.equal(get("account").inventory.length,54);
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2130CodexAlts());
});

test("owner v2.13.0 missing 2 headgears (#2288, #2235) + 11 raid shields (#2110) require verification and claim cleanly",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:{2288:{slot:"head_low"},2235:{slot:"head_top"},2110:{slot:"shield"}},
    we:new Proxy({},{get:()=>({})}),
    ig:()=>2,Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})});
  const inbox=ctx.customInbox();
  const letter=inbox.mail[12];
  const g=letter.attach.gear;
  assert.equal(g.length,13);
  assert.deepEqual(Array.from(g.slice(0,2),x=>x.itemId),[2288,2235]);
  assert.equal(Array.from(g,x=>x.itemId).filter(id=>id===2110).length,11);
  for(const it of g){
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.refine,0);
    assert.ok(it.affixes.some(a=>a.stat==="cd"&&a.value===0.04));
    assert.ok(it.affixes.some(a=>a.stat==="skill"&&a.value===0.20));
    assert.ok(!it.affixes.some(a=>a.stat==="discovery"));
  }
  const oldIds=Array.from(inbox.mail.filter((_,idx)=>idx!==12),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2130Headgear2());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2130Headgear2();
  assert.equal(get("account").inventory.length,13);
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2130Headgear2());
});

test("owner v2.13.0 Ktullanux Crystal Dragon card #4419 x50 requires verification and claims cleanly",()=>{
  const {ctx,get}=fixture();
  Object.assign(ctx,{LOADOUT_JOBS,Zt:{4419:{id:4419}}});
  const inbox=ctx.customInbox();
  assert.equal(inbox.mail[11].attach.cards[4419],50);
  const oldIds=Array.from(inbox.mail.filter((_,idx)=>idx!==11),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2130Ktullanux());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2130Ktullanux();
  assert.equal(get("account").cards[4419],50);
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2130Ktullanux());
});


test("owner v2.14.0 Assassin Cross Venom Knife dual-dagger set (12 pcs) requires verification and claims cleanly",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:{1219:{slot:"weapon"},13046:{slot:"weapon"},5038:{slot:"head_top"},2212:{slot:"head_mid"},5089:{slot:"head_mid"},2288:{slot:"head_low"},2367:{slot:"armor"},2507:{slot:"garment"},2419:{slot:"shoes"},2678:{slot:"acc"},2679:{slot:"acc"}},
    we:new Proxy({},{get:()=>({})}),
    ig:id=>id===1219||id===13046?4:2,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})
  });
  const inbox=ctx.customInbox();
  const letter=inbox.mail.find(m=>m.id===-21401219);
  assert.ok(letter);
  const g=letter.attach.gear;
  assert.equal(g.length,12);
  assert.deepEqual(Array.from(g,x=>x.itemId),[1219,1219,13046,5038,2212,5089,2288,2367,2507,2419,2678,2679]);
  for(const it of g){
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.refine,0);
    assert.ok(it.affixes.some(a=>a.stat==="str"&&a.value===4));
    assert.ok(it.affixes.some(a=>a.stat==="luk"&&a.value===4));
    assert.ok(it.affixes.some(a=>a.stat==="cd"&&a.value===0.04));
    assert.ok(it.affixes.some(a=>a.stat==="armor"&&a.value===1.6));
    assert.ok(it.affixes.some(a=>a.stat==="skill"&&a.skill==="venom_knife"&&a.value===0.20));
    assert.ok(!it.affixes.some(a=>a.stat==="discovery"));
  }
  const oldIds=Array.from(inbox.mail.filter(m=>m.id!==-21401219),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2140SinxDagger());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2140SinxDagger();
  assert.equal(get("account").inventory.length,12);
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2140SinxDagger());
});

test("v2.14.0 Codex 68-build full gap-fill parcel delivers 83 clean unrefined T4 Relic items for owner only",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:new Proxy({},{get:(_,k)=>({id:Number(k)})}),
    we:new Proxy({},{get:(_,k)=>({id:k})}),
    ig:()=>2,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})
  });
  const inbox=ctx.customInbox();
  const letter=inbox.mail.find(m=>m.id===-21400083);
  assert.ok(letter);
  const g=letter.attach.gear;
  assert.equal(g.length,83);
  for(const it of g){
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.refine,0);
    assert.equal(it.affixes.length,5);
    assert.ok(it.affixes.some(a=>a.stat==="cd"&&a.value===0.04));
    assert.ok(!it.affixes.some(a=>a.stat==="discovery"));
    assert.ok(it.affixes[4].stat==="basic"?it.affixes[4].value===0.20:(it.affixes[4].stat==="skill"&&it.affixes[4].value===0.20));
  }
  const oldIds=Array.from(inbox.mail.filter(m=>m.id!==-21400083),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2140Codex68Gap());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2140Codex68Gap();
  assert.equal(get("account").inventory.length,83);
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2140Codex68Gap());
});

test("owner v2.15.0 Nameless Abbey S/A-tier cards (#4145, #4438, #4439 x50) require verification and claim cleanly",()=>{
  const {ctx,get}=fixture();
  Object.assign(ctx,{LOADOUT_JOBS,Zt:{4145:{id:4145},4438:{id:4438},4439:{id:4439}}});
  const inbox=ctx.customInbox();
  const letter=inbox.mail.find(m=>m.id===-21504145);
  assert.ok(letter);
  assert.deepEqual({...letter.attach.cards},{4145:50,4438:50,4439:50});
  const oldIds=Array.from(inbox.mail.filter(m=>m.id!==-21504145),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2150AbbeyCards());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2150AbbeyCards();
  const acc=get("account");
  assert.equal(acc.cards[4145],50);
  assert.equal(acc.cards[4438],50);
  assert.equal(acc.cards[4439],50);
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2150AbbeyCards());
});

test("owner v2.15.0 Kaho Horn x68 + Bloody Roar x2 parcel delivers 70 clean unrefined T4 Relic items for owner only",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:new Proxy({},{get:(_,k)=>({id:Number(k)})}),
    we:new Proxy({},{get:(_,k)=>({id:k})}),
    ig:()=>2,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})
  });
  const inbox=ctx.customInbox();
  const letter=inbox.mail.find(m=>m.id===-21505013);
  assert.ok(letter);
  const g=letter.attach.gear;
  assert.equal(g.length,70);
  const kahos=g.filter(it=>it.itemId===5013);
  const bloodys=g.filter(it=>it.itemId===1265);
  assert.equal(kahos.length,68);
  assert.equal(bloodys.length,2);
  for(const it of g){
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.refine,0);
    assert.equal(it.affixes.length,5);
    assert.ok(it.affixes.some(a=>a.stat==="cd"&&a.value===0.04));
    assert.ok(!it.affixes.some(a=>a.stat==="discovery"));
    assert.ok(it.affixes[4].stat==="basic"?it.affixes[4].value===0.20:(it.affixes[4].stat==="skill"&&it.affixes[4].value===0.20));
  }
  assert.deepEqual(Array.from(bloodys[0].affixes,a=>({...a})),[
    {stat:"str",value:4},{stat:"vit",value:4},{stat:"cd",value:0.04},{stat:"armor",value:1.6},{stat:"skill",skill:"venom_knife",value:0.20}
  ]);
  assert.deepEqual(Array.from(bloodys[1].affixes,a=>({...a})),[
    {stat:"str",value:4},{stat:"luk",value:4},{stat:"cd",value:0.04},{stat:"spd",value:0.04},{stat:"skill",skill:"venom_knife",value:0.20}
  ]);
  const oldIds=Array.from(inbox.mail.filter(m=>m.id!==-21505013),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2150KahoBloody());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2150KahoBloody();
  assert.equal(get("account").inventory.length,70);
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2150KahoBloody());
});

test("owner v2.15.0 Mink Coat (#2311) x3 parcel delivers 3 clean unrefined T4 Relic armors for owner only",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:{2311:{id:2311}},
    we:{bowling_bash:{},grand_cross:{},magnus_exorcismus:{}},
    ig:()=>2,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})
  });
  const inbox=ctx.customInbox();
  const letter=inbox.mail.find(m=>m.id===-21502311);
  assert.ok(letter);
  const g=letter.attach.gear;
  assert.equal(g.length,3);
  for(const it of g){
    assert.equal(it.itemId,2311);
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.refine,0);
    assert.equal(it.affixes.length,5);
    assert.ok(!it.affixes.some(a=>a.stat==="discovery"));
  }
  assert.deepEqual(Array.from(g[0].affixes,a=>({...a})),[
    {stat:"str",value:4},{stat:"vit",value:4},{stat:"cd",value:0.04},{stat:"armor",value:1.6},{stat:"skill",skill:"bowling_bash",value:0.20}
  ]);
  assert.deepEqual(Array.from(g[1].affixes,a=>({...a})),[
    {stat:"vit",value:4},{stat:"str",value:4},{stat:"cd",value:0.04},{stat:"armor",value:1.6},{stat:"skill",skill:"grand_cross",value:0.20}
  ]);
  assert.deepEqual(Array.from(g[2].affixes,a=>({...a})),[
    {stat:"int",value:4},{stat:"vit",value:4},{stat:"cd",value:0.04},{stat:"armor",value:1.6},{stat:"skill",skill:"magnus_exorcismus",value:0.20}
  ]);
  const oldIds=Array.from(inbox.mail.filter(m=>m.id!==-21502311),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2150FurCoat());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2150FurCoat();
  assert.equal(get("account").inventory.length,3);
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2150FurCoat());
});

test("owner v2.15.0 Stalker Bloody Roar (#1265) x4 parcel delivers 4 clean unrefined T4 Relic daggers for owner only",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:{1265:{id:1265}},
    we:{raid:{},back_stab:{}},
    ig:()=>4,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})
  });
  const inbox=ctx.customInbox();
  const letter=inbox.mail.find(m=>m.id===-21501265);
  assert.ok(letter);
  const g=letter.attach.gear;
  assert.equal(g.length,4);
  for(const it of g){
    assert.equal(it.itemId,1265);
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.refine,0);
    assert.equal(it.affixes.length,5);
    assert.ok(!it.affixes.some(a=>a.stat==="discovery"));
  }
  assert.deepEqual(Array.from(g[0].affixes,a=>({...a})),[
    {stat:"str",value:4},{stat:"agi",value:4},{stat:"cd",value:0.04},{stat:"armor",value:1.6},{stat:"skill",skill:"raid",value:0.20}
  ]);
  assert.deepEqual(Array.from(g[1].affixes,a=>({...a})),[
    {stat:"agi",value:4},{stat:"str",value:4},{stat:"cd",value:0.04},{stat:"spd",value:0.04},{stat:"skill",skill:"raid",value:0.20}
  ]);
  assert.deepEqual(Array.from(g[2].affixes,a=>({...a})),[
    {stat:"str",value:4},{stat:"agi",value:4},{stat:"cd",value:0.04},{stat:"hp",value:20},{stat:"skill",skill:"back_stab",value:0.20}
  ]);
  assert.deepEqual(Array.from(g[3].affixes,a=>({...a})),[
    {stat:"agi",value:4},{stat:"str",value:4},{stat:"cd",value:0.04},{stat:"flee",value:0.04},{stat:"skill",skill:"back_stab",value:0.20}
  ]);
  const oldIds=Array.from(inbox.mail.filter(m=>m.id!==-21501265),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2150StalkerBloody());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2150StalkerBloody();
  assert.equal(get("account").inventory.length,4);
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2150StalkerBloody());
});

test("owner v2.15.0 T4-51 & T4-checklist gap x49 parcel delivers 49 clean unrefined T4 Relic items for owner only",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:new Proxy({},{get:(_,id)=>({id:Number(id)})}),
    we:new Proxy({},{get:()=>({})}),
    ig:()=>2,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})
  });
  const inbox=ctx.customInbox();
  const letter=inbox.mail.find(m=>m.id===-21500049);
  assert.ok(letter);
  const g=letter.attach.gear;
  assert.equal(g.length,49);
  for(const it of g){
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.ilvl,72);assert.equal(it.refine,0);
    assert.equal(it.affixes.length,5);
    assert.ok(!it.affixes.some(a=>a.stat==="discovery"));
    assert.equal(it.affixes[2].stat,"cd");assert.equal(it.affixes[2].value,0.04);
    assert.equal(it.affixes[3].stat,"armor");assert.equal(it.affixes[3].value,1.6);
    assert.equal(it.affixes[4].stat,"skill");assert.equal(it.affixes[4].value,0.20);
  }
  assert.equal(g.filter(it=>it.itemId===2678&&it.affixes[4].skill==="rapid_shower").length,2);
  assert.deepEqual(Array.from(g[0].affixes,a=>({...a})),[
    {stat:"int",value:4},{stat:"dex",value:4},{stat:"cd",value:0.04},{stat:"armor",value:1.6},{stat:"skill",skill:"storm_gust",value:0.20}
  ]);
  assert.deepEqual(Array.from(g[48].affixes,a=>({...a})),[
    {stat:"dex",value:4},{stat:"agi",value:4},{stat:"cd",value:0.04},{stat:"armor",value:1.6},{stat:"skill",skill:"huuma",value:0.20}
  ]);
  const oldIds=Array.from(inbox.mail.filter(m=>m.id!==-21500049),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2150T451Gap());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2150T451Gap();
  assert.equal(get("account").inventory.length,49);
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2150T451Gap());
});

test("owner v2.16.0 fedc0ac9 output-priority gap x272 parcel delivers 272 clean unrefined T4 Relic items for owner only",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:new Proxy({},{get:(_,id)=>({id:Number(id)})}),
    we:new Proxy({},{get:()=>({})}),
    ig:()=>2,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})
  });
  const inbox=ctx.customInbox();
  const letter=inbox.mail.find(m=>m.id===-21600272);
  assert.ok(letter);
  const g=letter.attach.gear;
  assert.equal(g.length,272);
  for(const it of g){
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.ilvl,72);assert.equal(it.refine,0);
    assert.equal(it.affixes.length,5);
    assert.ok(!it.affixes.some(a=>a.stat==="discovery"));
    assert.equal(it.affixes[0].value,4);assert.equal(it.affixes[1].value,4);
    assert.notEqual(it.affixes[0].stat,it.affixes[1].stat);
    assert.equal(it.affixes[4].value,0.20);
    assert.ok(it.affixes[4].stat==="basic"||it.affixes[4].stat==="skill");
  }
  assert.equal(g.filter(it=>it.itemId===1528&&it.affixes[4].stat==="basic").length,1);
  assert.equal(g.filter(it=>it.itemId===1222&&it.affixes[4].skill==="venom_knife").length,6);
  const oldIds=Array.from(inbox.mail.filter(m=>m.id!==-21600272),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2160Fedc0ac9());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2160Fedc0ac9();
  assert.equal(get("account").inventory.length,272);
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2160Fedc0ac9());
});

test("owner v2.17.1 Amatsu New Year parcel delivers 11 new cards x50 and unlocks 4 new pets atomically for owner only",()=>{
  const {ctx,get,store}=fixture();
  ctx.LOADOUT_JOBS=LOADOUT_JOBS;
  ctx.Fo.push(
    {id:"incantation_samurai",egg:9152},
    {id:"miyabi_ningyo",egg:9048},
    {id:"shinobi",egg:9044},
    {id:"event_ricecake",egg:9028}
  );
  const inbox=ctx.customInbox();
  const letter=inbox.mail.find(m=>m.id===-21710015);
  assert.ok(letter);
  const expectedCards=[4263,4431,4175,4160,4231,4286,4215,4208,4230,4282,95103];
  assert.equal(Object.keys(letter.attach.cards).length,11);
  for(const id of expectedCards)assert.equal(letter.attach.cards[id],50);
  const oldIds=Array.from(inbox.mail.filter(m=>m.id!==-21710015),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2171NewYear());
  ctx.$wQ0Z=()=>true;
  const before=new Map(store),save=ctx.ds.setItem;
  ctx.ds.setItem=(k,v)=>{if(k==="account")throw Error("quota");save(k,v)};
  assert.throws(()=>ctx.claimV2171NewYear());
  assert.deepEqual(store,before);
  ctx.ds.setItem=save;
  ctx.claimV2171NewYear();
  const account=get("account");
  for(const id of expectedCards)assert.equal(account.cards[id],50);
  assert.ok(account.unlocks.includes("parcel-v2171-amatsu-cards11-pets4-v1"));
  const pets=get("pets").pets;
  for(const pid of ["incantation_samurai","miyabi_ningyo","shinobi","event_ricecake"]){
    assert.equal(pets[pid].intimacy,250);
  }
  assert.deepEqual(pets.poring,{intimacy:810,acc:true});
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2171NewYear());
});

test("owner v2.17.1 Creator Call Homunculus CD x7 parcel delivers 7 clean unrefined T4 Relic items (incl. #1370) for owner only",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:new Proxy({},{get:(_,id)=>({id:Number(id)})}),
    we:{call_homunculus:{}},
    ig:()=>2,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})
  });
  const inbox=ctx.customInbox();
  const letter=inbox.mail.find(m=>m.id===-21710007);
  assert.ok(letter);
  const g=letter.attach.gear;
  assert.equal(g.length,7);
  assert.deepEqual(Array.from(g,x=>x.itemId),[1370,1528,2110,5038,5090,2288,2367]);
  for(const it of g){
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.ilvl,72);assert.equal(it.refine,0);
    assert.deepEqual(Array.from(it.affixes,a=>({...a})),[
      {stat:"str",value:4},{stat:"agi",value:4},{stat:"cd",value:0.04},{stat:"armor",value:1.6},{stat:"skill",skill:"call_homunculus",value:0.20}
    ]);
  }
  const oldIds=Array.from(inbox.mail.filter(m=>m.id!==-21710007),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2171HomunCd());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2171HomunCd();
  assert.equal(get("account").inventory.length,7);
  assert.ok(get("account").unlocks.includes("parcel-v2171-creator-homunculus-cd7-v1"));
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2171HomunCd());
});

test("owner v2.17.1 Professor Abyss Heavens Drive x7 parcel delivers 7 exact unrefined T4 Relic items for owner only",()=>{
  const {ctx,get}=fixture();
  let uid=0;
  Object.assign(ctx,{
    LOADOUT_JOBS,
    Ae:new Proxy({},{get:(_,id)=>({id:Number(id)})}),
    we:{heavens_drive:{}},
    ig:()=>2,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})
  });
  const inbox=ctx.customInbox();
  const letter=inbox.mail[0];
  assert.equal(letter.id,-21710017);
  const g=letter.attach.gear;
  assert.equal(g.length,7);
  assert.deepEqual(Array.from(g,x=>x.itemId),[1557,2110,2212,2367,2507,2678,2678]);
  for(const it of g){
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.ilvl,72);assert.equal(it.refine,0);
    assert.equal(it.affixes[3].stat,"spd");assert.equal(it.affixes[3].value,0.04);
    assert.equal(it.affixes[4].stat,"skill");assert.equal(it.affixes[4].skill,"heavens_drive");assert.equal(it.affixes[4].value,0.20);
  }
  assert.deepEqual(Array.from(g[0].affixes,a=>({...a})),[
    {stat:"agi",value:4},{stat:"int",value:4},{stat:"crit",value:0.04},{stat:"spd",value:0.04},{stat:"skill",skill:"heavens_drive",value:0.20}
  ]);
  assert.deepEqual(Array.from(g[4].affixes,a=>({...a})),[
    {stat:"agi",value:4},{stat:"int",value:4},{stat:"cd",value:0.04},{stat:"spd",value:0.04},{stat:"skill",skill:"heavens_drive",value:0.20}
  ]);
  assert.deepEqual(Array.from(g[5].affixes,a=>({...a})),[
    {stat:"int",value:4},{stat:"agi",value:4},{stat:"cd",value:0.04},{stat:"spd",value:0.04},{stat:"skill",skill:"heavens_drive",value:0.20}
  ]);
  const oldIds=Array.from(inbox.mail.slice(1),m=>m.id);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2171ProfAbyss());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2171ProfAbyss();
  assert.equal(get("account").inventory.length,7);
  assert.ok(get("account").unlocks.includes("parcel-v2171-professor-abyss-heavens7-v1"));
  assert.deepEqual(Array.from(ctx.customInbox().mail,m=>m.id),oldIds);
  assert.throws(()=>ctx.claimV2171ProfAbyss());
});

test("owner Tianjin New Year cosmetic parcel unlocks exact 18 native headwear, only missing pieces, and preserves worn",()=>{
  const {ctx,get,store}=fixture(true);
  const key="ro-survivors.cosmetics.v1",before={owned:[99999,20262],worn:{hero:{head_top:20262}}};
  store.set(key,JSON.stringify(before));
  const inbox=ctx.customInbox(),letter=inbox.mail.find(m=>m.id===-21710018);
  assert.ok(letter);assert.equal(letter.attach.cosmetics.length,17);
  assert.deepEqual(new Set(Array.from(letter.attach.cosmetics,x=>x.id)),new Set(NEW_YEAR.cosmetics.map(x=>x.id).filter(id=>id!==20262)));
  ctx.$wQ0Z=()=>false;assert.equal(ctx.customInbox().pending,0);assert.throws(()=>ctx.claimV2171NewYearHeadwear(letter));ctx.$wQ0Z=()=>true;
  const initial=new Map(store),save=ctx.ds.setItem;
  ctx.ds.setItem=(k,v)=>{if(k===key)throw Error("quota");save(k,v)};
  assert.throws(()=>ctx.claimV2171NewYearHeadwear(letter));assert.deepEqual(store,initial);ctx.ds.setItem=save;
  const acct=get("account"),pets=get("pets");
  ctx.claimV2171NewYearHeadwear(letter);
  const next=get(key);assert.deepEqual(next.worn,before.worn);assert.equal(next.owned.length,19);
  assert.deepEqual(new Set(next.owned),new Set([99999,...NEW_YEAR.cosmetics.map(x=>x.id)]));
  assert.deepEqual(get("account"),acct);assert.deepEqual(get("pets"),pets);
  assert.ok(!ctx.customInbox().mail.some(m=>m.id===-21710018));assert.throws(()=>ctx.claimV2171NewYearHeadwear(letter));
});
test("owner Tianjin New Year card bonus is exactly 100 additional cards each, one-time and isolated",()=>{
  const {ctx,get,store}=fixture(true),account=get("account");
  account.cards={...account.cards,4175:50,4160:53,4231:1};store.set("account",JSON.stringify(account));
  const letter=ctx.customInbox().mail.find(m=>m.id===-21710019);assert.ok(letter);
  assert.deepEqual({...letter.attach.cards},{4175:100,4160:100,4231:100});
  ctx.$wQ0Z=()=>false;assert.throws(()=>ctx.claimV2171NewYearExtraCards());ctx.$wQ0Z=()=>true;
  const before=new Map(store),save=ctx.ds.setItem;ctx.ds.setItem=(k,v)=>{if(k==="account")throw Error("quota");save(k,v)};
  assert.throws(()=>ctx.claimV2171NewYearExtraCards());assert.deepEqual(store,before);ctx.ds.setItem=save;
  ctx.claimV2171NewYearExtraCards();const after=get("account");
  assert.deepEqual(after.cards,{4318:3,4175:150,4160:153,4231:101});
  assert.deepEqual(after.inventory,account.inventory);assert.equal(after.kafra,account.kafra);
  assert.ok(!ctx.customInbox().mail.some(m=>m.id===-21710019));assert.throws(()=>ctx.claimV2171NewYearExtraCards());
});

test("owner rev615 fix parcel delivers 12 T4 relics with +4% cd, +20% skill, mixed primary/secondary and non-discovery slot4",()=>{
  const {ctx,get}=fixture(true);
  let uid=0;
  Object.assign(ctx,{
    Ae:new Proxy({},{get:(_,id)=>({id:Number(id)})}),
    we:{acid_terror:{},flaming_petals:{},finger_offensive:{},grimtooth:{}},
    ig:()=>2,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})
  });
  const inbox=ctx.customInbox();
  const letter=inbox.mail.find(m=>m.id===-21710020);
  assert.ok(letter);
  const g=letter.attach.gear;
  assert.equal(g.length,12);
  assert.deepEqual(Array.from(g,x=>x.itemId),[1528,2110,2367,2402,2507,2678,2678,2678,2292,2418,2367,2507]);
  const slot4Set=new Set();
  for(const it of g){
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.ilvl,72);assert.equal(it.refine,0);
    assert.equal(it.affixes[0].value,4);assert.equal(it.affixes[1].value,4);
    assert.notEqual(it.affixes[0].stat,it.affixes[1].stat);
    assert.equal(it.affixes[2].stat,"cd");assert.equal(it.affixes[2].value,0.04);
    assert.ok(["armor","hp","spd","flee"].includes(it.affixes[3].stat));
    assert.notEqual(it.affixes[3].stat,"discovery");
    slot4Set.add(it.affixes[3].stat);
    assert.equal(it.affixes[4].stat,"skill");assert.equal(it.affixes[4].value,0.20);
  }
  assert.deepEqual([...slot4Set].sort(),["armor","flee","hp","spd"]);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2171Rev615Fix());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2171Rev615Fix();
  assert.equal(get("account").inventory.length,12);
  assert.ok(get("account").unlocks.includes("parcel-v2171-rev615-fix12-v1"));
  assert.ok(!ctx.customInbox().mail.some(m=>m.id===-21710020));
  assert.throws(()=>ctx.claimV2171Rev615Fix());
});


test("owner rev615 4-batch parcel delivers remaining 378 T4 relics with +4% cd, +20% skill, mixed stats and non-discovery slot4",()=>{
  const {ctx,get}=fixture(true);
  let uid=0;
  Object.assign(ctx,{
    Ae:new Proxy({},{get:(_,id)=>({id:Number(id)})}),
    we:new Proxy({},{get:()=>({})}),
    ig:()=>2,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})
  });
  const inbox=ctx.customInbox();
  const ids=[-21710021,-21710022,-21710023,-21710024];
  const letters=ids.map(id=>inbox.mail.find(m=>m.id===id));
  assert.ok(letters.every(Boolean));
  const counts=letters.map(l=>l.attach.gear.length);
  assert.deepEqual(counts,[95,95,95,93]);
  const slot4Set=new Set();
  for(const l of letters){
    for(const it of l.attach.gear){
      assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.ilvl,72);assert.equal(it.refine,0);
      assert.equal(it.affixes[0].value,4);assert.equal(it.affixes[1].value,4);
      assert.notEqual(it.affixes[0].stat,it.affixes[1].stat);
      assert.equal(it.affixes[2].stat,"cd");assert.equal(it.affixes[2].value,0.04);
      assert.ok(["armor","hp","spd","flee"].includes(it.affixes[3].stat));
      slot4Set.add(it.affixes[3].stat);
      assert.equal(it.affixes[4].stat,"skill");assert.equal(it.affixes[4].value,0.20);
    }
  }
  assert.deepEqual([...slot4Set].sort(),["armor","flee","hp","spd"]);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2171Rev615All(0));
  ctx.$wQ0Z=()=>true;
  for(let i=0;i<4;i++){
    ctx.claimV2171Rev615All(i);
    assert.throws(()=>ctx.claimV2171Rev615All(i));
  }
  assert.equal(get("account").inventory.length,378);
  assert.ok(ids.every(id=>!ctx.customInbox().mail.some(m=>m.id===id)));
});


test("owner rev615 7-batch supplemental parcel delivers 665 net T4 relics (12+378+665=1055) with +4% cd, +20% skill and non-discovery slot4",()=>{
  const {ctx,get}=fixture(true);
  let uid=0;
  Object.assign(ctx,{
    Ae:new Proxy({},{get:(_,id)=>({id:Number(id)})}),
    we:new Proxy({},{get:()=>({})}),
    ig:()=>2,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})
  });
  const inbox=ctx.customInbox();
  const ids=[-21710025,-21710026,-21710027,-21710028,-21710029,-21710030,-21710031];
  const letters=ids.map(id=>inbox.mail.find(m=>m.id===id));
  assert.ok(letters.every(Boolean));
  assert.deepEqual(letters.map(l=>l.attach.gear.length),[95,95,95,95,95,95,95]);
  const slot4Set=new Set();
  for(const l of letters){
    for(const it of l.attach.gear){
      assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.ilvl,72);assert.equal(it.refine,0);
      assert.equal(it.affixes[0].value,4);assert.equal(it.affixes[1].value,4);
      assert.notEqual(it.affixes[0].stat,it.affixes[1].stat);
      assert.equal(it.affixes[2].stat,"cd");assert.equal(it.affixes[2].value,0.04);
      assert.ok(["armor","hp","spd","flee"].includes(it.affixes[3].stat));
      slot4Set.add(it.affixes[3].stat);
      assert.equal(it.affixes[4].stat,"skill");assert.equal(it.affixes[4].value,0.20);
    }
  }
  assert.deepEqual([...slot4Set].sort(),["armor","flee","hp","spd"]);
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2171Rev615Sup(0));
  ctx.$wQ0Z=()=>true;
  for(let i=0;i<7;i++){
    ctx.claimV2171Rev615Sup(i);
    assert.throws(()=>ctx.claimV2171Rev615Sup(i));
  }
  assert.equal(get("account").inventory.length,665);
  assert.ok(ids.every(id=>!ctx.customInbox().mail.some(m=>m.id===id)));
});


test("owner rev618 ninja 16-piece parcel delivers exact 16 T4 relics with +4% cd, +20% skill and non-discovery slot4",()=>{
  const {ctx,get}=fixture(true);
  let uid=0;
  Object.assign(ctx,{
    Ae:new Proxy({},{get:(_,id)=>({id:Number(id)})}),
    we:{flaming_petals:{},lightning_strike:{},shuriken:{}},
    ig:()=>2,
    Lh:(itemId,n)=>({itemId,uid:String(++uid),cards:Array(n).fill(null)})
  });
  const inbox=ctx.customInbox();
  const letter=inbox.mail.find(m=>m.id===-21710032);
  assert.ok(letter);
  const g=letter.attach.gear;
  assert.equal(g.length,16);
  assert.deepEqual(Array.from(g,x=>x.itemId),[2311,2292,2212,5038,2367,2678,2288,2212,2679,2367,2507,2288,5090,5038,2418,13001]);
  for(const it of g){
    assert.equal(it.tier,4);assert.equal(it.quality,5);assert.equal(it.ilvl,72);assert.equal(it.refine,0);
    assert.equal(it.affixes[0].value,4);assert.equal(it.affixes[1].value,4);
    assert.notEqual(it.affixes[0].stat,it.affixes[1].stat);
    assert.equal(it.affixes[2].stat,"cd");assert.equal(it.affixes[2].value,0.04);
    assert.ok(["armor","hp","spd","flee"].includes(it.affixes[3].stat));
    assert.equal(it.affixes[4].stat,"skill");assert.equal(it.affixes[4].value,0.20);
  }
  ctx.$wQ0Z=()=>false;
  assert.equal(ctx.customInbox().pending,0);
  assert.throws(()=>ctx.claimV2171Rev618Ninja());
  ctx.$wQ0Z=()=>true;
  ctx.claimV2171Rev618Ninja();
  assert.equal(get("account").inventory.length,16);
  assert.ok(get("account").unlocks.includes("parcel-v2171-rev618-ninja16-v1"));
  assert.ok(!ctx.customInbox().mail.some(m=>m.id===-21710032));
  assert.throws(()=>ctx.claimV2171Rev618Ninja());
});
