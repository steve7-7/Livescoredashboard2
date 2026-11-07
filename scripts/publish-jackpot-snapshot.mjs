// Publishes a manually reviewed NORMALIZED file; never contacts RapidAPI.
import {readFile,stat} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateJackpotSnapshot} from '../shared/jackpotSnapshot.mjs';
import {createJackpotStore} from './lib/jackpot-import.mjs';
export async function run(env=process.env,args=process.argv.slice(2)){
 if(env.JACKPOT_PUBLICATION_REVIEWED!=='true')throw Error('Publication review required');
 const [attemptId,path]=args;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(attemptId??'')||!path)throw Error('Attempt ID and reviewed JSON file required');
 const metadata=await stat(path);if(!metadata.isFile()||metadata.size>262144)throw Error('Publication exceeds bound');
 const bytes=await readFile(path);if(bytes.length>262144)throw Error('Publication exceeds bound');
 const snapshot=validateJackpotSnapshot(JSON.parse(bytes.toString('utf8')));
 // DB enforces captured source, reviewed category mapping and matching timestamp.
 await createJackpotStore(env).publish(attemptId,snapshot);
 console.log('Reviewed jackpot snapshot published. No provider request was made.');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))run().catch(()=>{console.error('Jackpot publication rejected or unavailable. No provider request was made.');process.exitCode=1;});
