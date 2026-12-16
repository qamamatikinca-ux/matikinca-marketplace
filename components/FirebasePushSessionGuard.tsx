"use client";
import {useEffect} from "react";
import {supabase} from "@/lib/supabaseClient";
import {savedPush} from "@/lib/firebase/local";
export default function FirebasePushSessionGuard(){
 useEffect(()=>{const clean=(id:string|null)=>{const old=savedPush();if(old&&old.userId!==id)void import("@/lib/firebase/client").then(m=>{if(savedPush()?.userId===old.userId)return m.clearFirebaseLocal()}).catch(()=>{});else if(old&&id)void import("@/lib/firebase/client").then(m=>m.resumeFirebasePush(id)).catch(()=>{})};void supabase.auth.getSession().then(({data})=>clean(data.session?.user.id||null));const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{setTimeout(()=>clean(session?.user.id||null),0)});return()=>subscription.unsubscribe()},[]);return null
}
