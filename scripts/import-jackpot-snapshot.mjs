// Operator-only manual command. No dotenv loading, scheduling or HTTP entrypoint.
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {captureJackpotsOnce,createJackpotStore} from './lib/jackpot-import.mjs';
export async function run(env=process.env,args=process.argv.slice(2)){
 // Explicit manual invocation is enabled; request/storage review and DB arm remain mandatory.
 env={...env,JACKPOT_IMPORT_ENABLED:env.JACKPOT_IMPORT_ENABLED??'true'};
 if(env.JACKPOT_IMPORT_ENABLED!=='true'||env.JACKPOT_LISTING_CONFIRMED!=='true'||env.JACKPOT_STORAGE_APPROVED!=='true'){console.log('Jackpot importer disabled; no request made.');return;}
 const [endpoint='jackpots',value,...extra]=args;
 if(extra.length||((endpoint==='categories'||endpoint==='jackpots')&&value!==undefined))throw Error('Invalid manual endpoint arguments');
 const request=endpoint==='bets'||endpoint==='odds-feeds'?{endpoint,fixtureId:value}:endpoint==='fixtures'?{endpoint,team:value}:{endpoint};
 const result=await captureJackpotsOnce({env,store:createJackpotStore(env),request});
 console.log(`Jackpot import outcome: ${result.status}. Raw captures require reviewed mapping before publication.`);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))run().catch(()=>{console.error('Jackpot import did not complete. Do not retry: inspect the private attempt ledger first.');process.exitCode=1;});
