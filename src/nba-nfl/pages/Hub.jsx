import {SportCenterNews} from '../../app/components/sports/SportCenterNews';
import React,{useEffect,useState} from 'react';
import {Link,useLocation,useParams} from 'react-router';
import BasketballPage from './BasketballPage';
import NFLPage from './NFLPage';
import PlayerPage from './PlayerPage';
import TeamPage from './TeamPage';
import MatchPage from './MatchPage';
import TopScorersPage from './TopScorersPage';
import {SubNav} from '../components/SubNav';
import {EmptyState,Panel,PanelHead} from '../components/ui';
import {PlayerDetails} from '../components/PlayerDetails';
import {StandingsPanel} from '../components/Standings';
import {loadLeaderboard,loadNews,loadMatchSummary,loadTeamDetail} from '../services/espn';
import {detailSport} from '../data/detailConfig';
import {buildTeamIndex,findTeam,rememberPlayers,knownTeams} from '../utils/entities';
import '../styles.css';
import '../hub.css';

function Resource({load,children}) {
 const [state,setState]=useState({loading:true});
 const [attempt,retry]=useState(0);
 useEffect(()=>{let active=true;setState({loading:true});load(attempt>0).then(data=>{if(active)setState({data});}).catch(()=>{if(active)setState({error:true});});return()=>{active=false;};},[load,attempt]);
 if(state.loading)return <p role="status">Loading ESPN data…</p>;
 if(state.error)return <Panel><EmptyState title="ESPN data is unavailable" hint="No demonstration values are presented as live."/><button className="sh-tab" onClick={()=>retry(n=>n+1)}>Try again</button></Panel>;
 return children(state.data);
}
function FeedScreen({sport,screen}) {
 const league=sport==='football'?'nfl':'nba';
 const load=React.useCallback(force=>screen==='news'?loadNews(league,{force}):loadLeaderboard(league,{force}),[league,screen]);
 const base=sport==='football'?'/nfl':'/basketball';
 return <Resource load={load}>{data=>screen==='news'?<Panel><PanelHead title="League news" note="ESPN"/>{data.length?data.map((story,i)=><article key={story.id??i}><h2>{story.title??story.headline}</h2><p>{story.description}</p></article>):<EmptyState title="No news available"/>}</Panel>:<><h1>Top scorers · {league.toUpperCase()}</h1>{data.length?data.map(board=>{const players=board.entries.map(p=>({...p,metric:board.metric,league,valueLabel:sport==='football'?'Total':'Avg'}));rememberPlayers(sport,players);return <PlayerDetails key={board.key??board.metric} leaders={players} title={board.metric} linkBase={base}/>;}):<EmptyState title="No leaders available"/>}</>}</Resource>;
}
export default function Hub({sport='basketball',screen='live'}) {
 const location=useLocation();
 useEffect(()=>{if(screen==='match')return;document.title=`${sport==='football'?'NFL':'Basketball'} · ${screen} | ScoreHub`;let tag=document.querySelector('meta[name="robots"]');const created=!tag;const before=tag?.getAttribute('content');if(!tag){tag=document.createElement('meta');tag.name='robots';document.head.appendChild(tag);}tag.content='noindex, follow';return()=>{if(created)tag.remove();else tag.setAttribute('content',before??'');};},[location.pathname,sport,screen]);
 return <div className="sh-root sh-hub"><SubNav/>{screen==='player'?<PlayerPage key={location.pathname} sport={sport}/>:screen==='team'?<TeamPage key={location.pathname} sport={sport}/>:screen==='match'?<MatchPage key={location.pathname+location.search} sport={sport}/>:screen==='top-scorers'?<TopScorersPage key={sport} sport={sport}/>:screen==='news'?<FeedScreen sport={sport} screen={screen}/>:sport==='football'?<NFLPage key={screen} initialStatus={screen==='upcoming'?'UPCOMING':'ALL'}/>:<BasketballPage key={screen} initialStatus={screen==='upcoming'?'UPCOMING':'ALL'}/>}{screen==='live'&&<div className="sh-page"><SportCenterNews key={sport} sport={sport==='football'?'nfl':'basketball'}/></div>}</div>;
}
