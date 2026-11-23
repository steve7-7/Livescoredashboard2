import {BROADCAST_META} from './broadcastMeta';
// Shared, truthful copy for prerendered HTML, runtime metadata and the listing.
export const BROADCAST_SEO = {
 ...BROADCAST_META,
 heading:'Live sports broadcasts',
 eyebrow:'Live and upcoming match broadcasts',
 intro:'Browse listed live sports broadcasts and upcoming matches across football, basketball, American football, tennis and more. Choose a sport, switch between live and upcoming listings, and open a match for the feeds and languages the provider makes available.',
};
export const BROADCAST_GUIDE_SECTIONS = [
 {id:'broadcasts-today',title:'Find live sports broadcasts today',paragraphs:[
  'Choose a sport and the Live filter to browse broadcasts listed as in progress. For a later game, use Upcoming and the available matchday filters. Listings depend on the provider; an empty category does not mean no games are being played.',
  'Open a football, basketball, American football or tennis listing to check its available player feeds. Some sports include named events or channels rather than two-team fixtures. Some live labels are inferred from kickoff times rather than verified player activity. Feed availability can change, and a listing is not a guarantee that video will play.',
 ]},
 {id:'broadcast-feeds',title:'Match feeds, languages and playback',paragraphs:[
  'A match page shows the language and quality options supplied for that broadcast. A play-card click can select the first available feed automatically; you can choose another feed manually. Your browser or the provider player may still require a tap to start video or sound.',
  'ScoreHub is not an official broadcaster or a country-specific TV-rights guide. External players may carry advertising, and availability, subscriptions and regional restrictions depend on the provider. Use an authorized service available in your region; no free access, HD quality or complete competition coverage is promised.',
 ]},
];
export const BROADCAST_SCORE_LINKS = [
 {href:'/football-live-scores',label:'Football live scores',description:'Follow football scores when no broadcast is listed.'},
 {href:'/nba-scores',label:'NBA scores and fixtures',description:'Check basketball scores independently of player availability.'},
 {href:'/nfl-scores',label:'NFL scores and fixtures',description:'Follow American football games and match details.'},
 {href:'/tennis-scores',label:'Tennis scores',description:'Check tennis coverage separately from broadcast listings.'},
];
