// Offline review only. Does not read secrets, call a provider or write the database.
import {readFile,stat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseJackpotCategories,parseJackpotListing,parseFixturePredictions} from './lib/jackpot-responses.mjs';
export async function reviewSavedResponse(args=process.argv.slice(2)){
 const [endpoint,path,fixtureId,...extra]=args;
 if(!['jackpots','categories','bets'].includes(endpoint)||!path||extra.length||(endpoint!=='bets'&&fixtureId!==undefined)||(endpoint==='bets'&&!fixtureId))throw Error('Invalid offline review arguments');
 const info=await stat(path);if(!info.isFile()||info.size>4*1024*1024)throw Error('Response exceeds review bound');
 const bytes=await readFile(path);if(bytes.length>4*1024*1024)throw Error('Response exceeds review bound');
 let data=JSON.parse(bytes.toString('utf8'));
 if(data?.captureContract==='soccer-jackpots-endpoint-v1'){
  if(data.endpoint!==endpoint)throw Error('Capture endpoint mismatch');
  if(endpoint==='bets'&&data.query?.bet_id!==fixtureId)throw Error('Capture fixture mismatch');
  data=data.data;
 }
 return endpoint==='categories'?parseJackpotCategories(data):endpoint==='jackpots'?parseJackpotListing(data):parseFixturePredictions(data,fixtureId);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))reviewSavedResponse().then(rows=>console.log(JSON.stringify({reviewOnly:true,endpoint:process.argv[2],records:rows},null,2))).catch(()=>{console.error('Saved response rejected. No provider request or database write was made.');process.exitCode=1;});
