"use client";
import Link from "next/link";
import {useCallback,useEffect,useState} from "react";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
import {supabase} from "@/lib/supabaseClient";
import {isAuthenticatedUser} from "@/lib/auth";
import styles from "../../packages/PlanWorkspace.module.css";
type Payment={payment_id:string;reference:string;amount_cents:number;currency:string;status:string;paid_at:string|null;package_type:string|null;description:string|null;eligible:boolean;code:string;reason:string;case_id:string|null};
function label(s:string){return s.replaceAll("_"," ").replace(/\b\w/g,x=>x.toUpperCase())}
function deadline<T>(p:PromiseLike<T>,ms=11000):Promise<T>{return Promise.race([Promise.resolve(p),new Promise<T>((_,reject)=>setTimeout(()=>reject(new Error("Connection timed out")),ms))]);}
function currency(p:Payment){try{return new Intl.NumberFormat("en-ZA",{style:"currency",currency:p.currency||"ZAR"}).format(p.amount_cents/100)}catch{return "R "+(p.amount_cents/100).toFixed(2)}}
export default function BillingPage(){
 const {darkMode,toggleTheme}=useLoadLinkTheme(),[loading,setLoading]=useState(true),[signedIn,setSignedIn]=useState(false),[rows,setRows]=useState<Payment[]>([]),[error,setError]=useState("");
 const refresh=useCallback(async()=>{setLoading(true);setError("");try{const {data:{user},error}=await deadline(supabase.auth.getUser());if(error)throw error;if(!isAuthenticatedUser(user)){setSignedIn(false);setRows([]);return;}setSignedIn(true);const result=await deadline(supabase.rpc("loadlink_my_payment_refund_statuses").abortSignal(AbortSignal.timeout(9000)));if(result.error)throw result.error;setRows((result.data||[]) as Payment[]);}catch{setError("We could not load your payments. Please try again.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void refresh()},[refresh]);
 return <main className={styles.page} data-theme={darkMode?"dark":"light"}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/><div className={styles.container} data-ll-billing>
 <header><Link href="/account/settings" className="ll-billing-back">‹ Settings</Link><h1 className={styles.title}>Payments &amp; billing</h1><p className={styles.subtitle}>Manage your package and track payments or refunds.</p></header>
 <nav className="ll-billing-actions"><Link className={styles.primary} href="/packages/manage">Manage package</Link><Link className={styles.secondary} href="/account/refund-request">Request a refund</Link><Link className={styles.secondary} href="/support/cases">Track requests</Link></nav>
 <section className={styles.panel}><div className={styles.panelBody}><div className={styles.panelTop}><h2 className={styles.panelHeading}>Payment history</h2>{(signedIn||error)?<button type="button" className={styles.secondary} onClick={()=>void refresh()} disabled={loading}>Refresh</button>:null}</div>
 {loading?<p role="status">Loading payments…</p>:error?<p role="alert">{error}</p>:!signedIn?<Link href="/login?next=%2Faccount%2Fpackages" className={styles.primary}>Sign in to view payments</Link>:rows.length?<div className="ll-billing-records">{rows.map(p=><article key={p.payment_id} className="ll-billing-record"><div className="ll-billing-record-top"><div><strong>{p.package_type?label(p.package_type)+" package":p.description||"LoadLink payment"}</strong><p className={styles.panelCopy}>{p.reference}</p><p className={styles.panelCopy}>{p.paid_at?new Date(p.paid_at).toLocaleDateString("en-ZA",{dateStyle:"medium",timeZone:"Africa/Johannesburg"}):"Payment not yet confirmed"}</p></div><div className="ll-billing-amount"><strong>{currency(p)}</strong><span className="ll-billing-state" data-paid={Boolean(p.paid_at)}>{label(p.status)}</span></div></div><div className={styles.buttonRow}>{p.case_id?<Link href={"/support/cases?case="+encodeURIComponent(p.case_id)} className={styles.secondary}>Track refund</Link>:p.eligible?<Link href={"/account/refund-request?payment="+encodeURIComponent(p.payment_id)} className={styles.secondary}>Request refund</Link>:<span className={styles.panelCopy}>{p.paid_at?(p.reason||"Not eligible for refund"):"Refunds available only for eligible confirmed payments."}</span>}</div></article>)}</div>:<p className={styles.panelCopy}>No payments have been recorded for your account.</p>}</div></section><div className="ll-billing-support"><Link className={styles.secondary} href="/legal#refund-cancellation-policy">Refund policy</Link><Link className={styles.secondary} href="/help?agent=refund">Billing support</Link></div>
 </div></main>
}

