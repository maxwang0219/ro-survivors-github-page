// Build a separate portable file. Never mutate live, history or cloud data.
export function officialExport(save) {
  const key = "ro-survivors.characters.v1";
  const heroes = save.data[key].map(hero => {
    const tower = hero.standaloneTower;
    const session = tower?.session;
    if (session?.status !== "finished" || session.checkpoint != null ||
        !Array.isArray(session.char?.inventory)) return hero;
    const char = {...session.char, inventory:[]};
    return {...hero, standaloneTower:{...tower, session:{...session, char}}};
  });
  const {customV1,cloudHash,sourceDevice,...portable}=save;
  const data={...save.data,[key]:heroes};
  for(const name of Object.keys(data)){
    if(!name.startsWith("ro-survivors.run.v1."))continue;
    const {leiji,soloSquad,...run}=data[name];
    // Only the three standard battle speeds are available in the official client.
    if([4,5].includes(run.difficulty?.pace)){
      run.difficulty={...run.difficulty,pace:3};
    }
    data[name]=run;
  }
  return {...portable,data};
}
