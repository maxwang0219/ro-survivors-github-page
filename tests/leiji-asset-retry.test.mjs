import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createLeijiAssetRetry,settleLeijiAssetBatch,LEIJI_ASSET_RETRY_DELAYS,LEIJI_ASSET_RETRY_BUDGET_MS} from "../ro-survivors-frontend-2026-12-02/standalone-map-assets.js";

test("one launch retries twice with backoff then returns to manual without resetting budget",async()=>{
  let now=0;const waits=[],reports=[];
  const policy=createLeijiAssetRetry({active:()=>true,now:()=>now,wait:async(ms)=>{waits.push(ms);now+=ms;return true},onRetry:e=>reports.push(e)});
  const failure=new Error("Missing battle sheets");
  assert.equal(await policy.afterFailure(failure),"retry");
  assert.equal(await policy.afterFailure(failure),"retry");
  assert.equal(await policy.afterFailure(failure),"manual");
  assert.equal(await policy.afterFailure(failure),"manual");
  assert.deepEqual(waits,[...LEIJI_ASSET_RETRY_DELAYS]);
  assert.deepEqual(reports.map(x=>[x.attempt,x.maximum,x.delay]),[[1,2,750],[2,2,2000]]);
});
test("retry budget also rejects a slow sequence or a delayed background timer",async()=>{
  let now=0;const policy=createLeijiAssetRetry({active:()=>true,now:()=>now,wait:async()=>{now+=LEIJI_ASSET_RETRY_BUDGET_MS+1;return true}});
  assert.equal(await policy.afterFailure(new Error()),"manual");
  assert.equal(await policy.afterFailure(new Error()),"manual");
});
test("stop interrupts actual backoff and prohibits further retry",async()=>{
  const abort=new AbortController();
  const policy=createLeijiAssetRetry({active:()=>true,signal:abort.signal,delays:[30_000]});
  const pending=policy.afterFailure(new Error());
  abort.abort();
  assert.equal(await pending,"cancelled");
  assert.equal(await policy.afterFailure(new Error()),"cancelled");
  assert.equal(policy.current(),false);
});
test("ownership, manual takeover and stage authority are rechecked after the timer",async()=>{
  let active=true;const policy=createLeijiAssetRetry({active:()=>active,wait:async()=>{active=false;return true}});
  assert.equal(await policy.afterFailure(new Error()),"cancelled");
  assert.equal(policy.current(),false);
});
test("asset rejection drains other native loader promises before another attempt",async()=>{
  let release,finished=false;
  const sibling=new Promise(resolve=>release=resolve);
  const error=new Error("network");
  const pending=settleLeijiAssetBatch([Promise.reject(error),sibling]).catch(e=>{finished=true;assert.equal(e,error)});
  await Promise.resolve();await Promise.resolve();
  assert.equal(finished,false);
  release("value");
  await pending;assert.equal(finished,true);
  assert.deepEqual(await settleLeijiAssetBatch([1,Promise.resolve(2),null]),[1,2,null]);
});
test("native launch wires retry policy only to authorized standalone LeiJi and preserves manual dialog",async()=>{
  const source=await readFile(new URL("../ro-survivors-frontend-2026-12-02/build/main-B5fPZH1M.js",import.meta.url),"utf8");
  assert.match(source,/if\(!launch\|\|launch.kind==="localMvp"\)return null/);
  assert.match(source,/trainingAuthorityFor\(session,"preflight",proofStage\)===task/);
  assert.match(source,/stopController\.abort\(\);revokeTrainingAuthority\(\)/);
  assert.match(source,/standalone&&!n&&!i&&!southGateSoloLaunching\?trainingSceneAssetRetry\(trainingLaunch,s\):null/);
  assert.match(source,/assetRetry\?settleLeijiAssetBatch\(tasks\):Promise\.all\(tasks\)/);
  assert.match(source,/else if \(!await retrySceneAssets\(error\)\) return returnFromFailedLaunch\(a.id\)/);
  assert.match(source,/未扣除場次/);
  assert.match(source,/if\(assetRetry&&!assetRetry\.current\(\)\)return assetRetry\.returnToPlayer\(a.id\)/);
});
