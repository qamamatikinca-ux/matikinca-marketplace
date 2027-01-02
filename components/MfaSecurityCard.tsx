"use client";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {supabase} from "@/lib/supabaseClient";
type CodeStatus={enabled?:boolean;has_code?:boolean};
export default function MfaSecurityCard({darkMode}:{darkMode:boolean}){
 const [status,setStatus]=useState<CodeStatus|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{setLoading(true);setError("");try{const {data,error}=await supabase.rpc("loadlink_security_code_status").abortSignal(AbortSignal.timeout(9000));if(error)throw error;setStatus((data||{}) as CodeStatus);}catch{setStatus(null);setError("Could not check your PIN status.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 const href=(intent:string)=>"/auth/code-recovery?intent="+intent+"&next="+encodeURIComponent("/account/settings#security");
 return <section className={`rounded-xl border p-5 ${darkMode?"border-white/15 bg-[#161616] text-white":"border-black/10 bg-white text-black"}`}>
 <div className="flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">Sign-in PIN</h2><span className="text-sm font-semibold">{loading?"Checking…":status?.enabled?"On":status?"Off":"Unavailable"}</span></div><p className="mt-2 text-sm opacity-65">Optional four-digit PIN, requested after you sign in. Manage it using your verified email.</p>
 {error?<div className="mt-4"><p role="alert" className="text-sm">{error}</p><button className="mt-2 font-semibold underline" onClick={()=>void load()}>Try again</button></div>:status&&<div className="mt-4 flex flex-wrap items-center gap-3">{status.enabled?<><Link className="rounded-lg border border-current/20 px-4 py-3 text-sm font-semibold" href={href("change")}>Change PIN</Link><Link className="rounded-lg bg-[#edb83c] px-4 py-3 text-sm font-semibold text-black" href={href("disable")}>Turn off PIN</Link><Link className="text-sm underline" href={href("recover")}>Forgot PIN?</Link></>:<Link href={href("setup")} className="rounded-lg bg-[#edb83c] px-4 py-3 text-sm font-semibold text-black">Set up PIN</Link>}</div>}
 </section>;
}
