// Shared public catalogue only. Never cache personal account details here.
let cached:{rows:unknown[];at:number}|null=null;
let inFlight:Promise<unknown[]>|null=null;
const TTL=15000;
export function loadPublicActivityCatalog(force=false):Promise<unknown[]>{
 if(inFlight)return inFlight;
 if(!force&&cached&&Date.now()-cached.at<TTL)return Promise.resolve(cached.rows);
 inFlight=fetch("/api/job-listings",{cache:"default",signal:AbortSignal.timeout(15000)}).then(async response=>{
  if(!response.ok)throw Error("Listings could not be loaded.");
  const payload=await response.json();const rows=Array.isArray(payload.rows)?payload.rows:[];
  cached={rows,at:Date.now()};return rows;
 }).finally(()=>{inFlight=null;});
 return inFlight;
}
