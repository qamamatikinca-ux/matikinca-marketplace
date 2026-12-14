import {NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {isAuthenticatedUser} from "@/lib/auth";
import {serverRateLimit} from "@/lib/serverRateLimit";
import {sendFirebaseNotification} from "@/lib/firebase/server";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store"};
const err=(error:string,status:number)=>NextResponse.json({error},{status,headers});
function configured(){return process.env.VERCEL_ENV==="production"&&process.env.FIREBASE_PUSH_ENABLED==="true"&&!!process.env.FIREBASE_SERVICE_ACCOUNT_JSON&&!!process.env.FIREBASE_DISPATCH_SECRET&&!!process.env.NEXT_PUBLIC_FIREBASE_CONFIG&&!!process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY}
function client(bearer?:string){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL||"",key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"";
 if(!url||!key)throw Error("Missing Supabase configuration");
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},...(bearer?{global:{headers:{Authorization:"Bearer "+bearer}}}:{})});
}
export async function GET(){try{if(!configured())return NextResponse.json({available:false},{headers});const {data,error}=await client().rpc("loadlink_firebase_available");return NextResponse.json({available:!error&&data===true},{headers})}catch{return NextResponse.json({available:false},{headers})}}
export async function POST(request:Request){
 const limited=serverRateLimit(request,"firebase-device",12,60000);if(limited)return limited;
 try{
 const bearer=request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];if(!bearer)return err("Sign in required.",401);
 const auth=client(bearer);const {data:{user},error}=await auth.auth.getUser(bearer);if(error||!isAuthenticatedUser(user))return err("Sign in again.",401);
 const raw=await request.text();if(raw.length>6000)return err("Invalid device registration.",400);const {action,token}=JSON.parse(raw);
 if(typeof token!=="string"||! /^[A-Za-z0-9_:.\-]{20,4096}$/.test(token)||!["status","enable","disable","test"].includes(action))return err("Invalid device registration.",400);
 if(action!=="disable"&&!configured())return action==="status"?NextResponse.json({enabled:false},{headers}):err("Phone alerts are not enabled yet.",503);
 const result=await auth.rpc("loadlink_firebase_device_action",{p_action:action,p_token:token});
 if(result.error)return err("Device registration unavailable.",503);
 const state=result.data as {enabled?:boolean;accepted?:boolean;unavailable?:boolean;limit?:boolean}|null;
 if(action==="status"||action==="disable")return NextResponse.json({enabled:state?.enabled===true},{headers});
 if(state?.unavailable)return err("Phone alerts are not enabled yet.",503);
 if(action==="enable")return state?.enabled?NextResponse.json({enabled:true},{headers}):err(state?.limit?"Device limit reached. Disable an old device first.":"Device already belongs to an active session.",409);
 if(!state?.accepted)return err("Enable this device first, or wait one minute before another test.",429);
 const sent=await sendFirebaseNotification(token,false,crypto.randomUUID(),"test");if(!sent.ok)return err("Firebase did not accept the test notification.",503);
 return NextResponse.json({accepted:true},{headers});
 }catch{return err("Push registration unavailable.",503)}
}
