import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {existsSync} from "node:fs";
import {mkdir,readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {chromium} from "playwright";

const repo = new URL("../",import.meta.url);
const results = fileURLToPath(new URL("test-results/card-gacha/",repo));
await mkdir(results,{recursive:true});
const main = await readFile(new URL("ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",repo),"utf8");
const chrome = process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const server = spawn("python3",["serve_local.py","--no-browser","--port","0"],{cwd:repo});
let browser, page;
try {
  const url = await new Promise((resolve,reject) => {
    const timeout = setTimeout(() => reject(Error("Server startup timeout")),10000);
    let output = "";
    server.stdout.on("data", data => {
      output += data;
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+\//);
      if (match) { clearTimeout(timeout); resolve(match[0]); }
    });
    server.once("error",reject);
  });
  browser = await chromium.launch({...(existsSync(chrome)?{executablePath:chrome}:{}),headless:true,
    args:["--enable-unsafe-swiftshader"]});
  const context = await browser.newContext({viewport:{width:1280,height:850},serviceWorkers:"block",locale:"zh-TW",hasTouch:true,reducedMotion:"no-preference"});
  page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on("pageerror",error => {errors.push(error.message);console.error(error);});
  await page.route("**/*",route => route.request().url().startsWith(url) ? route.continue() : route.abort());
  await page.route("**/cloud-save-config.json",r => r.fulfill({json:{}}));
  // This harness is appended only to the intercepted module, never the site.
  await page.route("**/build/main-B5fPZH1M.js",r => r.fulfill({contentType:"text/javascript",body:main+`
    window.gachaTest = {
      make() {
        const hero = {...OI("swordsman"), id:"gacha-test", name:"測試角色", slot:0, job:"swordsman",
          look:{gender:"m",hair:1,hairColor:0,cloth:0},record:II(),createdAt:Date.now(),level:1,jobLevel:1};
        io(hero);
        window.dispatchEvent(new Event("ro-local-save-imported"));
      },
      ready: () => ce?.npcs.some(n => n.id === "card-gacha") && gi("lobby-ui") && !gi("loading"),
      pool: async () => (await import("../standalone-card-gacha.js")).cardGachaPool(Zt),
      cardIds: () => Object.values(Zt).map(card => card.id),
      mvpCards: () => Object.values(Zt).filter(card => Xe[card.monster]?.boss === "mvp").map(card => card.id),
      read: () => Lw(xa(Ir)),
      seed: cards => Yo({...Pt(), cards, prizeEnd:{94147:Date.now()+86400000}}),
    };
  `}));
  const ready = () => page.waitForFunction(()=>window.gachaTest&&!document.querySelector("#sp-play").disabled,null,{timeout:90000});
  const shot = name => page.screenshot({path:results+name+".png",animations:"disabled"});
  await page.goto(url,{waitUntil:"domcontentloaded"});
  await ready();
  assert.equal(await page.evaluate(() => performance.getEntriesByType("resource")
    .some(entry => entry.name.includes("standalone-card-gacha."))), false, "the title screen skips the machine");
  await page.locator("#sp-play").click();
  await page.locator("#charselect:not(.hidden)").waitFor();
  await page.evaluate(()=>window.gachaTest.make());
  await page.locator("#btn-play").click();
  await page.waitForFunction(()=>window.gachaTest.ready());
  const pool = await page.evaluate(()=>window.gachaTest.pool());
  const mvps = await page.evaluate(()=>window.gachaTest.mvpCards());
  console.log("Pool:", pool.length, "MVP:",pool.filter(id=>mvps.includes(id)).length);
  const ids = await page.evaluate(()=>window.gachaTest.cardIds());
  assert.deepEqual(pool, ids.filter(id=>id!==94147 && id!==94148));
  assert.ok([4001,4003,4146,4147,4625,4318,4196,4210,4330].every(id=>pool.includes(id)));

  const seed = cards => page.evaluate(c=>window.gachaTest.seed(c),cards);
  const read = () => page.evaluate(()=>window.gachaTest.read());
  const cards = {4001:7,4002:5,4004:1,4006:1,4008:4,4023:2,4147:2,4625:1,94147:12,94148:11};
  await seed(cards);
  const before = await read();
  await shot("plaza");
  await page.locator(".card-gacha-label").click();
  const picker = page.locator(".cg-pick");
  await picker.waitFor();
  assert.ok((await picker.locator(".cg-hint").innerText()).includes(`卡池共 ${pool.length} 種，包含節慶卡和世界王卡`));
  assert.equal(await picker.locator("[data-card='94147'],[data-card='94148']").count(),0);
  assert.equal(await picker.locator("[data-card='4147']").count(),1);
  const primary = page.locator("#npc-options .primary");
  const op = (id,action) => picker.locator(`[data-card="${id}"] [data-op="${action}"]`);
  assert.ok(await primary.isDisabled());
  await op(4001,"max").click();
  await op(4002,"max").click();
  await op(4001,"minus").click();
  assert.ok(await primary.isDisabled());
  await op(4001,"plus").click();
  assert.ok(await op(4002,"plus").isDisabled());
  await shot("picker");
  for (const [width,height] of [[390,844],[844,390]]) {
    await page.setViewportSize({width,height});
    await shot("picker-"+width);
    assert.ok(await picker.evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.querySelector(".cg-list").scrollWidth<=el.clientWidth+1));
  }
  await page.setViewportSize({width:1280,height:850});
  await primary.click();
  assert.deepEqual(await read(),before);
  await shot("review");
  await page.locator("#npc-options button:last-child").click();
  await picker.locator(".cg-clear").click();
  assert.ok(await primary.isDisabled());
  await picker.locator("input").fill("巴風特");
  assert.equal(await picker.locator(".cg-row:visible").count(),1);
  await picker.locator("input").fill("");
  await op(4001,"max").click();
  await op(4002,"max").click();
  await primary.click();
  await primary.evaluate(btn=>{btn.click();btn.click();});
  const reward = Number(await page.locator(".cg-result").getAttribute("data-reward"));
  assert.ok(pool.includes(reward));
  const expected = {...before,cards:{...cards,4002:2}};
  delete expected.cards[4001];
  expected.cards[reward]=(expected.cards[reward]??0)+1;
  assert.deepEqual(await read(),expected);
  await shot("reward");
  await primary.click();
  await picker.waitFor();
  assert.ok(await primary.isDisabled());
  await page.keyboard.press("Escape");
  await picker.waitFor({state:"hidden"});
  await page.reload({waitUntil:"domcontentloaded"});
  await ready();
  assert.deepEqual(await read(),expected);
  await page.locator("#sp-play").click();
  await page.locator("#btn-play").click();
  await page.waitForFunction(()=>window.gachaTest.ready());
  await page.locator(".card-gacha-label").click();
  await picker.waitFor();
  await page.keyboard.press("Escape");
  // A later inventory change must invalidate the pending exchange.
  const prompt = page.locator("#lobby-prompt").filter({hasText:"卡片轉蛋機"});
  await seed({4001:10,94147:1});
  await prompt.click();
  await op(4001,"max").click();
  await primary.click();
  await seed({4001:9,94147:1});
  const changed = await read();
  await primary.click();
  await page.locator("#npc-text").filter({hasText:"抽卡失敗"}).waitFor();
  assert.deepEqual(await read(),changed);
  await page.keyboard.press("Escape");
  await prompt.click();
  await picker.locator(".cg-low").filter({hasText:"還差 1 張"}).waitFor();
  await op(4001,"max").click();
  assert.ok(await primary.isDisabled());
  await page.keyboard.press("Escape");
  // Control only the synchronous draw in this test. Freeze the reveal so a slow
  // browser can inspect the saved card and exercise skip before it finishes.
  const stage = page.locator(".cg-stage");
  const drawForPreview = async id => {
    await seed({4002:10,94147:1});
    await prompt.click();
    await op(4002,"max").click();
    await primary.click();
    assert.ok(pool.includes(id));
    await primary.evaluate((btn, roll) => {
      const random = Math.random;
      try {
        Math.random = () => roll;
        btn.click();
      } finally { Math.random = random; }
      const scene = document.querySelector(".cg-stage");
      for (const anim of scene?.getAnimations({subtree:true}) ?? []) anim.pause();
    }, (pool.indexOf(id) + .5) / pool.length);
    assert.deepEqual((await read()).cards, {[id]:1,94147:1});
  };

  await page.setViewportSize({width:390,height:844});
  await drawForPreview(4147);
  await stage.getByText("MVP").waitFor();
  assert.ok(await stage.evaluate(s => {
    const names = s.getAnimations({subtree:true}).map(a => a.animationName);
    return ["cg-shake","cg-drop","cg-lid","cg-base","cg-flip","cg-emblem"].every(n => names.includes(n));
  }));
  const saved = await read();
  await stage.tap();
  await page.locator('.cg-result.cg-mvp[data-reward="4147"]').waitFor();
  assert.deepEqual(await read(),saved);
  await page.keyboard.press("Escape");

  await page.setViewportSize({width:844,height:390});
  await drawForPreview(4001);
  assert.ok(await stage.isVisible());
  assert.equal(await stage.locator(".cg-emblem").count(),0);
  assert.ok(await stage.evaluate(s => {
    const box = s.querySelector(".cg-skip").getBoundingClientRect();
    return box.top >= 0 && box.bottom <= innerHeight;
  }));
  await page.keyboard.press("Escape");
  await prompt.click();
  await picker.waitFor();
  assert.deepEqual((await read()).cards,{4001:1,94147:1});
  await page.keyboard.press("Escape");

  await page.emulateMedia({reducedMotion:"reduce"});
  await page.setViewportSize({width:1280,height:850});
  await drawForPreview(4147);
  assert.equal(await stage.count(),0);
  await page.locator('.cg-result.cg-mvp[data-reward="4147"]').waitFor();
  assert.deepEqual(errors,[]);
  console.log("Card gacha plaza, selection, draw and reload passed");
} catch (error) {
  await page?.screenshot({path:results+"failure.png"});
  throw error;
} finally {await browser?.close();server.kill();}
