export function buildKnockoutBracket(teamCount, teams = []) {
  const matches = [];
  let previous = [];
  for (let count = teamCount / 2, round = 0; count >= 1; count /= 2, round++) {
    const label = { 1: "Chung kết", 2: "Bán kết", 4: "Tứ kết" }[count] || `Vòng ${count * 2} đội`;
    const current = Array.from({ length: count }, (_, index) => {
      const home = index * 2;
      const away = home + 1;
      const sides = round > 0
        ? { homeFrom: previous[home].key, awayFrom: previous[away].key }
        : teams.length
          ? { homeTeam: teams[home], awayTeam: teams[away] }
          : { homeSeed: home + 1, awaySeed: away + 1 };
      return {
        key: `${round + 1}-${index + 1}`,
        round,
        label: count === 1 ? label : `${label} ${index + 1}`,
        ...sides,
      };
    });
    matches.push(...current);
    previous = current;
  }
  return matches;
}
