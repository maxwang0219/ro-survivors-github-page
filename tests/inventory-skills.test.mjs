import assert from "node:assert/strict";
import test from "node:test";
import { matchesAttribute, matchesRoll, matchesAnyAttribute } from "../ro-survivors-frontend-2026-12-02/standalone-inventory-skills.js";

test("equipment attributes use rolled affixes only, including legacy dodge", () => {
  const item = {affixes:[{stat:"skill",skill:"bash"}, {stat:"vit"}, {stat:"cd"}, {stat:"dodge"}],
    jewels:["g.str.4"], bonuses:[{stat:"armor"}], cards:[4115]};
  for (const stat of ["", "vit", "cd", "flee"]) assert.ok(matchesAttribute(item, stat));
  for (const stat of ["str", "armor", "skill", "bash"]) assert.ok(!matchesAttribute(item, stat));
  assert.equal(matchesAttribute({}, "vit"), false);
  for (const stat of "str agi vit int dex luk cd flee crit pierce area hp armor spd discovery dmg cast regen pickup exp zeny".split(" "))
    assert.ok(matchesAttribute({affixes:[{stat}]}, stat));
});
import { indexInventory, inventoryPages, itemBonuses, skillCatalogue } from "../ro-survivors-frontend-2026-12-02/standalone-inventory-skills.js";

const jobs = [{id:"mage", name:"魔法師"}, {id:"thief", name:"盜賊"}, {id:"assassin", name:"刺客"}];
const skillIds = {mage:["firebolt", "shared", "coldbolt"], thief:["throw_stone","shared"], assassin:["sonic_blow"]};
const catalogue = lineage => skillCatalogue(jobs, lineage, id => skillIds[id], id => ({name:id}), "普通攻擊");
const rules = {
  affixes: item => item.affixes ?? [],
  socketCount: tier => tier >= 3 ? 2 : 0,
  parseJewel: key => key === "invalid" ? null : { color:key[0], what:key.split(".")[1] },
  jewelValue: (_, item) => item.double ? 0.08 : 0.04
};
const gear = (uid, ...ids) => ({uid, affixes:ids.map(skill => ({skill,dmg:.15}))});
const index = items => indexInventory(items, catalogue(["thief","assassin"]), rules);
const groups = result => result.pages.flat().map(part => part.group.id);

test("base and promoted skill pools lead, even for skills shared with other jobs", () => {
  const items = [gear(1,"firebolt"),gear(2,"sonic_blow"),gear(3,"shared"),gear(4,"throw_stone"),gear(5,"basic"),gear(6)];
  const bag = index(items);
  assert.deepEqual(bag.groups.filter(g => g.own).map(g => g.id), ["throw_stone","shared","sonic_blow"]);
  assert.deepEqual(groups(inventoryPages(bag,"",true,"none")),
    ["throw_stone","shared","sonic_blow","firebolt","basic",""]);
  assert.deepEqual(bag.groups.find(g => g.id==="shared").job,"盜賊");
  const mage = indexInventory(items,catalogue(["mage"]),rules);
  assert.deepEqual(mage.groups.filter(g => g.own).map(g => g.id), ["firebolt","shared"]);
  assert.equal(mage.items.length,items.length);
});

test("a piece belongs to every distinct skill, once per group and once in filtered results", () => {
  const piece = {...gear(1,"firebolt"), tier:4, jewels:["r.firebolt.0","r.coldbolt.0"], double:true};
  const other = gear(2,"coldbolt");
  const empty = gear(3);
  const before = structuredClone(piece);
  const bag = index([piece,other,empty]);
  assert.deepEqual(bag.buckets.get("firebolt"), [piece]);
  assert.deepEqual(bag.buckets.get("coldbolt"), [piece,other]);
  assert.equal(Math.round(bag.bonuses.get(piece).get("firebolt")*100),23);
  assert.deepEqual(inventoryPages(bag,"*",true,"none").matches,[piece,other]);
  assert.deepEqual(groups(inventoryPages(bag,"firebolt",true,"none")),["firebolt"]);
  assert.deepEqual(inventoryPages(bag,"unknown",false,"none").pages,[]);
  assert.deepEqual(piece,before);
});

test("yellow utility, invalid gems, non-skill stats and closed sockets never inflate skill damage", () => {
  assert.deepEqual([...itemBonuses({tier:3,jewels:["y.firebolt.area.0","o.crit.0"]},rules)], [["firebolt",0]]);
  assert.deepEqual([...itemBonuses({tier:3,jewels:["invalid",null,"r.firebolt.0"]},rules)],[]);
  assert.deepEqual([...itemBonuses({tier:2,jewels:["r.firebolt.0"]},rules)],[]);
  assert.deepEqual([...itemBonuses({tier:3,jewels:["r.basic-mage.0"]},rules)],[["basic",.04]]);
});

test("large inventories preserve incoming sort order and contain no lost cells across page boundaries", () => {
  const items = Array.from({length:1363},(_,i)=>gear(i, i%2 ? "throw_stone":"firebolt"));
  const bag = index(items);
  const plain = inventoryPages(bag,"",false,"none").pages;
  assert.equal(plain.length,29);
  assert.deepEqual(plain.flatMap(page => page[0].items),items);
  const result = inventoryPages(bag,"",true,"none");
  assert.ok(result.pages.every(page => page.reduce((count,part)=>count+part.items.length,0)<=48));
  assert.equal(result.pages[1][0].offset,48);
  const rows = result.pages.flatMap(page=>page.flatMap(g=>g.items));
  assert.deepEqual(rows,[...items.filter(x=>x.uid%2),...items.filter(x=>!(x.uid%2))]);
});

test("a selected skill sorts by its damage bonus before pagination in both views", () => {
  const utility = { uid: "utility", tier: 4, jewels: ["y.firebolt.area.0"] };
  const common = Array.from({ length: 48 }, (_, i) => gear(i, "firebolt"));
  const strongest = {
    uid: "strongest", tier: 4, jewels: ["r.firebolt.0"],
    affixes: [{ skill: "firebolt", dmg: .18 }]
  };
  const unrelatedBonus = {
    uid: "unrelated", affixes: [{ skill: "coldbolt", dmg: .9 }, { skill: "firebolt", dmg: .1 }]
  };
  const items = [utility, ...common, unrelatedBonus, strongest];
  const bag = index(items);
  const expected = [strongest, ...common, unrelatedBonus, utility];

  for (const grouped of [false, true]) {
    const result = inventoryPages(bag, "firebolt", grouped, "none");
    assert.deepEqual(result.matches, expected);
    assert.deepEqual(result.pages.flat().flatMap(part => part.items), expected);
    assert.equal(result.pages[0][0].items.length, 48);
  }
  assert.deepEqual(bag.buckets.get("firebolt"), items);
});

test("each skill ranks the same gear independently, with stable badge ties and no stash changes", () => {
  const pair = (uid, fire, cold) => ({ uid, affixes: [
    {skill:"firebolt", dmg:fire}, {skill:"coldbolt", dmg:cold}
  ] });
  const a = pair("a", .15, .34), b = pair("b", .34, .12), c = pair("c", .1501, .20);
  const items = [a, b, c, gear("plain")];
  const bag = index(items);
  for (const filter of ["", "*"]) {
    const rows = inventoryPages(bag, filter, true, "none").pages.flat();
    assert.deepEqual(rows.find(r => r.group.id === "firebolt").items, [b,a,c]);
    assert.deepEqual(rows.find(r => r.group.id === "coldbolt").items, [a,c,b]);
  }
  assert.deepEqual(bag.buckets.get("firebolt"), [a,b,c]);
  assert.deepEqual(inventoryPages(bag, "", false, "none").matches, items);
});

test("short groups stay whole, legacy skills remain visible, and unnamed equipment comes last", () => {
  const items=[gear(1),...Array.from({length:9},(_,i)=>gear(i+2,"legacy_"+i))];
  const result=inventoryPages(index(items),"",true,"none");
  assert.deepEqual(result.pages.map(page=>page.length),[5,5]);
  assert.equal(result.pages[1].at(-1).group.name,"none");
  assert.equal(inventoryPages(index([]),"",true,"none").pages.length,0);
});

test("exclusion of any affix or socket takes precedence over a match on another skill", () => {
  const combo = {...gear(1,"firebolt"), tier:4, jewels:["r.coldbolt.0"]};
  const utility = {...gear(2), tier:4, jewels:["y.coldbolt.area.0"]};
  const plain = gear(3);
  const kept = gear(4,"firebolt");
  const bag = indexInventory([combo,utility,plain,kept,gear(5,"basic")],catalogue(["mage"]),rules,
    new Set(["coldbolt","basic"]));
  assert.deepEqual(bag.items,[plain,kept]);
  assert.deepEqual(inventoryPages(bag,"firebolt",false,"none").matches,[kept]);
  assert.deepEqual(inventoryPages(bag,"-",false,"none").matches,[plain]);
  assert.deepEqual(groups(inventoryPages(bag,"-",true,"none")),[""]);
});

test("bag facets match any selected value and use only the requested skill's raw roll",()=>{
  const item={affixes:[{stat:"skill",skill:"bash",value:.17},{stat:"skill",skill:"bolt",value:.18},
    {stat:"cd",value:.20}],refine:7,jewels:["r.bash.1"]};
  const rolls=new Set([10,17,20]);
  assert.ok(matchesAnyAttribute(item,new Set(["str","cd"])));
  assert.ok(!matchesAnyAttribute(item,new Set(["str","vit"])));
  for(const id of ["","*","bash"]) assert.ok(matchesRoll(item,id,rolls));
  for(const id of ["-","bolt"]) assert.ok(!matchesRoll(item,id,rolls));
  assert.ok(!matchesRoll(item,"",new Set([20])));
  assert.ok(!matchesRoll({...item,unid:true},"",rolls));
  assert.ok(matchesRoll({},"",new Set()));
  for(const n of [10,20]) assert.ok(matchesRoll({affixes:[{stat:"basic",value:n/100}]},"basic",rolls));
});

test("multiple skills give one sale row per item and ordered matching skill groups",()=>{
  const gear=(...pairs)=>({affixes:pairs.map(([skill,value])=>({stat:"skill",skill,value}))});
  const rules={affixes:item=>item.affixes.map(a=>({skill:a.skill,dmg:a.value}))};
  const both=gear(["a",.17],["b",.20]), one=gear(["a",.20],["b",.12]);
  const other=gear(["a",.12],["c",.20]), skills=["a","b"], rolls=new Set([17,20]);
  const index=indexInventory([both,one,other],new Map(),rules,new Set(),rolls);
  const result=inventoryPages(index,skills,true,"plain");
  assert.deepEqual(result.matches,[both,one]);
  assert.deepEqual(result.pages.flat().map(g=>g.items),[[one,both],[both]]);
  assert.deepEqual(inventoryPages(index,skills,false,"plain").pages[0][0].items,[both,one]);
  assert.ok(!matchesRoll(other,skills,rolls));
  assert.ok(matchesRoll(both,skills,rolls));
});

import {guideJobs,guideItems} from "../ro-survivors-frontend-2026-12-02/equipment-guide.js";

test("guide follows added classes, inherited skills, talents and alternate advancements",()=>{
  const data={classes:[{id:"first",name:"First"}],lineage:id=>id==="first"?[id]:["first",id],
    skillsFor:id=>[id+"-skill"],talents:{},advancement:c=>c.job==="second"?{id:"adv-"+c.look.gender,zh:"Advanced"}:null,
    advancedSkills:c=>[{id:c.advancedJob+"-skill"}]};
  assert.equal(guideJobs(data).length,1);
  data.classes.push({id:"second",name:"Second",base:"first",nameF:"Variant"});
  data.talents.new={job:"second",learn:"new",start:{skill:"start"}};
  const jobs=guideJobs(data);
  assert.deepEqual(jobs.map(j=>j.rank),[1,2,3,2,3]);
  assert.deepEqual(jobs[0].skills,["first-skill"]);
  assert.deepEqual(jobs.find(j=>j.id==="adv-f").skills,["adv-f-skill","first-skill","second-skill","new","start"]);
  assert.equal(jobs.find(j=>j.name==="Variant").gender,"f");
});

test("guideJobs includes awakened extended classes under rank 3 for skill and equipment guides",()=>{
  const data={
    classes:[
      {id:"star_gladiator",name:"拳聖",base:"taekwon"},
      {id:"soul_linker",name:"悟靈士",base:"taekwon"},
      {id:"ninja",name:"忍者"},
      {id:"gunslinger",name:"神槍手"},
    ],
    lineage:id=>id==="star_gladiator"||id==="soul_linker"?["taekwon",id]:[id],
    skillsFor:id=>[id+"-skill"],
    talents:{},
    advancement:()=>null,
    advancedSkills:()=>[],
  };
  const jobs=guideJobs(data);
  const rank3=jobs.filter(j=>j.rank===3);
  assert.deepEqual(rank3.map(j=>j.id),["star_gladiator:awakened","soul_linker:awakened","ninja:awakened","gunslinger:awakened"]);
  assert.deepEqual(rank3.map(j=>j.name),["覺醒拳聖","覺醒悟靈士","覺醒忍者","覺醒神槍手"]);
  assert.ok(rank3.every(j=>j.awakened===true&&j.awakenedNote));
  const native=guideJobs({...data,advancement:c=>["star_gladiator","soul_linker"].includes(c.job)
    ?{id:"awakened_"+c.job,zh:"覺醒",awakening:true}:null}).filter(j=>j.rank===3);
  assert.deepEqual(native.map(j=>j.id),["awakened_star_gladiator","awakened_soul_linker","ninja:awakened","gunslinger:awakened"]);
  assert.ok(native.every(j=>j.awakened&&j.awakenedNote));
});

test("guide includes new weapons and armor and reads refreshed sources without stale entries",()=>{
  const data={gear:{},slots:[{gear:"weapon"},{gear:"armor"}],name:String,icon:String,
    weaponName:String,special:()=>false,fits:(c,d)=>c.job===d.job,sources:new Map()};
  assert.deepEqual(guideItems(data),[]);
  for(const [id,slot] of [[1,"weapon"],[2,"armor"],[3,"material"]])data.gear[id]={id,slot,job:"test"};
  data.sources.set(1,[{tier:4,label:"new map"}]);
  const items=guideItems(data);
  assert.deepEqual(items.map(i=>i.id),[1,2]);
  assert.equal(items[0].sources[0].tier,4);
  assert.equal(items[1].fits({job:"test"}),true);
  assert.equal(items[1].fits({job:"other"}),false);
  data.sources.clear();
  assert.deepEqual(guideItems(data)[0].sources,[]);
});
