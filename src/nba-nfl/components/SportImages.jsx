import React, {useState} from 'react';

/** ESPN crest fallbacks only for leagues with a known CDN league key. */
export const leagueCrest = (id) => ({
 nba:'https://a.espncdn.com/i/teamlogos/leagues/500/nba.png',
 wnba:'https://a.espncdn.com/i/teamlogos/leagues/500/wnba.png',
 nfl:'https://a.espncdn.com/i/teamlogos/leagues/500/nfl.png',
 ncaam:'https://a.espncdn.com/i/teamlogos/leagues/500/ncaa.png',
 ncaaw:'https://a.espncdn.com/i/teamlogos/leagues/500/ncaa.png',
}[id]);
export const CONTINENT_BADGES = {Africa:'🌍',Asia:'🌏',Europe:'🌍','North America':'🌎','South America':'🌎',Oceania:'🌏',International:'🌐'};

export function SportImage({src,fallback,className='',label=''}) {
 const [failed,setFailed]=useState(null);
 return <span className={`sh-sport-image ${className}`}>
  {src && failed!==src ? <img src={src} alt={label} loading="lazy" decoding="async" onError={()=>setFailed(src)}/> : <span aria-hidden="true">{fallback}</span>}
 </span>;
}
