import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

// Re-run every native flow and alternative with asymmetric old/new refinement.
// Portable environment setup for Windows, macOS and the Linux CI host.
const test=fileURLToPath(new URL('../tests/npc-primary-refine-browser.mjs',import.meta.url));
for(const mode of ['NPC_MATRIX','NPC_ALTERNATIVES']){
  const env={...process.env,NPC_MATRIX:'0',NPC_ALTERNATIVES:'0',NPC_SHARD:'0/1',[mode]:'1'};
  const result=spawnSync(process.execPath,[test],{env,stdio:'inherit'});
  if(result.error)throw result.error;
  if(result.status!==0)process.exit(result.status??1);
}
