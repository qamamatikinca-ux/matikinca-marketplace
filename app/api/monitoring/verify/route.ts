import {NextResponse} from "next/server";
import {sendDiagnostic} from "@/lib/monitoring/server";
import {serverRateLimit} from "@/lib/serverRateLimit";
export const dynamic="force-dynamic";
export async function GET(request:Request){
 if(process.env.VERCEL_ENV!=="preview")return new Response(null,{status:404});
 const limited=serverRateLimit(request,"sentry-preview-verification",1,60000);if(limited)return limited;
 const result=await sendDiagnostic("connection-test","Error");
 return NextResponse.json(result,{status:result.accepted?200:503,headers:{"Cache-Control":"no-store"}});
}
