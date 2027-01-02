// Native T4 source pool used by NPC fallback gear comparisons. World/dungeon
// boss reward tables have a top-tier rule even when the physical map is not
// on the normal stage list. Never add an ID solely because it exists.
export function topTierFlowEquipment({stages,drops,bosses,bossTier,items}){
  const fromStages=(stages??[]).filter(stage=>stage.tier===4).flatMap(stage=>
    [...(stage.monsters??[]),...(stage.minis??[]).map(m=>m.id),stage.mvp?.id]
      .filter(id=>typeof id==="string").flatMap(id=>(drops?.[id]??[]).map(d=>d.id)));
  const fromBosses=bossTier===4?Object.values(bosses??{}).flatMap(b=>(b.gear??[]).map(d=>d.id)):[];
  return [...new Set([...fromStages,...fromBosses])].filter(id=>Number.isSafeInteger(id)&&items?.[id]?.slot&&!items[id].starter);
}

// Native registry normalizer for standalone-leiji-catalog.js. No writes.
// Main supplies native closure references; all returned records are plain data.
export function createNativeCatalogueDefinitions({items,cards,gearSources,cardSources,gearStages,cardStages=gearStages,stages,stageRewards,jobWeapons,shopItems,recipeQuality=4,rewardQuality,gearRules,itemName,cardName,jewelName,jewelGroups,officialJewels,parseJewel,permanentCard=()=>false}){
  const values=x=>Object.values(x??{}), stageAt=(list,i)=>list?.[i];
  const label=(f,id)=>String(f?.(id)??id);
  const merge=(map,id,source)=>{const k=String(id),rows=map.get(k)??[];rows.push(source);map.set(k,rows)};
  function gearDefinitions(){
    const source=new Map();
    for(const [id,entries] of gearSources?.()??[])for(const entry of entries){const stage=stageAt(gearStages,entry.stage);if(!stage)continue;
      merge(source,id,{type:entry.mob?'drop':'stage-reward',stage:stage.id??entry.stage,mob:entry.mob??null,boss:!!entry.boss,tier:stage.tier??null,rollable:!!entry.mob||rewardQuality>=gearRules?.minimum,maxQuality:entry.mob?(stage.tier<3?4:5):rewardQuality??null});}
    for(const stage of stages??[])if(stageRewards?.[stage.id]?.jobWeapon||stageRewards?.[stage.story]?.jobWeapon)for(const [job,ids] of Object.entries(jobWeapons??{}))for(const id of ids)merge(source,id,{type:'job-reward',stage:stage.id??null,job,tier:stage.tier??null,rollable:rewardQuality>=gearRules?.minimum,maxQuality:rewardQuality??null});
    for(const id of shopItems??[])merge(source,id,{type:'shop',tier:1,rollable:false,maxQuality:0});
    return Object.entries(items??{}).filter(([,d])=>d?.slot).map(([key,d])=>{const id=String(d.id??key);return {id,name:label(itemName,id),slot:d.slot,wtype:d.wtype??null,gender:d.gender??null,jobs:[...(d.jobs??[])],starter:!!d.starter,sources:source.get(id)??[]}});
  }
  function cardDefinitions(){const source=new Map();for(const [id,entries] of cardSources?.()??[])for(const entry of entries){const stage=stageAt(cardStages,entry.stage);if(!stage)continue;merge(source,id,{type:entry.ball?'festival':entry.mob?'drop':'other',stage:stage?.id??entry.stage,mob:entry.mob??null,boss:!!entry.boss,ball:entry.ball??null});}
    return values(cards).filter(d=>d?.id>0).map(d=>({id:String(d.id),name:label(cardName,d.id),compound:d.compound??null,uniquePerCharacter:!!d.uniquePerCharacter,permanent:!!permanentCard(d.id),effectGroups:(d.bonuses??[]).map(b=>b.group?.id??null),sources:source.get(String(d.id))??[]}));}
  function gemDefinitions(hero,ownedGemKeys=[]){
    const keys=new Set(ownedGemKeys.map(String));
    for(let quality=0;quality<=recipeQuality;quality++){
      for(const [color,stats] of Object.entries(jewelGroups??{}))for(const stat of stats)keys.add(`${color}.${stat}.${quality}`);
      for(const color of ['r','y'])for(const group of officialJewels?.groupsFor(hero,color)??[])for(const recipe of group.entries??[]){if(color==='r')keys.add(`r.${recipe.what}.${quality}`);else for(const util of recipe.utils??[])keys.add(`y.${recipe.what}.${util}.${quality}`);}
    }
    return [...keys].sort().map(id=>{const parsed=parseJewel?.(id);let craftable=null,usable=null;
      if(parsed){try{craftable=officialJewels?.canCraft(hero,parsed)??null}catch{}try{usable=officialJewels?.canUse(hero,parsed)??null}catch{}}
      return {id,name:label(jewelName,id),craftable,usable,sources:craftable===true?[{type:'official-recipe'}]:[]};});
  }
  return {gearDefinitions,cardDefinitions,gemDefinitions};
}
