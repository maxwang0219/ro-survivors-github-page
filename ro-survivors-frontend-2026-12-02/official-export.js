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
  return {...save, data:{...save.data, [key]:heroes}};
}
