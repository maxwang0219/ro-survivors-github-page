import test from "node:test";
import assert from "node:assert/strict";
import {applyCustomLoadout} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-manager.js";
import {LOADOUT_JOBS} from "../ro-survivors-frontend-2026-12-02/standalone-loadout-data.js";
function fixture(){
 const w={uid:"w",itemId:1477,tier:4,quality:5,cards:[10],jewels:["r.pierce.4"]};
 const spare={uid:"spare",itemId:2115,tier:4,quality:5,cards:[11],jewels:["b.hp.4"]};
 const hero={id:"h",job:"knight",inventory:[w,spare],equipped:{weapon:"w",shield:"spare"},cards:{20:1},talents:{}};
 let account={jewels:{"r.bowling_bash.4":1},dust:0,kafra:0,kafraBag:{byHero:{}}},saves=0;
 const ctx={isOwner:false,readAccount:()=>account,saveCharacterWithStash:(h,a)=>{account=a;saves++},unequipHolder:()=>null,bagBlocked:()=>new Set(),
  equipItem:(h,uid,slot)=>{h.equipped[slot]=uid;return true},activeAdvancedTalents:()=>new Set(),talentSelection:()=>[],validateTalents:()=>({}),talentsRegistry:{},
  jewelHoles:()=>1,storage:{setItem(){},removeItem(){}},socketCard(h,uid,i,cid){if(!(h.cards[cid]>0))return "missing";h.cards[cid]--;h.inventory.find(x=>x.uid===uid).cards[i]=cid;return null},
  unsocketCard(h,uid,i){const x=h.inventory.find(z=>z.uid===uid),cid=x.cards[i];x.cards[i]=null;h.cards[cid]=(h.cards[cid]||0)+1}};
 const preset={equipped:{weapon:{uid:"w",itemId:1477}},cards:{w:[20]},jewels:{w:["r.bowling_bash.4"]}};
 return {hero,ctx,preset,account:()=>account,saves:()=>saves,apply:()=>applyCustomLoadout(ctx,LOADOUT_JOBS[0],preset,hero)};
}
const unchanged=(f,run=f.apply)=>{const before=structuredClone(f.hero),stock=structuredClone(f.account()),n=f.saves();assert.throws(run);assert.deepEqual(f.hero,before);assert.deepEqual(f.account(),stock);assert.equal(f.saves(),n)};
for(const lock of ["locked","cardLocked","jewelLocked","gemLocked","socketLocked"])test("explicit "+lock+" on currently equipped socket refuses atomically",()=>{
 const f=fixture();f.hero.inventory[0][lock]=true;unchanged(f);
});
test("non-owner missing card or exact jewel leaves all prior gear and stock unchanged",()=>{
 let f=fixture();f.hero.cards={};unchanged(f);
 f=fixture();f.account().jewels={};unchanged(f);
});
test("historical empty sockets really empty and return originals; sale-protected piece still reusable",()=>{
 const f=fixture();f.hero.inventory[0].safe=true;f.preset.cards.w=[null];f.preset.jewels.w=[null];f.apply();
 assert.deepEqual(f.hero.inventory[0].cards,[null]);assert.deepEqual(f.hero.inventory[0].jewels,[null]);assert.equal(f.hero.cards[10],1);assert.equal(f.account().jewels["r.pierce.4"],1);
});
test("retired jewel-only lock retains mounted jewel, unprotected card may return",()=>{
 const f=fixture();f.hero.inventory[1].jewelLocked=true;f.apply();
 assert.deepEqual(f.hero.inventory[1].jewels,["b.hp.4"]);assert.deepEqual(f.hero.inventory[1].cards,[null]);assert.equal(f.account().jewels["b.hp.4"],undefined);assert.equal(f.hero.cards[11],1);
});
test("other character's unworn reserved weapon cannot be used; same-hero reservation can",()=>{
 const f=fixture();f.hero.inventory.push({uid:"reserved",itemId:9999,cards:[null],jewels:[null]});
 f.preset.equipped.weapon={uid:"reserved",itemId:9999};f.account().kafraBag.byHero={other:["reserved"]};unchanged(f);
 f.account().kafraBag.byHero={h:["reserved"]};f.preset.cards={};f.preset.jewels={};f.apply();assert.equal(f.hero.equipped.weapon,"reserved");
});
