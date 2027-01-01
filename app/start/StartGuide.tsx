"use client";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {useRouter,useSearchParams} from "next/navigation";
import LoadLinkLogo from "@/components/LoadLinkLogo";
import {useLoadLinkAccount} from "@/lib/loadLinkAccountStore";
import {supabase} from "@/lib/supabaseClient";
import {getManualListingProduct} from "@/lib/packageAccess";
import {VEHICLE_PLAN_RULES} from "@/lib/vehiclePlanBenefits";
import {GUIDE,GUIDE_ROLES,GUIDE_METADATA,guideHref,isGuideRole,readGuide,stepNumber,writeGuide,type GuideRole,type GuideState} from "@/lib/welcomeGuide";
function PackagePreview(){
 const [prices,setPrices]=useState<Partial<Record<"standard"|"pro"|"dealer",number>>>({});
 const [loading,setLoading]=useState(true);
 useEffect(()=>{let mounted=true;void Promise.allSettled([
  getManualListingProduct(),
  supabase.from("subscription_plans").select("code,price_cents,currency,billing_interval").eq("is_active",true).in("code",["pro","dealer"])
 ]).then(([manual,plans])=>{if(!mounted)return;const next:typeof prices={};
  if(manual.status==="fulfilled"&&manual.value.currency==="ZAR"&&manual.value.duration_days===1&&manual.value.unit_price_cents>0)next.standard=manual.value.unit_price_cents;
  if(plans.status==="fulfilled"&&!plans.value.error)for(const row of plans.value.data||[]){if((row.code==="pro"||row.code==="dealer")&&row.currency==="ZAR"&&row.billing_interval==="month"&&typeof row.price_cents==="number"&&row.price_cents>=0)next[row.code as "pro"|"dealer"]=row.price_cents;}
  setPrices(next);setLoading(false);});return()=>{mounted=false;};},[]);
 return <div className="ll-guide-plans">{(["standard","pro","dealer"] as const).map(key=><article key={key} className={"ll-guide-plan "+(key==="dealer"?"ll-guide-dealer-plan":"")}><header><strong>{VEHICLE_PLAN_RULES[key].label}</strong><span>{prices[key]!==undefined?new Intl.NumberFormat("en-ZA",{style:"currency",currency:"ZAR",maximumFractionDigits:0}).format(prices[key]!/100)+(key==="standard"?" / active day":" / month"):loading?"Checking price…":"See current price"}</span></header><ul>{VEHICLE_PLAN_RULES[key].features.slice(0,key==="dealer"?6:4).map(feature=><li key={feature}>{feature}</li>)}</ul></article>)}<p className="ll-guide-small">Dealer showroom access requires approval. No package is selected or purchased through this guide.</p></div>;
}
export default function StartGuide(){
 const params=useSearchParams(),router=useRouter(),account=useLoadLinkAccount();
 const roleValue=params.get("role"),role=isGuideRole(roleValue)?roleValue:null;
 const [selected,setSelected]=useState<GuideRole|null>(null),[resume,setResume]=useState<GuideState|null>(null);
 const user=account.user&&!account.user.is_anonymous?account.user:null,id=user?.id||"guest";
 const current=role?stepNumber(params.get("step"),role):1,config=role?GUIDE[role]:null,step=config?.steps[current-1];
 const heading=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(account.ready)setResume(readGuide(id));},[account.ready,id,role]);
 useEffect(()=>{heading.current?.focus({preventScroll:true});window.scrollTo({top:0,behavior:"auto"});},[role,current]);
 function save(state:GuideState,terminal=false){
  writeGuide(id,state);
  if(id==="guest"){try{sessionStorage.setItem("loadlink-guide-signin",JSON.stringify(state));}catch{}}
  if(terminal&&user)void supabase.auth.updateUser({data:{[GUIDE_METADATA]:state}});
 }
 function choose(r:GuideRole,n=1){save({status:"active",role:r,step:n});router.push(guideHref(r,n));}
 function exit(){save({status:"skipped",role:role||selected||undefined},true);router.push("/");}
 function finish(){if(!role||!config)return;save({status:"complete",role,step:current},true);router.push(config.destination);}
 function open(href:string){if(!role)return;save({status:"active",role,step:current,target:href,until:Date.now()+30*60*1000});router.push(href);}
 function previous(){if(!role)return;if(current>1)choose(role,current-1);else{setSelected(role);router.push("/start");}}
 return <main className="ll-guide-page">
 <header className="ll-guide-top"><Link href="/" aria-label="LoadLink home"><LoadLinkLogo className="ll-guide-logo" showGlow={false}/></Link><button className="ll-guide-exit" onClick={exit} type="button">Exit guide <span aria-hidden="true">×</span></button></header>
 <div className={"ll-guide-layout "+(step?.packages?"ll-guide-package-layout":"")}>
 <div className="ll-guide-visual" style={{backgroundImage:"url('"+(config?.photo||"/images/jobs/jobs-hero-fleet.jpg")+"')"}} aria-hidden="true"><div className="ll-guide-visual-copy"><span></span><p>{config?config.label:"Your next move."}</p><small>South Africa. Always moving.</small></div></div>
 <section className="ll-guide-content" aria-label="Getting started">
 {!role?<><div className="ll-guide-kicker">GETTING STARTED</div><h1 ref={heading} tabIndex={-1}>What brings you to LoadLink?</h1><p className="ll-guide-intro">Pick what best describes you. We'll show you where to start.</p>
 {resume?.status==="active"&&resume.role&&<button type="button" className="ll-guide-resume" onClick={()=>choose(resume.role!,stepNumber(resume.step,resume.role!))}>Resume your {GUIDE[resume.role].label.toLowerCase()} guide <span>→</span></button>}
 <div className="ll-guide-roles" role="radiogroup" aria-label="How you use LoadLink">{GUIDE_ROLES.map(r=><label key={r} className={selected===r?"ll-guide-selected":""}><input type="radio" name="guide-role" value={r} checked={selected===r} onChange={()=>setSelected(r)}/><span><strong>{GUIDE[r].label}</strong><small>{GUIDE[r].description}</small></span></label>)}</div>
 <div className="ll-guide-actions"><button type="button" className="ll-guide-gold" disabled={!selected} onClick={()=>selected&&choose(selected)}>Continue <span aria-hidden="true">→</span></button><button type="button" className="ll-guide-subtle" onClick={exit}>Skip for now</button></div>
 </>:config&&step?<><div className="ll-guide-stepbar"><button type="button" className="ll-guide-back" onClick={previous} aria-label="Previous guide step">← Back</button><span>Step {current} of {config.steps.length}</span></div><div className="ll-guide-progress" role="progressbar" aria-label="Guide progress" aria-valuenow={current} aria-valuemin={0} aria-valuemax={config.steps.length}>{config.steps.map((_,i)=><span key={i} className={i<current?"ll-guide-filled":""}/>)}</div>
 <div className="ll-guide-kicker">{config.label}</div><h1 ref={heading} tabIndex={-1}>{step.title}</h1><p className="ll-guide-intro">{step.description}</p>{step.packages?<PackagePreview/>:<ul className="ll-guide-tips">{step.tips.map(t=><li key={t}>{t}</li>)}</ul>}
 <div className="ll-guide-feature"><button type="button" className="ll-guide-outline" onClick={()=>open(step.href)}>{step.action} <span aria-hidden="true">↗</span></button>{step.extra&&<button type="button" className="ll-guide-link" onClick={()=>open(step.extra!.href)}>{step.extra.label} <span aria-hidden="true">↗</span></button>}</div>
 <div className="ll-guide-actions"><button type="button" className="ll-guide-gold" onClick={()=>current===config.steps.length?finish():choose(role,current+1)}>{current===config.steps.length?"Finish guide":"Next step"} <span aria-hidden="true">→</span></button><button className="ll-guide-subtle" type="button" onClick={exit}>Skip remaining steps</button></div></>:null}
 </section>
 </div>
 </main>;
}
