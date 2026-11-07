// Example-based adapters for private review, not proof of the live provider schema.
// Pure functions: no network, database writes, guessed IDs or automatic publication.
import {providerId} from './jackpot-endpoints.mjs';
import {validateJackpotSnapshot} from '../../shared/jackpotSnapshot.mjs';
const fail=()=>{throw Error('Unsupported provider response');};
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const text=(v,max=160)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
const iso=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,19)===v.slice(0,19);
const list=v=>{if(!Array.isArray(v)||v.length>10000)fail();return v;};
const operatorFor=provider=>{const name=provider.trim().toLowerCase();return name==='sportpesa'||name==='betika'?name:null;};
export function parseJackpotCategories(raw){
 const seen=new Set();
 return list(raw).map(row=>{
  if(!object(row)||!text(row.name)||!text(row.provider)||!text(row.country)||!text(row.slug)||!Number.isSafeInteger(row.games_count)||row.games_count<1||row.games_count>100)fail();
  const id=providerId(row.id);if(seen.has(id))fail();seen.add(id);
  // Candidate operator only: never inserts/approves a production mapping.
  return {id,name:row.name,provider:row.provider,country:row.country,slug:row.slug,gamesCount:row.games_count,candidateOperator:operatorFor(row.provider)};
 });
}
export function parseJackpotListing(raw){
 const editions=Array.isArray(raw)?raw:[raw];const seen=new Set();
 return list(editions).map(row=>{
  if(!object(row)||!text(row.name)||!text(row.provider)||!text(row.status)||!Number.isSafeInteger(row.fixtures_count)||row.fixtures_count<1||row.fixtures_count>100||!Array.isArray(row.fixtures)||row.fixtures_count!==row.fixtures.length)fail();
  const id=providerId(row.jackpot_id);if(seen.has(id))fail();seen.add(id);
  let previous=0;const fixtureIds=new Set();
  const fixtures=row.fixtures.map(f=>{
   if(!object(f)||!Number.isSafeInteger(f.order)||f.order<=previous||f.order>1000000||!text(f.home_team)||!text(f.away_team)||f.home_team.trim().toLowerCase()===f.away_team.trim().toLowerCase()||!iso(f.match_date))fail();
   previous=f.order;const fixtureId=f.fixture_id==null?null:providerId(f.fixture_id);
   if(fixtureId!==null){if(fixtureIds.has(fixtureId))fail();fixtureIds.add(fixtureId);}
   if(f.odds!==undefined&&(!object(f.odds)||Object.keys(f.odds).some(k=>!['1','X','2'].includes(k))))fail();
   const options=['1','X','2'].map(label=>{const price=f.odds?.[label]??null;if(price!==null&&!(typeof price==='number'&&Number.isFinite(price)&&price>1))fail();return {label,price};});
   return {number:f.order,fixtureId,homeTeam:f.home_team,awayTeam:f.away_team,kickoffAt:f.match_date,options};
  });
  return {id,title:row.name,provider:row.provider,sourceStatus:row.status,fixtures};
 });
}
const percent=v=>{if(typeof v!=='string'||! /^(?:\d{1,2}(?:\.\d{1,2})?|100(?:\.0{1,2})?)%$/.test(v))fail();return Number(v.slice(0,-1));};
export function parseFixturePredictions(raw,expectedFixtureId){
 const fixtureId=providerId(expectedFixtureId);
 return list(raw).map(row=>{
  if(!object(row)||providerId(row.bet_id)!==fixtureId||!text(row.fixture_name)||!['1','X','2'].includes(row.prediction)||!text(row.analysis,3000)||!text(row.recommended_bet,300)||!iso(row.created_at))fail();
  const probabilities={home:percent(row.home_win_chance),draw:percent(row.draw_chance),away:percent(row.away_win_chance)};
  const probability=percent(row.probability),chosen={1:probabilities.home,X:probabilities.draw,2:probabilities.away}[row.prediction];
  if(Math.abs(probabilities.home+probabilities.draw+probabilities.away-100)>0.5||Math.abs(probability-chosen)>0.01)fail();
  return {fixtureId,fixtureName:row.fixture_name,prediction:row.prediction,probability,probabilities,analysis:row.analysis,recommendedBet:row.recommended_bet,createdAt:row.created_at};
 });
}
export function prepareReviewedJackpot(edition,review,now=Date.now()){
 // The examples lack category links, closing times and explicit opening-market metadata.
 // Require these from a human review; never derive closing time from first kickoff.
 if(!object(review)||review.reviewed!==true||review.openingOddsConfirmed!==true||review.market!=='1X2'||!object(review.category))fail();
 const [category]=parseJackpotCategories([review.category]);
 if(!category.candidateOperator||category.provider.trim().toLowerCase()!==edition.provider.trim().toLowerCase())fail();
 return validateJackpotSnapshot({version:1,source:'soccer-jackpots-api1',operator:category.candidateOperator,providerCategoryId:category.id,providerJackpotId:edition.id,title:edition.title,capturedAt:review.capturedAt,closesAt:review.closesAt,
  legs:edition.fixtures.map(f=>({number:f.number,fixtureId:f.fixtureId,homeTeam:f.homeTeam,awayTeam:f.awayTeam,kickoffAt:f.kickoffAt,market:review.market,options:f.options.map(o=>({label:o.label,openingOdds:o.price}))}))},now);
}
