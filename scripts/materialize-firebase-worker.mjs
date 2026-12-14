import {build} from "esbuild";
import {writeFile} from "node:fs/promises";
let config=null;try{const p=JSON.parse(process.env.NEXT_PUBLIC_FIREBASE_CONFIG||"null");if(p?.projectId==="loadlinkza")config={apiKey:p.apiKey,authDomain:p.authDomain,projectId:p.projectId,storageBucket:p.storageBucket,messagingSenderId:p.messagingSenderId,appId:p.appId}}catch{}
if(config){await build({entryPoints:["workers/firebase-push.mjs"],outfile:"public/firebase-push-sw.js",bundle:true,minify:true,platform:"browser",format:"iife",define:{LOADLINK_CONFIG:JSON.stringify(config)},logLevel:"warning"})}else{await writeFile("public/firebase-push-sw.js","// Firebase delivery is disabled for this deployment.\n")}
