import {ESPN_LEAGUES,requestEspn} from './espn';
/** Resolve abbreviations via ESPN's own team directory, never loosen the proxy's ID allowlist. */
export async function resolveTeamId(league,team) {
 if(/^\d+$/.test(String(team.espnId??'')))return String(team.espnId);
 const path=ESPN_LEAGUES[league]?.path;
 if(!path)throw Error('Unsupported team league');
 const payload=await requestEspn([`/espn/apis/site/v2/sports/${path}/teams?limit=500`],{ttl:3600000});
 const teams=(payload?.sports??[]).flatMap(s=>(s.leagues??[]).flatMap(l=>(l.teams??[]).map(t=>t.team??t)));
 const match=teams.find(t=>t.abbreviation===team.code || t.displayName===team.name);
 if(!/^\d+$/.test(String(match?.id??'')))throw Error('Team identifier unavailable');
 return String(match.id);
}
