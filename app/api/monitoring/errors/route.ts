import {NextResponse} from "next/server";
import {serverRateLimit} from "@/lib/serverRateLimit";
import {sources,kinds,cleanFrames,type Source,type Kind} from "@/lib/monitoring/events";
import {sendDiagnostic} from "@/lib/monitoring/server";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store"};
export async function POST(request:Request){
 const limited=serverRateLimit(request,"diagnostic-events",6,60000);if(limited)return limited;
 if(request.headers.get("sec-fetch-site")!=="same-origin")return NextResponse.json({ok:false},{status:403,headers});
 if(!request.headers.get("content-type")?.startsWith("application/json"))return NextResponse.json({ok:false},{status:415,headers});
 try{
  const reader=request.body?.getReader();if(!reader)return NextResponse.json({ok:false},{status:400,headers});
  let size=0,text="";const decoder=new TextDecoder();
  for(;;){const part=await reader.read();if(part.done)break;size+=part.value.length;if(size>8192){await reader.cancel();return NextResponse.json({ok:false},{status:413,headers})}text+=decoder.decode(part.value,{stream:true})}text+=decoder.decode();
  const body=JSON.parse(text);if(!body||!sources.slice(0,5).includes(body.source)||!kinds.includes(body.kind))return NextResponse.json({ok:false},{status:400,headers});
  await sendDiagnostic(body.source as Source,body.kind as Kind,cleanFrames(body.frames),typeof body.browser==="string"?body.browser:"unknown");
  return new Response(null,{status:204,headers});
 }catch{return NextResponse.json({ok:false},{status:400,headers})}
}
