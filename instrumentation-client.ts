import {reportBrowserError} from "@/lib/monitoring/client";
if(typeof window!=="undefined"){
 window.addEventListener("error",event=>{if(event.error instanceof Error)reportBrowserError("browser-error",event.error)});
 window.addEventListener("unhandledrejection",event=>reportBrowserError("browser-rejection",event.reason));
}
