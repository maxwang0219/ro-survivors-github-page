import test from "node:test";
import assert from "node:assert/strict";
import {bindChestPanel,selectChestTarget} from "../ro-survivors-frontend-2026-12-02/ui-session.js";

for (const slot of ["potion", "elixir", "blessing", "deity", "attribute"]) {
  test(`selecting a ${slot} chest item updates the target and collapses its section`, () => {
    const targets = [];
    const panel = {open:true};
    let redraws = 0;
    const item = {id:`${slot}-choice`, slot};
    selectChestTarget(targets,item,-1,false,panel,()=>redraws++);
    assert.deepEqual(targets,[item]);
    assert.equal(panel.open,false);
    assert.equal(redraws,1);
  });
}

test("replacing or clearing a selected target also collapses that section", () => {
  const oldItem = {id:"old",slot:"attribute"};
  const replacement = {id:"new",slot:"attribute"};
  const targets = [oldItem];
  const panel = {open:true};
  let redraws = 0;
  selectChestTarget(targets,replacement,0,false,panel,()=>redraws++);
  assert.deepEqual(targets,[replacement]);
  assert.equal(panel.open,false);
  panel.open = true;
  selectChestTarget(targets,replacement,0,true,panel,()=>redraws++);
  assert.deepEqual(targets,[]);
  assert.equal(panel.open,false);
  assert.equal(redraws,2);
});
test("opening elixir closes potion even without native details grouping", () => {
  const panels=[];
  const container={querySelectorAll:()=>panels.filter(p=>p.open)};
  function open(){
    const row={style:{}};
    const panel={lastElementChild:row,setAttribute(){},addEventListener(_,fn){this.toggle=fn}};
    panels.push(panel);
    bindChestPanel(container,panel,row);
    assert.equal(row.style.display,"none");
    panel.open=true;
    panel.toggle();
    assert.equal(row.style.display,"");
    return panel;
  }
  const potion=open(), elixir=open();
  assert.equal(potion.open,false);
  assert.equal(potion.lastElementChild.style.display,"none");
  selectChestTarget([],{slot:"elixir"},-1,false,elixir,()=>{
    assert.equal(elixir.lastElementChild.style.display,"none");
  });
});
