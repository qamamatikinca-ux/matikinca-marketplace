import {errorKind,stackFrames} from "@/lib/monitoring/events";
export async function register(){
 if(process.env.NEXT_RUNTIME==="nodejs"){try{const {initializeMonitoring}=await import("@/lib/monitoring/server");initializeMonitoring()}catch{/* Monitoring is optional. */}}
}
export async function onRequestError(error:unknown){
 if(process.env.NEXT_RUNTIME!=="nodejs")return;
 try{const {sendDiagnostic}=await import("@/lib/monitoring/server");await sendDiagnostic("server-request",errorKind(error),stackFrames(error))}catch{/* Never interrupt the application. */}
}
