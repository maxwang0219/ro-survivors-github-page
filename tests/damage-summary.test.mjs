import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const mainJs = fs.readFileSync(path.join(root, "ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js"), "utf8");
const contentCss = fs.readFileSync(path.join(root, "ro-survivors-frontend-2026-12-02/standalone-content.css"), "utf8");

test("damageEnemy skips logDamage for virtual squad attacks (s.squadMid)", () => {
  assert.ok(
    mainJs.includes('if(!s.squadMid){this.logDamage(s.src,s.part??"Golpe",y-C,e.hp,y,s.preserved);C&&this.logDamage("provoke","Golpe",C,e.hp)}'),
    "Expected virtual squad damage (s.squadMid) to be excluded from logDamage"
  );
});

test("fC damage breakdown caps rendered rows to top 5 damage sources", () => {
  assert.ok(
    mainJs.includes("return t.slice(0,5).map((r,l)=>{const c=wg(r),u=r.total/s*100,h=r.total/i*100,{light:m,cls:f}=pC(u,h);"),
    "Expected fC() to render only the top 5 damage rows while keeping true total percentage"
  );
});

test("Game Over loot and cards boxes are enlarged in standalone-content.css", () => {
  assert.ok(contentCss.includes("#go-stats .go-loot .go-box"), "Expected enlarged .go-loot .go-box rule");
  assert.ok(contentCss.includes("min-height: 240px;"), "Expected 240px min-height on loot/card boxes");
  assert.ok(contentCss.includes("width: 40px;") && contentCss.includes("height: 40px;"), "Expected 40px loot icons");
});
