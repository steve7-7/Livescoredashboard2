import React, {useRef,useState,useEffect} from 'react';

const teamKey = (name='') => name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
/** No fuzzy guesses or ESPN/SportSRC ID substitution. Require one timed fixture. */
export function findFeaturedBroadcast(game, matches, sport) {
 const kickoff=Date.parse(game.startTime??game.kickoffAt??'');
 if(!Number.isFinite(kickoff)||!game.home||!game.away)return null;
 const home=teamKey(game.home),away=teamKey(game.away);
 const candidates=matches.filter(match=>match.kind==='fixture' && match.sport===sport && Number.isFinite(match.startsAt) && Math.abs(match.startsAt-kickoff)<=4*60*60*1000 && ((teamKey(match.homeTeam)===home && teamKey(match.awayTeam)===away)||(teamKey(match.homeTeam)===away && teamKey(match.awayTeam)===home)));
 return candidates.length===1?candidates[0]:null;
}

/** Absolutely positioned inside the existing card: no new border or layout box. */
export function FeaturedVideo({game,sport='basketball'}) {
 const [state,setState]=useState({kind:'idle'});
 const [selected,setSelected]=useState(0);
 const request=useRef(0);
 useEffect(()=>()=>{request.current+=1;},[]);
 const close=()=>{request.current+=1;setState({kind:'idle'});setSelected(0);};
 const load=async()=>{
  const token=++request.current;
  setState({kind:'loading'});
  try {
   if(!Number.isFinite(Date.parse(game.startTime??game.kickoffAt??'')))throw Error('No verified broadcast is linked to this fixture.');
   const api=await import('../../app/services/sportSrcStreams');
   if(token!==request.current)return;
   const listing=await api.loadBroadcastListing(sport,'inprogress');
   if(token!==request.current)return;
   const match=findFeaturedBroadcast(game,listing.matches,sport);
   if(!match)throw Error('No matching live broadcast is available for this fixture.');
   const detail=await api.loadBroadcastDetail(match);
   const feeds=detail.feeds.filter(feed=>{try{return new URL(feed.embedUrl).protocol==='https:';}catch{return false;}});
   if(!feeds.length)throw Error('This fixture has no playable broadcast feeds yet.');
   if(token===request.current){setSelected(0);setState({kind:'ready',feeds});}
  }catch(error){if(token===request.current)setState({kind:'error',message:error.message??'Broadcast unavailable. Please try again.'});}
 };
 if(state.kind==='idle')return <button type="button" className="sh-feature-video-trigger" onClick={load}>▶ Watch video</button>;
 if(state.kind==='ready')return <div className="sh-feature-video-layer">
  <div className="sh-feature-video-toolbar"><label>Feed <select aria-label="Video feed" value={selected} onChange={event=>setSelected(Number(event.target.value))}>{state.feeds.map((feed,index)=><option key={feed.id??index} value={index}>{feed.language}{feed.hd?' · HD':''}</option>)}</select></label><button type="button" onClick={close}>Back to scores</button></div>
  <iframe key={state.feeds[selected].embedUrl} src={state.feeds[selected].embedUrl} title={`${game.home} v ${game.away} — ${state.feeds[selected].language}`} allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowFullScreen onError={()=>setState({kind:'error',message:'The provider player could not load. Try another feed on the Broadcasts page.'})}/>
  <span className="sh-feature-video-disclosure">Third-party player · may contain ads</span>
 </div>;
 return <div className="sh-feature-video-message"><p role="status">{state.kind==='loading'?'Finding live broadcast…':state.message}</p>{state.kind==='error'&&<button type="button" onClick={load}>Try again</button>}<button type="button" onClick={close}>{state.kind==='loading'?'Cancel':'Close'}</button></div>;
}
