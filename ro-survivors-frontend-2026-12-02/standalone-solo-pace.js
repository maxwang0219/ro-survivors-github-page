// Shared custom raid speed preferences; loaded independently of the battle HUD.
export const SOLO_SPEEDS = Object.freeze([1, 2, 3, 4, 5]);
const abyssKey = id => "ro.abyss.speed.v1."+id;
export function abyssSpeed(id, previous){
  try {
    const speed=Number(localStorage.getItem(abyssKey(id)));
    if(SOLO_SPEEDS.includes(speed))return speed;
  }catch{}
  // Old plans always included 1, even when the player never opened this stage.
  return previous>1 && SOLO_SPEEDS.includes(previous) ? previous : 3;
}
export function rememberAbyssSpeed(id, speed){
  if(!id || !SOLO_SPEEDS.includes(speed))return;
  try{localStorage.setItem(abyssKey(id),String(speed))}catch{}
}
export function soloAbyssDiff(choice,stage,raidTrip,validatePartyTrip){
  // Validate all difficulty fields with the normal protocol, then apply the local clock.
  const pace=SOLO_SPEEDS.includes(choice.pace)?choice.pace:3;
  const trip=validatePartyTrip({stage,diff:{...choice,pace:1}})??raidTrip(stage);
  return {...trip.diff,pace};
}
