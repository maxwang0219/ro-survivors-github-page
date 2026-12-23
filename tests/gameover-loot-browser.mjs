import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// The end-of-run summary lets players open the details of each looted item or card.
const repo = fileURLToPath(new URL("../", import.meta.url));
const artifacts = new URL("../test-results/gameover-loot/", import.meta.url);
await mkdir(artifacts, { recursive: true });
const server = spawn("python3", ["serve_local.py", "--no-browser", "--port", "0"], { cwd: repo });
const url = await new Promise((resolve, reject) => {
  let output = "";
  const timeout = setTimeout(() => reject(new Error("Local server did not start")), 10000);
  server.stdout.on("data", data => {
    output += data;
    const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
    if (match) { clearTimeout(timeout); resolve(match[0]); }
  });
  server.once("error", reject);
});

const hook = `
window.__lootTest={
 grouped(){
  const skills = ["venom_knife","sonic_blow","throw_stone","envenom","poison_bomb"];
  W.runLoot = Array.from({length:23},(_,i)=>({
    id:[1252,2607,2609,2301,1219][i%5], quality:5, tier:4, ilvl:60,
    affixes:i===22 ? [] : i===21 ? [{stat:"basic",value:.1}] :
      [{stat:"skill",skill:skills[i%5],value:(i+10)/100}]
  }));
  DC(W,true,null,st('loot-test'),()=>{});
 },
 withoutT4Relics(){
  W.runLoot=W.runLoot.filter(item=>item.tier!==4 || item.quality!==5);
  DC(W,true,null,st('loot-test'),()=>{});
 },
 async summary(){
  cl();Gt.hide();Es.ticker.stop();
  const job='swordsman';
  const c={...OI(job),id:'loot-test',name:'戰利品測試',slot:0,job,
   look:{gender:'m',hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:60,jobLevel:50};
  io(c);await Zi(st(c.id),undefined,{...An,pace:1},'prontera');
  const gear=Object.keys(Ae).filter(id=>Ae[id].slot&&!Ae[id].starter).slice(0,2);
  W.runLoot=[[1,5],[4,5],[2,5],[3,5],[4,5],[4,0],[4,1],[4,2],[4,3],[4,4]]
    .map(([tier,quality],i)=>({id:gear[i===4?1:0],quality,affixes:[],ilvl:20+i,tier}));
  for (const i of [1,4]) W.runLoot[i].affixes=[{stat:"skill",skill:"sonic_blow",value:i/10}];
  W.runJewels=["g.str.1","r.sonic_blow.4","r.grimtooth.4","y.sonic_blow.haste.4","g.str.4"];
  const before=JSON.stringify([W.runLoot,W.runJewels]);
  W.runCards=Object.keys(Zt).slice(0,2);
  DC(W,!1,null,st(c.id),()=>{});
  if(before!==JSON.stringify([W.runLoot,W.runJewels]))throw Error("Reward arrays mutated");
  return {gear:[...gear].reverse().map(id=>to(id,'')),card:jt(W.runCards[0])};
 },
 settle(){ve('gameover');W.state='play';W.runLoot=[{id:1964,quality:4,affixes:[],ilvl:68,tier:4}];W.runCards=[];Pc(!0);},
 bag:()=>Pt().inventory.map(item=>item.itemId),
 town:()=>!!ce&&!W&&document.getElementById('loading').classList.contains('hidden'),
 update:()=>Bb()
};`;

let browser;
try {
  const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  browser = await chromium.launch({ ...(existsSync(chrome) ? { executablePath: chrome } : {}),
    headless: true, args: ["--enable-unsafe-swiftshader"] });
  const main = await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js", import.meta.url), "utf8");
  const open = async (search, viewport) => {
    const context = await browser.newContext({ viewport, locale: "zh-TW", serviceWorkers: "block" });
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem("ro-survivors:settings", JSON.stringify({ lang: "zh-TW", muted: true })));
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/build/main-B5fPZH1M.js", route => route.fulfill({ contentType: "text/javascript", body: main + hook }));
    await page.goto(url + search, { waitUntil: "domcontentloaded" });
    await page.waitForFunction(() => window.__lootTest && !document.querySelector("#sp-play").disabled, undefined, { timeout: 120000 });
    const names = await page.evaluate(() => window.__lootTest.summary());
    await page.locator("#gameover").waitFor({ state: "visible" });
    assert.deepEqual(await page.locator("#go-stats .go-skill-name").allTextContents(), ["音速投擲"]);
    const rewards = page.locator("#go-stats .go-items img");
    assert.deepEqual(await rewards.evaluateAll(images => images.map(image => image.className)),
      ["q5", "q5"]);
    assert.deepEqual(await rewards.evaluateAll(images => images.slice(0, 2).map(image => image.dataset.goLoot)), ["4", "1"]);
    const cards = page.locator("#go-stats .go-cards img");
    assert.deepEqual(await cards.evaluateAll(images => images.map(image => image.dataset.goCard)), ["0", "1"]);
    return { page, errors, names };
  };
  const verifyGroups = async page => {
    await page.evaluate(() => window.__lootTest.grouped());
    const grid = page.locator("#go-stats .go-skill-groups");
    const headings = await grid.locator(".go-skill-name").allTextContents();
    assert.equal(new Set(headings).size, 7);
    assert.deepEqual(headings.slice(-2), ["普通攻擊","無技能詞綴"]);
    assert.equal(await grid.locator("img").count(), 23);
    assert.equal(await grid.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
    const last = grid.locator("img").last();
    await last.scrollIntoViewIfNeeded();
    assert.equal(await last.getAttribute("data-go-loot"), "22");
    await grid.evaluate(el => { el.scrollTop = 0; });
  };
  const dialog = async (page, target, name, detail) => {
    await target.click();
    await page.locator("#npc-dialog").waitFor({ state: "visible" });
    assert.equal(await page.locator("#npc-name").textContent(), name);
    assert.equal(await page.locator(`#npc-text ${detail}`).count(), 1);
    await page.locator("#npc-options button.primary").click();
    await page.locator("#npc-dialog").waitFor({ state: "hidden" });
  };

  // Desktop: hovering shows the item tooltip, and clicking opens the details.
  {
    const { page, errors, names } = await open("", { width: 1280, height: 900 });
    const item = page.locator("#go-stats .go-items img[data-go-loot]").first();
    await item.hover();
    const tip = page.locator(".tooltip.item-tip");
    await tip.waitFor({ state: "visible" });
    assert.match(await tip.textContent(), new RegExp(names.gear[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    await dialog(page, item, names.gear[0], ".tip-icon");
    await dialog(page, page.locator("#go-stats .go-cards img[data-go-card]").first(), names.card, ".tip-card");
    await page.screenshot({ path: fileURLToPath(new URL("desktop.png", artifacts)) });
    await verifyGroups(page);
    const cardImages = page.locator("#go-stats .go-cards");
    const originalCards = await cardImages.innerHTML();
    await page.evaluate(() => window.__lootTest.withoutT4Relics());
    assert.equal(await page.locator("#go-stats .go-items img").count(), 0);
    assert.match(await page.locator("#go-stats .go-items").innerText(), /T4 聖物裝備/);
    assert.equal(await cardImages.innerHTML(), originalCards);
    assert.deepEqual(errors, []);
  }

  // Touch: there is no hover, so a tap opens the details.
  {
    const { page, errors, names } = await open("?touch", { width: 390, height: 844 });
    const item = page.locator("#go-stats .go-items img[data-go-loot]").nth(1);
    await item.click();
    await page.locator("#npc-dialog").waitFor({ state: "visible" });
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest("#npc-dialog") != null), true);
    await page.screenshot({ path: fileURLToPath(new URL("touch.png", artifacts)) });
    assert.equal(await page.locator("#npc-name").textContent(), names.gear[1]);
    assert.equal(await page.locator("#npc-text .tip-icon").count(), 1);
    assert.equal(await page.locator(".tooltip.item-tip:not(.hidden)").count(), 0);
    await page.locator("#npc-options button.primary").click();
    await verifyGroups(page);
    assert.deepEqual(errors, []);
  }

  // A new version is offered in town right after a run. While the device cannot
  // store the loot, accepting the update must keep the page, not lose the item.
  {
    const { page, errors } = await open("", { width: 1280, height: 900 });
    await page.evaluate(() => {
      window.transaction = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = () => { throw new DOMException("Connection lost", "UnknownError"); };
      window.__lootTest.settle();
    });
    await page.locator("#btn-restart").click();
    await page.waitForFunction(() => window.__lootTest.town(), undefined, { timeout: 60000 });
    await page.evaluate(() => { window.samePage = true; window.__lootTest.update(); });
    const update = page.locator("#npc-options button.primary");
    await update.click();
    await page.locator("#npc-name").getByText("進度尚未存好").waitFor();
    await page.screenshot({ path: fileURLToPath(new URL("unsaved.png", artifacts)) });
    assert.equal(await page.evaluate(() => window.samePage), true);
    await page.evaluate(() => { IDBDatabase.prototype.transaction = window.transaction; });
    await Promise.all([page.waitForEvent("load"), update.click()]);
    await page.waitForFunction(() => window.__lootTest && !document.querySelector("#sp-play").disabled, undefined, { timeout: 60000 });
    assert.ok((await page.evaluate(() => window.__lootTest.bag())).includes(1964), "the loot survives the update");
    assert.deepEqual(errors, []);
  }
  console.log("gameover loot details ok");
} finally {
  await browser?.close();
  server.kill();
}
