"use client";
import {getApps,initializeApp} from "firebase/app";
import {getMessaging,getToken,deleteToken,isSupported,onMessage} from "firebase/messaging";
import {supabase} from "@/lib/supabaseClient";
import {savedPush,setSavedPush} from "./local";
export type FirebasePushState="enabled"|"disabled"|"blocked"|"unsupported"|"unconfigured";
const name="loadlink-notifications";
let foregroundCleanup:(()=>void)|undefined;
function foregroundTest(m:ReturnType<typeof getMessaging>,registration:ServiceWorkerRegistration){foregroundCleanup?.();foregroundCleanup=onMessage(m,payload=>{if(payload.data?.category==="test"&&savedPush())void registration.showNotification("LoadLink",{body:"Your LoadLink test notification was received.",icon:"/images/loadlink-logo-light.png",tag:"loadlink-"+(payload.data?.eventId||"test")}).catch(()=>{})})}
function config(){try{return JSON.parse(process.env.NEXT_PUBLIC_FIREBASE_CONFIG||"null")}catch{return null}}
async function messaging(){const cfg=config();if(!cfg||!process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY||!(await isSupported()))throw Error("Push is unavailable on this device.");return getMessaging(getApps().find(a=>a.name===name)||initializeApp(cfg,name))}
async function action(action:string,token:string){
 const {data:{session}}=await supabase.auth.getSession();if(!session?.access_token)throw Error("Sign in again.");
 const response=await fetch("/api/push/firebase",{method:"POST",cache:"no-store",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({action,token})});
 const body=await response.json().catch(()=>({}));if(!response.ok)throw Error(typeof body.error==="string"?body.error:"Phone alerts are temporarily unavailable.");return body;
}
export async function firebaseState():Promise<FirebasePushState>{
 if(!config()||!process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY)return "unconfigured";
 if(typeof window==="undefined"||!("Notification" in window)||!("serviceWorker" in navigator)||!(await isSupported()))return "unsupported";
 if(Notification.permission==="denied")return "blocked";
 const old=savedPush();const {data:{session}}=await supabase.auth.getSession();
 if(!old||old.userId!==session?.user.id||Notification.permission!=="granted")return "disabled";
 try{return (await action("status",old.token)).enabled?"enabled":"disabled"}catch{return "disabled"}
}
export async function enableFirebasePush(){
 const permission=await Notification.requestPermission();if(permission!=="granted")return permission==="denied"?"blocked" as const:"disabled" as const;
 const {data:{session}}=await supabase.auth.getSession();if(!session)throw Error("Sign in again.");
 const m=await messaging();
 const registration=await navigator.serviceWorker.register("/firebase-push-sw.js",{scope:"/firebase-push/"});
 if(!registration.active)await new Promise<void>((resolve,reject)=>{const worker=registration.installing||registration.waiting;if(!worker){reject(Error("Push worker is not ready."));return}const timer=setTimeout(()=>reject(Error("Push worker is not ready.")),10000);const check=()=>{if(worker.state==="activated"){clearTimeout(timer);worker.removeEventListener("statechange",check);resolve()}else if(worker.state==="redundant"){clearTimeout(timer);reject(Error("Push worker could not start."))}};worker.addEventListener("statechange",check);check()});
 const token=await getToken(m,{serviceWorkerRegistration:registration,vapidKey:process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY});
 if(!token)throw Error("No device registration was returned.");
 await action("enable",token);setSavedPush({userId:session.user.id,token});foregroundTest(m,registration);return "enabled" as const;
}
export async function disableFirebasePush(){const old=savedPush();if(old)await action("disable",old.token);setSavedPush(null);try{await deleteToken(await messaging())}catch{}}
export async function testFirebasePush(){const old=savedPush();if(!old)throw Error("Enable phone alerts first.");const registration=await navigator.serviceWorker.getRegistration("/firebase-push/");if(registration)foregroundTest(await messaging(),registration);await action("test",old.token)}
export async function clearFirebaseLocal(){foregroundCleanup?.();foregroundCleanup=undefined;setSavedPush(null);try{await deleteToken(await messaging())}catch{}}
