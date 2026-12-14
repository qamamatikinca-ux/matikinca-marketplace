import {initializeApp} from "firebase/app";
import {getMessaging,onBackgroundMessage} from "firebase/messaging/sw";
declare const self:ServiceWorkerGlobalScope;
declare const LOADLINK_CONFIG:Record<string,string>|null;
const labels:Record<string,string>={job:"A new job is available on LoadLink.",contract:"A new transport contract is available on LoadLink.",message:"You have a new message on LoadLink.",account:"You have a new LoadLink update.",test:"Your LoadLink test notification was received."};
self.addEventListener("notificationclick",event=>{event.notification.close();event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:"window",includeUncontrolled:true});for(const client of windows){if("focus" in client){await client.navigate("/notifications");return client.focus()}}return self.clients.openWindow("/notifications")})())});
if(LOADLINK_CONFIG){const app=initializeApp(LOADLINK_CONFIG);onBackgroundMessage(getMessaging(app),payload=>{const category=payload.data?.category||"account",id=payload.data?.eventId||"update";return self.registration.showNotification("LoadLink",{body:labels[category]||labels.account,icon:"/images/loadlink-logo-light.png",badge:"/images/loadlink-logo-light.png",tag:"loadlink-"+id,renotify:false,data:{url:"/notifications"}})})}
