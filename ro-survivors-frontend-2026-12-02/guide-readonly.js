// Page-only imports. Never initialize the game profile or cloud client in the catalogue.
const unavailable=()=>{throw new Error("Game storage unavailable on directory page")};
export const createClient=unavailable, selectSaveSlot=unavailable, bindLegacySlot=unavailable, writeSaveJSON=unavailable, accountSlot=unavailable, legacySlot=unavailable;
export const slotPrefix="directory:",guestPrefix=slotPrefix,savePrefix=()=>slotPrefix,saveSlotEpoch=()=>0,captureSaveSlot=()=>()=>true,saveKey=k=>slotPrefix+k;
export const isProgressKey=()=>false,sessionSave={getItem:()=>null,setItem:unavailable,removeItem:unavailable},progressStorage=sessionSave,progressSaved=async()=>true;

export const mailKey="directory:mail",validMailState=()=>false,validLetterId=()=>false,eraseProgress=unavailable,settlementEffectsKey=k=>k+":settlement-effects.v1";
