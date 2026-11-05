// Compatibility helper for the unchanged uploaded ESPN client.
export function slugify(value) {
  return String(value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const remembered = { basketball: new Map(), football: new Map() };
export function rememberPlayers(sport, players = []) {
 for(const player of players) remembered[sport === 'football' ? 'football' : 'basketball'].set(slugify(player.name), {...player, key: slugify(player.name)});
 try { sessionStorage.setItem(`sh-players-${sport === 'football' ? 'football' : 'basketball'}`, JSON.stringify([...remembered[sport === 'football' ? 'football' : 'basketball'].values()])); } catch { /* storage can be disabled */ }
}
export function knownPlayers(sport) {
 const key=sport==='football'?'football':'basketball';
 try { for(const player of JSON.parse(sessionStorage.getItem(`sh-players-${key}`)??'[]')) remembered[key].set(slugify(player.name),player); } catch { /* storage can be disabled */ }
 return [...remembered[key].values()];
}
export const teamKeyFor = slugify;
export function buildPlayerIndex(players = []) { return new Map(players.map(p => [p.key ?? slugify(p.name), {...p, key:p.key ?? slugify(p.name)}])); }
export const findPlayer = (index, key) => index.get(key);
export function buildTeamIndex(config) {
 const teams = new Map();
 for(const group of config.standings ?? []) for(const row of group.rows) teams.set(slugify(row.team), {...row, key:slugify(row.team), name:row.team, record:row, group:group.group, competitionId:config.competitionId, league:config.leagueKey});
 for(const game of config.games ?? []) for(const side of ['home','away']) { const name=game[side]; teams.set(slugify(name), {...teams.get(slugify(name)),key:slugify(name),name,code:game[`${side}Code`],espnId:game[`${side}Id`] ?? teams.get(slugify(name))?.espnId,competitionId:game.competitionId,league:game.league,logo:game[`${side}Logo`] ?? teams.get(slugify(name))?.logo}); }
 if(config.sport) for(const [key,team] of knownTeams(config.sport)) teams.set(key,team);
 return teams;
}
export const findTeam = (index,key) => index.get(key);
export const teamMates = (index,player) => [...index.values()].filter(p => p.key !== player.key && p.team === player.team);

export function rememberTeams(sport,games,standings) {
 try{sessionStorage.setItem(`sh-games-${sport}`,JSON.stringify(games));}catch{}
 try { sessionStorage.setItem(`sh-teams-${sport}`,JSON.stringify([...buildTeamIndex({games,standings}).values()])); } catch { /* optional session cache */ }
}
export function knownTeams(sport) {
 try { return new Map(JSON.parse(sessionStorage.getItem(`sh-teams-${sport}`)??'[]').map(t=>[t.key,t])); } catch { return new Map(); }
}

export function teamSide(game,team) {
 const name=typeof team==='string'?team:team?.name;
 return name===game?.home?'home':name===game?.away?'away':null;
}
export const gamesForTeam = (games=[],team) => team?games.filter(game=>teamSide(game,team)):[];
export function gameOpponent(game,team) {
 const side=teamSide(game,team)==='home'?'away':'home';
 return {name:game[side],code:game[`${side}Code`],espnId:game[`${side}Id`],competitionId:game.competitionId,league:game.league,logo:game[`${side}Logo`],score:game[`${side}Score`]};
}
export const gameScoreFor = (game,team) => {const side=teamSide(game,team);return side?game[`${side}Score`]??null:null;};
export function knownGames(sport) {
 try{return JSON.parse(sessionStorage.getItem(`sh-games-${sport}`)??'[]');}catch{return [];}
}
