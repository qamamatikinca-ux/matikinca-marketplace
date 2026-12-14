import {NextResponse} from "next/server";
import {timingSafeEqual} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {sendFirebaseNotification} from "@/lib/firebase/server";
export const runtime="nodejs";export const dynamic="force-dynamic";export const maxDuration=60;
export async function POST(request:Request){
 const expected=process.env.FIREBASE_DISPATCH_SECRET||"",actual=request.headers.get("authorization")||"";
 if(!expected||expected.length<40||Buffer.byteLength(actual)!==Buffer.byteLength("Bearer "+expected)||!timingSafeEqual(Buffer.from(actual),Buffer.from("Bearer "+expected)))return new Response(null,{status:401});
 if(process.env.VERCEL_ENV!=="production"||process.env.FIREBASE_PUSH_ENABLED!=="true")return new Response(null,{status:503});
 const url=process.env.SUPABASE_URL||process.env.NEXT_PUBLIC_SUPABASE_URL||"",key=process.env.SUPABASE_SERVICE_ROLE_KEY||"";
 if(!url||!key)return new Response(null,{status:503});
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const expansion=await db.rpc("loadlink_expand_opportunity_alerts",{p_limit:300});
 if(expansion.error)return NextResponse.json({ok:false},{status:503});
 const {data,error}=await db.rpc("loadlink_claim_firebase_deliveries",{p_limit:40});
 if(error)return NextResponse.json({ok:false},{status:503});
 const rows=(data||[]) as {delivery_id:string;notification_id:string;device_token:string;category:string}[];
 let sent=0,failed=0;
 for(let i=0;i<rows.length;i+=5)await Promise.all(rows.slice(i,i+5).map(async row=>{
  const result=await sendFirebaseNotification(row.device_token,false,row.notification_id,row.category);
  if(result.ok)sent++;else failed++;
  await db.rpc("loadlink_finish_firebase_delivery",{p_id:row.delivery_id,p_status:result.status,p_ok:result.ok});
 }));
 return NextResponse.json({ok:true,sent,failed},{headers:{"Cache-Control":"no-store"}});
}
