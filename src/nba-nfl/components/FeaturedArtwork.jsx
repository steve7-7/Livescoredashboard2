import React,{useEffect,useState} from 'react';
import {findFeaturedBroadcast} from './FeaturedVideo';

/** Fixture poster, not a video screenshot. Never blocks the score or playback. */
export function FeaturedArtwork({game,sport='basketball'}) {
 const {id,home,away,status,startTime,kickoffAt}=game;
 const identity=JSON.stringify([sport,id,home,away,status,startTime,kickoffAt]);
 const [art,setArt]=useState(null);
 const [failed,setFailed]=useState(null);
 useEffect(()=>{
  if(status!=='LIVE'||!Number.isFinite(Date.parse(startTime??kickoffAt??'')))return;
  let active=true;
  async function update(){
   try{
    const api=await import('../../app/services/sportSrcStreams');
    if(!active)return;
    const listing=await api.loadBroadcastListing(sport,'inprogress');
    const match=findFeaturedBroadcast({home,away,startTime,kickoffAt},listing.matches,sport);
    let poster=null;
    if(match?.poster){try{if(new URL(match.poster).protocol==='https:')poster=match.poster;}catch{/* Keep team artwork. */}}
    if(active)setArt({identity,poster});
   }catch{/* Provider unavailable: leave the team's crests visible. */}
  }
  update();
  const timer=setInterval(update,60_000);
  return ()=>{active=false;clearInterval(timer);};
 },[identity,sport,id,home,away,status,startTime,kickoffAt]);
 const poster=art?.identity===identity?art.poster:null;
 return status==='LIVE'&&poster&&failed!==poster ? <img className="sh-featured-poster" src={poster} alt="" aria-hidden="true" decoding="async" onError={()=>setFailed(poster)}/> : null;
}
