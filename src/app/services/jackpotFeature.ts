// Public saved-data tabs are enabled by default. Explicit false is a kill switch.
// This switch never authorizes or triggers a provider import.
export function jackpotSnapshotsEnabled():boolean {
 return (import.meta.env.VITE_ENABLE_JACKPOT_SNAPSHOTS??'true')==='true';
}
