import {festivalOfStage,festivalControls} from "../ro-survivors-frontend-2026-12-02/standalone-festivals.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source=readFileSync(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
const extract=(start,end)=>source.split(start)[1].split(end)[0];
const body=["useLocalFestivalIncense","useXmasStocking"].map(name=>"function "+name+extract("function "+name,"\n}")+"\n}").join("\n");
const spawn=extract("if(localFestival&&m.rare&&!e){","\n  }");
const launch=extract("await Zi(t,void 0,diff,physicalStage,null,1,null,null,null,",",launch)");
for(const stage of ["louyang","xmas","newyear"]){
  test(stage+" training consumes only its own enabled offering, retaining manual preferences",()=>{
    const evaluate=new Function("s","e","manual","materials","festivalOfStage","festivalControls",`
      const n=s,mvpKey=null,offer=e?(${launch}):undefined,ku=7555,XMAS_STAGE="xmas",XMAS_STOCKING={item:7219,chance:1},$b={incenseChance:1};
      let xmasStockingLit=manual,lit=manual,count=0;
      const Pt=()=>({materials}),Yo=t=>{materials=t.materials},dT=()=>lit,uT=v=>{lit=v};
      const festivalPanels=new Map();
      if(festivalOfStage(s)){
        const panel=festivalControls(festivalOfStage(s),{stash:Pt,save:Yo,info:()=>({}),roll(){},fragments:{},text:x=>x});
        panel.light(manual);festivalPanels.set(s,panel);
      }
      const W={addRareBoss:()=>count++},m={rare:{chance:0}},a={name:"test"};
      ${body}
      ${spawn}
      return [count,materials,lit,xmasStockingLit,festivalPanels.get(s)?.lit()??manual];
    `);
    const run=(s,e,manual,stock)=>evaluate(s,e,manual,{...stock},festivalOfStage,festivalControls);
    const other=stage==="xmas"?"louyang":"xmas",key=stage==="newyear"?6499:stage==="xmas"?7219:7555;
    const stock={7555:2,7219:2,6499:2};
    for(const offers of [undefined,{[other]:true},{[stage]:false}])
      assert.deepEqual(run(stage,{plan:{offers}},true,stock),[0,stock,true,true,true]);
    assert.deepEqual(run(stage,null,true,stock),[1,{...stock,[key]:1},true,true,true]);
    assert.deepEqual(run(stage,null,false,stock),[0,stock,false,false,false]);
    const session={plan:{offers:{[stage]:true}}};
    let left=stock;
    for(const remaining of [1,0,-1]){
      const result=run(stage,session,false,left);
      assert.deepEqual(result,[remaining<0?0:1,{...stock,[key]:Math.max(0,remaining)},false,false,false]);
      left=result[1];
    }
    assert.deepEqual(run(stage,session,true,left),[0,left,true,true,true]);
  });
}
