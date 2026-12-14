import {NextResponse} from "next/server";
import {timingSafeEqual} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {sendFirebaseNotification,validateFirebaseConnection} from "@/lib/firebase/server";
export const runtime="nodejs";export const dynamic="force-dynamic";export const maxDuration=60;
const headers={"Cache-Control":"no-store"};
export async function POST(request:Request){
 const expected=process.env.FIREBASE_DISPATCH_SECRET||"",actual=request.headers.get("authorization")||"";
 if(!/^[a-f0-9]{64}$/.test(expected)||Buffer.byteLength(actual)!==Buffer.byteLength("Bearer "+expected)||!timingSafeEqual(Buffer.from(actual),Buffer.from("Bearer "+expected)))return new Response(null,{status:401,headers});
 if(process.env.VERCEL_ENV!=="production")return new Response(null,{status:503,headers});
 const raw=await request.text();if(raw.length>128)return new Response(null,{status:400,headers});
 let mode="deliver";try{if(raw)mode=JSON.parse(raw).mode||"deliver"}catch{return new Response(null,{status:400,headers})}
 if(mode==="verify"){const check=await validateFirebaseConnection();return NextResponse.json({ok:check.ok,validationOnly:true,status:check.status},{status:check.ok?200:503,headers})}
 if(mode!=="deliver")return new Response(null,{status:400,headers});
 if(process.env.FIREBASE_PUSH_ENABLED!=="true")return new Response(null,{status:503,headers});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL||"",key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||"";
 if(!url||!key)return new Response(null,{status:503,headers});
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const {data,error}=await db.rpc("loadlink_firebase_claim_scoped",{p_secret:expected,p_limit:40});
 if(error)return NextResponse.json({ok:false},{status:503,headers});
 const rows=(data||[]) as {delivery_id:string;notification_id:string;device_token:string;category:string}[];
 let sent=0,failed=0,recordErrors=0;
 for(let i=0;i<rows.length;i+=5)await Promise.all(rows.slice(i,i+5).map(async row=>{
  const result=await sendFirebaseNotification(row.device_token,false,row.notification_id,row.category);
  if(result.ok)sent++;else failed++;
  const done=await db.rpc("loadlink_firebase_finish_scoped",{p_secret:expected,p_id:row.delivery_id,p_status:result.status,p_ok:result.ok});if(done.error)recordErrors++;
 }));
 return NextResponse.json({ok:recordErrors===0,sent,failed,recordErrors},{status:recordErrors?503:200,headers});
}
