import {createClient} from "@supabase/supabase-js";
import {createHash} from "node:crypto";
import {bearer,publicSupabase} from "@/lib/phase2/supabase";
import {normaliseVerificationPhone} from "@/lib/contactVerification";
export const runtime="nodejs";
export const dynamic="force-dynamic";
function response(body:object,status=200){return Response.json(body,{status,headers:{"Cache-Control":"private, no-store",Vary:"Authorization"}})}
function configured(){return Boolean(/^VA[0-9a-fA-F]{32}$/.test(process.env.TWILIO_VERIFY_SERVICE_SID||"")&&process.env.TWILIO_ACCOUNT_SID&&process.env.TWILIO_AUTH_TOKEN&&(process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY))}
function adminClient(){const url=process.env.NEXT_PUBLIC_SUPABASE_URL||process.env.SUPABASE_URL||"";const key=process.env.SUPABASE_SECRET_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY||"";if(!url||!key)throw Error("SMS_UNAVAILABLE");return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})}
async function verifyProvider(path:string,params:Record<string,string>){
 const sid=process.env.TWILIO_VERIFY_SERVICE_SID||"";
 if(!/^VA[0-9a-fA-F]{32}$/.test(sid)||!configured())throw Error("SMS_UNAVAILABLE");
 const token=Buffer.from(process.env.TWILIO_ACCOUNT_SID+":"+process.env.TWILIO_AUTH_TOKEN).toString("base64");
 const result=await fetch("https://verify.twilio.com/v2/Services/"+sid+"/"+path,{method:"POST",headers:{Authorization:"Basic "+token,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(params),signal:AbortSignal.timeout(12000)});
 const data=await result.json();return {ok:result.ok,data,status:result.status};
}
export async function GET(request:Request){
 const token=bearer(request);if(!token)return response({error:"Sign in required."},401);
 try{const c=publicSupabase(token);const {data,error}=await c.auth.getUser(token);if(error||!data.user||data.user.is_anonymous)return response({error:"Sign in required."},401);
 const raw=new URL(request.url).searchParams.get("phone")||"";const phone=normaliseVerificationPhone(raw);
 const s=await c.rpc("loadlink_my_contact_status",{p_phone:phone||null});if(s.error)return response({error:"Contact status is temporarily unavailable."},503);let challengeExpiresAt:null|string=null;
 if(phone&&configured()&&s.data?.requestedVerified!==true){const pending=await adminClient().from("account_phone_challenges").select("expires_at").eq("user_id",data.user.id).eq("phone",phone).not("provider_sid","is",null).gt("expires_at",new Date().toISOString()).maybeSingle();if(pending.error)return response({error:"Contact status is temporarily unavailable."},503);challengeExpiresAt=pending.data?.expires_at||null;}
 return response({...s.data,smsAvailable:configured(),challengeExpiresAt});}
 catch{return response({error:"Contact status is temporarily unavailable."},503)}
}
export async function POST(request:Request){
 const token=bearer(request);if(!token)return response({error:"Sign in required."},401);
 if(!configured())return response({error:"SMS verification is not available yet. No number has been verified."},503);
 try{
 const client=publicSupabase(token);const {data,error}=await client.auth.getUser(token);const u=data.user;
 if(error||!u||u.is_anonymous)return response({error:"Sign in required."},401);
 if(!u.email_confirmed_at)return response({error:"Verify your email first."},403);
 if(Number(request.headers.get("content-length")||0)>4096)return response({error:"Invalid request."},413);
 const raw=await request.text();if(raw.length>4096)return response({error:"Invalid request."},413);
 const body=JSON.parse(raw);const phone=normaliseVerificationPhone(String(body.phone||""));if(!phone)return response({error:"Enter a valid South African cellphone number."},400);
 const action=body.action;if(action!=="send"&&action!=="check")return response({error:"Invalid request."},400);
 const admin=adminClient();
 const status=await client.rpc("loadlink_my_contact_status",{p_phone:phone});if(status.error)return response({error:"Verification unavailable."},503);
 if(status.data?.requestedVerified===true)return response({verified:true});
 const bucket=createHash("sha256").update(phone).digest("hex");
 for(const [actor,scope,limit,seconds] of [[u.id,"contact:"+action,action==="send"?5:10,900],[bucket,"contact-phone:"+action,action==="send"?3:8,900],["global","contact:"+action,action==="send"?100:300,3600]] as const){
  const r=await admin.rpc("consume_admin_rate_limit",{p_actor_key:actor,p_action_key:scope,p_limit:limit,p_window_seconds:seconds});
  if(r.error)return response({error:"Verification unavailable."},503);if(r.data!==true)return response({error:"Too many attempts. Try again later."},429);
 }
 if(action==="send"){
  const reserve=await admin.rpc("loadlink_reserve_phone_challenge",{p_user:u.id,p_phone:phone});
  if(reserve.error)return response({error:"Verification unavailable."},503);
  if(!reserve.data){const existing=await admin.from("account_phone_challenges").select("expires_at").eq("phone",phone).eq("user_id",u.id).not("provider_sid","is",null).gt("expires_at",new Date().toISOString()).maybeSingle();if(existing.error)return response({error:"Verification unavailable."},503);if(existing.data)return response({sent:true,resumed:true,expiresAt:existing.data.expires_at});return response({error:"Another verification is in progress. Try again later."},409);}
  const id=reserve.data;let p;
  try{p=await verifyProvider("Verifications",{To:phone,Channel:"sms"})}catch{await admin.from("account_phone_challenges").delete().eq("phone",phone).eq("user_id",u.id).eq("challenge_id",id);return response({error:"SMS could not be sent. Try again later."},503)}
  if(!p.ok||p.data.to!==phone||p.data.status!=="pending"||!/^VE[0-9a-fA-F]{32}$/.test(p.data.sid||"")){await admin.from("account_phone_challenges").delete().eq("phone",phone).eq("user_id",u.id).eq("challenge_id",id);return response({error:"SMS could not be sent. Try again later."},503)}
  const stored=await admin.from("account_phone_challenges").update({provider_sid:p.data.sid}).eq("phone",phone).eq("user_id",u.id).eq("challenge_id",id).select("challenge_id").maybeSingle();
  if(stored.error||!stored.data)return response({error:"Code could not be registered. Try again later."},503);
  return response({sent:true,expiresAt:new Date(Date.now()+10*60*1000).toISOString()});
 }
 const code=String(body.code||"");if(!/^\d{6}$/.test(code))return response({error:"Enter the six-digit code."},400);
 const pending=await admin.from("account_phone_challenges").select("challenge_id,provider_sid").eq("user_id",u.id).eq("phone",phone).gt("expires_at",new Date().toISOString()).maybeSingle();
 if(pending.error)return response({error:"Verification unavailable."},503);
 if(!pending.data?.provider_sid)return response({error:"Request a new code first."},409);
 const checked=await verifyProvider("VerificationCheck",{VerificationSid:pending.data.provider_sid,Code:code});
 if(!checked.ok||checked.data.status!=="approved"||checked.data.to!==phone||checked.data.sid!==pending.data.provider_sid)return response({error:"Code incorrect or expired."},400);
 const done=await admin.rpc("loadlink_complete_phone_challenge",{p_user:u.id,p_phone:phone,p_challenge:pending.data.challenge_id,p_sid:pending.data.provider_sid});
 if(done.error||done.data!==true)return response({error:"Verification could not be saved. Request another code."},503);
 return response({verified:true});
 }catch{return response({error:"Contact verification is temporarily unavailable."},503)}
}
