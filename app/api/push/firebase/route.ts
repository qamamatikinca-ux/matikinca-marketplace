import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {isAuthenticatedUser} from "@/lib/auth";
import {serverRateLimit} from "@/lib/serverRateLimit";
import {sendFirebaseNotification} from "@/lib/firebase/server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store"};
const err=(error:string,status:number)=>NextResponse.json({error},{status,headers});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
// Public capability flag only; no credentials, device tokens or account data are returned.
export async function GET(){return NextResponse.json({available:process.env.FIREBASE_PUSH_ENABLED==="true"&&!!process.env.FIREBASE_SERVICE_ACCOUNT_JSON&&!!process.env.NEXT_PUBLIC_FIREBASE_CONFIG&&!!process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY},{headers})}
export async function POST(request:Request){
 const limited=serverRateLimit(request,"firebase-device",12,60000);if(limited)return limited;
 try{
 const bearer=request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];if(!bearer)return err("Sign in required.",401);
 const url=process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL||"",anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"",key=process.env.SUPABASE_SERVICE_ROLE_KEY||"";
 if(!url||!anon||!key)return err("Push registration is unavailable.",503);
 const options={auth:{persistSession:false,autoRefreshToken:false}};
 const auth=createClient(url,anon,options);const {data:{user},error}=await auth.auth.getUser(bearer);
 if(error||!isAuthenticatedUser(user))return err("Sign in again.",401);
 const sessionId=JSON.parse(Buffer.from(bearer.split(".")[1],"base64url").toString("utf8")).session_id;
 if(typeof sessionId!=="string"||!uuid.test(sessionId))return err("Sign in again.",401);
 const text=await request.text();if(text.length>6000)return err("Invalid device registration.",400);const {action,token}=JSON.parse(text);
 if(typeof token!=="string"||! /^[A-Za-z0-9_:.\-]{20,4096}$/.test(token)||!["status","enable","disable","test"].includes(action))return err("Invalid device registration.",400);
 const admin=createClient(url,key,options),table="loadlink_firebase_devices";
 const own=()=>admin.from(table).select("token,session_id,last_test_at").eq("token",token).eq("user_id",user.id).eq("session_id",sessionId);
 if(action==="enable"){
  if(process.env.FIREBASE_PUSH_ENABLED!=="true")return err("Phone alerts are not enabled yet.",503);
  const {error:e}=await admin.from(table).upsert({token,user_id:user.id,session_id:sessionId,enabled_at:new Date().toISOString(),last_seen_at:new Date().toISOString()},{onConflict:"token"});
  if(e)return err("Device registration failed.",503);
  return NextResponse.json({enabled:true},{headers});
 }
 if(action==="disable"){const {error:e}=await admin.from(table).delete().eq("user_id",user.id).eq("token",token);if(e)return err("Could not disable device.",503);return NextResponse.json({enabled:false},{headers})}
 const {data:device,error:e}=await own().maybeSingle();if(e)return err("Device status unavailable.",503);
 if(action==="status")return NextResponse.json({enabled:!!device&&process.env.FIREBASE_PUSH_ENABLED==="true"},{headers});
 if(!device)return err("Enable alerts on this device first.",403);
 if(process.env.FIREBASE_PUSH_ENABLED!=="true")return err("Push delivery is not configured.",503);
 const now=new Date(),cutoff=new Date(now.getTime()-60000).toISOString();
 const {data:claimed,error:claimError}=await admin.from(table).update({last_test_at:now.toISOString()}).eq("token",token).eq("user_id",user.id).eq("session_id",sessionId).or("last_test_at.is.null,last_test_at.lt."+cutoff).select("token").maybeSingle();
 if(claimError||!claimed)return err("A test was already requested. Try again later.",429);
 const result=await sendFirebaseNotification(token,false,crypto.randomUUID(),"test");
 if(!result.ok)return err("Firebase did not accept the test notification.",503);
 return NextResponse.json({accepted:true},{headers});
 }catch{return err("Push registration unavailable.",503)}
}
