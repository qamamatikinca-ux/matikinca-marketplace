import "server-only";
import {createSign} from "node:crypto";
const PROJECT="loadlinkza";
const ACCOUNT="loadlink-notifications@loadlinkza.iam.gserviceaccount.com";
const TOKEN_URL="https://oauth2.googleapis.com/token";
const SCOPE="https://www.googleapis.com/auth/firebase.messaging";
type Credential={type:string;project_id:string;client_email:string;private_key:string};
let cached:{token:string;expiresAt:number}|undefined;
let pending:Promise<string>|undefined;
function credentials():Credential{
 const value=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON||"null") as Credential|null;
 if(!value||value.type!=="service_account"||value.project_id!==PROJECT||value.client_email!==ACCOUNT||typeof value.private_key!=="string"||!value.private_key.startsWith("-----BEGIN PRIVATE KEY-----"))throw new Error("Firebase service account not configured");
 return value;
}
async function mint():Promise<string>{
 const value=credentials(),now=Math.floor(Date.now()/1000);
 const enc=(x:unknown)=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const unsigned=enc({alg:"RS256",typ:"JWT"})+"."+enc({iss:value.client_email,scope:SCOPE,aud:TOKEN_URL,iat:now,exp:now+300});
 const assertion=unsigned+"."+createSign("RSA-SHA256").update(unsigned).end().sign(value.private_key).toString("base64url");
 const response=await fetch(TOKEN_URL,{method:"POST",redirect:"error",cache:"no-store",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion}),signal:AbortSignal.timeout(5000)});
 if(!response.ok)throw new Error("Firebase authorization failed");
 const result=await response.json() as {access_token?:string;expires_in?:number;token_type?:string};
 if(typeof result.access_token!=="string"||result.token_type?.toLowerCase()!=="bearer"||!Number.isFinite(result.expires_in)||Number(result.expires_in)<=60)throw new Error("Firebase authorization response invalid");
 cached={token:result.access_token,expiresAt:Date.now()+Math.min(Number(result.expires_in)-60,3300)*1000};return cached.token;
}
export async function firebaseAccessToken():Promise<string>{
 if(cached&&cached.expiresAt>Date.now())return cached.token;
 if(!pending)pending=mint().finally(()=>{pending=undefined});
 return pending;
}
// Accept only server-selected device tokens. Do not expose a public send endpoint.
export async function sendFirebaseNotification(token:string,validateOnly=true,eventId="test",category="account"){
 if(!/^[A-Za-z0-9_:.\-]{20,4096}$/.test(token))return {ok:false,status:400};
 try{
 const authorization=await firebaseAccessToken();
 const response=await fetch("https://fcm.googleapis.com/v1/projects/"+PROJECT+"/messages:send",{method:"POST",redirect:"error",cache:"no-store",headers:{Authorization:"Bearer "+authorization,"Content-Type":"application/json"},body:JSON.stringify({validate_only:validateOnly,message:{token,data:{eventId:/^[a-zA-Z0-9-]{1,80}$/.test(eventId)?eventId:"test",category:["job","contract","account","message","test"].includes(category)?category:"account"},webpush:{headers:{TTL:"300",Urgency:"normal"}}}}),signal:AbortSignal.timeout(5000)});
 if(response.status===401)cached=undefined;
 return {ok:response.ok,status:response.status};
 }catch{return {ok:false,status:503}}
}

// Validates Google authorization and message format without sending to any device or topic.
export async function validateFirebaseConnection(){try{const authorization=await firebaseAccessToken();const response=await fetch("https://fcm.googleapis.com/v1/projects/"+PROJECT+"/messages:send",{method:"POST",redirect:"error",cache:"no-store",headers:{Authorization:"Bearer "+authorization,"Content-Type":"application/json"},body:JSON.stringify({validate_only:true,message:{topic:"loadlink-integration-dry-run",data:{category:"test",eventId:"validation"}}}),signal:AbortSignal.timeout(5000)});return {ok:response.ok,status:response.status}}catch{return {ok:false,status:503}}}
