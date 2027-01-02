"use client";
import Link from "next/link";
import {useSearchParams,useRouter} from "next/navigation";
import {useEffect,useMemo,useState} from "react";
import LoadLinkImage from "@/components/LoadLinkImage";
import LoadLinkIcon from "@/components/LoadLinkIcon";
import LoadLinkSiteHeader from "@/components/LoadLinkSiteHeader";
import RequireAuthLink from "@/components/RequireAuthLink";
import MarketplaceSearchInput from "@/components/MarketplaceSearchInput";
import SouthAfricaLocationInput from "@/components/SouthAfricaLocationInput";
import {useNearbyListings,useNearbyLocation} from "@/components/NearbyLocationProvider";
import {NearbyDistanceBadge} from "@/components/NearbyLocationControl";
import {useLoadLinkTheme} from "@/lib/useLoadLinkTheme";
import {useLoadLinkAccount} from "@/lib/loadLinkAccountStore";
import {isAuthenticatedUser} from "@/lib/auth";
import {services,categoryLabel,serviceSearchItem,type ServiceProvider} from "@/lib/serviceProviders";
import {findProviders} from "@/lib/serviceDirectory";
import {parseMarketplaceQuery} from "@/lib/loadlinkSearch";
import {artworkUrl} from "@/lib/serviceEcosystem";
import {supabase} from "@/lib/supabaseClient";
import styles from "./services.module.css";
export default function Directory(){
 const {darkMode,toggleTheme}=useLoadLinkTheme(),{user}=useLoadLinkAccount(),params=useSearchParams(),router=useRouter();
 const id=params.get("provider")||"",category=services.find(s=>s.key===params.get("category")),query=params.get("q")||"",location=params.get("location")||"",page=Math.max(1,Math.min(10000,Number(params.get("page"))||1));
 const [term,setTerm]=useState(query),[place,setPlace]=useState(location),[rows,setRows]=useState<ServiceProvider[]>([]),[loading,setLoading]=useState(true),[failed,setFailed]=useState(false),[more,setMore]=useState(false),[retry,setRetry]=useState(0),[own,setOwn]=useState("");
 const {origin,setNearest,enableDevice,nearest,pending,error}=useNearbyLocation(),near=Boolean(origin&&nearest&&!location&&!id);
 const {ordered}=useNearbyListings(rows,r=>r.city+", "+r.province);
 const visible=near?ordered:rows;
 function href(cat=category?.key||"",q=term,area=place,p=1){const u=new URLSearchParams();if(cat)u.set("category",cat);if(q.trim())u.set("q",q.trim());if(area.trim())u.set("location",area.trim());if(p>1)u.set("page",String(p));return "/services"+(u.size?"?"+u:"");}
 function submit(){const p=parseMarketplaceQuery(term,place,"service");setTerm(p.terms);setPlace(p.location);router.push(href(category?.key,p.terms,p.location));}
 function nearMe(){setPlace("");router.push(href(category?.key,term,""));if(origin)setNearest(true);else enableDevice();}
 useEffect(()=>{setTerm(query);setPlace(location);},[query,location]);
 useEffect(()=>{if(!isAuthenticatedUser(user)){setOwn("");return;}let current=true;void supabase.rpc("loadlink_service_profile").then(r=>{if(current)setOwn(r.data?.id||"")});return()=>{current=false;};},[user]);
 useEffect(()=>{const c=new AbortController();setLoading(true);setFailed(false);const parsed=parseMarketplaceQuery(query,location,"service");void findProviders({category:category?.key,query:parsed.terms,location:parsed.location,id,offset:near?0:(page-1)*12,limit:near?100:13,signal:c.signal}).then(data=>{if(!c.signal.aborted){setRows(near?data:data.slice(0,12));setMore(!near&&data.length>12);}}).catch(()=>{if(!c.signal.aborted)setFailed(true);}).finally(()=>{if(!c.signal.aborted)setLoading(false);});return()=>c.abort();},[query,location,id,category?.key,page,retry,near]);
 const inventory=useMemo(()=>rows.map(serviceSearchItem),[rows]);
 return <main className={styles.page} data-dark={darkMode}><LoadLinkSiteHeader darkMode={darkMode} onToggleTheme={toggleTheme}/>
 {!id&&<header className={styles.serviceHero}><LoadLinkImage src="/images/news/truck-operations.jpg" width={1400} height={976} alt="" loading="eager" sizes="100vw" className={styles.serviceHeroImage}/><div className={styles.serviceHeroShade}/><div className={styles.wrap}><div className={styles.serviceHeroCopy}><h1>Service providers</h1><p>Find trusted fleet services and roadside support across South Africa.</p><div className={styles.serviceHeroActions}><RequireAuthLink href="/services/manage" className={styles.gold}><LoadLinkIcon name={own?"edit":"plus"} size={18}/>{own?"Manage my services":"List your business"}</RequireAuthLink><RequireAuthLink href="/services/request?roadside=1" className={styles.heroSecondary}><LoadLinkIcon name="tow" size={18}/>Roadside assistance</RequireAuthLink></div></div></div></header>}
 <div className={styles.wrap}>{id?<Link href="/services" className={styles.back}>‹ Service providers</Link>:<section className={styles.directorySearch} aria-label="Find a service provider"><form className={styles.find} onSubmit={e=>{e.preventDefault();submit();}}>
 <MarketplaceSearchInput id="ll-service-search" value={term} onChange={setTerm} onSubmit={submit} scope="service" darkMode={darkMode} placeholder="Service or business name" ariaLabel="Service or business name" maxLength={100} inventory={inventory} location={place} extraTerms={services.map(s=>s.label)} onOpenResult={x=>router.push(x)}/>
 <SouthAfricaLocationInput id="ll-service-location" value={place} onChange={setPlace} darkMode={darkMode} ariaLabel="City, town or province" placeholder="City, town or province" className={styles.field} onNearMe={nearMe}/>
 <button className={styles.gold} type="submit"><LoadLinkIcon name="search" size={18}/>Search</button>
 <button className={styles.nearButton} disabled={pending} type="button" aria-pressed={near} onClick={()=>{if(near)setNearest(false);else nearMe();}}><LoadLinkIcon name="locator" size={18}/>{pending?"Locating…":near?"Near me · On":"Show near me"}</button></form>
 {error&&<div className={styles.locationNotice} role="status">{error} <Link href="/location-settings">Location settings</Link></div>}
 <nav className={styles.serviceQuick} aria-label="Service requests"><div><RequireAuthLink href="/services/request" className={styles.textButton}><LoadLinkIcon name="spanner" size={17}/>Request a service</RequireAuthLink><RequireAuthLink href="/services/manage?tab=requests" className={styles.textButton}><LoadLinkIcon name="calendar" size={17}/>My requests</RequireAuthLink></div></nav>
 <div className={styles.serviceCategoryHeading}><h2>Browse by service</h2>{category&&<button type="button" className={styles.textButton} onClick={()=>router.push(href("",term,place))}>All services</button>}</div>
 <div className={styles.categories} role="group" aria-label="Filter by service">{services.map(s=><button key={s.key} data-ll-service-category={s.key} type="button" className={styles.category} aria-pressed={category?.key===s.key} onClick={()=>router.push(href(category?.key===s.key?"":s.key,term,place))}><LoadLinkIcon name={s.icon} size={24}/><span>{s.label}</span></button>)}</div></section>}
 <section className={styles.results} aria-busy={loading}><div className={styles.row}><h2>{id?"Business profile":near?"Closest providers":category?.label||"Service directory"}{location?" · "+location:""}</h2>{!id&&(category||location||query)&&<button className={styles.textButton} onClick={()=>{setTerm("");setPlace("");router.push("/services");}}>Clear filters</button>}</div>
 {loading?<p className={styles.note}>Loading service providers…</p>:failed?<section className={styles.box}><p>The directory could not load.</p><button className={styles.outline} onClick={()=>setRetry(x=>x+1)}>Try again</button></section>:!visible.length?<section className={styles.empty}><strong>{id?"This business is unavailable":category||query||location||near?"No matching providers":"No approved providers yet"}</strong><p>{id?"Return to the directory.":category||query||location||near?"Try another service or area.":"Approved businesses will appear here."}</p>{!id&&(category||query||location||near)&&<button className={styles.outline} onClick={()=>{setNearest(false);setTerm("");setPlace("");router.push("/services");}}>Browse all services</button>}</section>:<div className={styles.cards}>{visible.map(row=><article key={row.id} className={styles.providerCard}><div className={styles.providerIdentity}><div className={styles.providerLogo}>{row.logo_path?<img src={artworkUrl(row.logo_path)} alt={row.business+" logo"}/>:row.business.slice(0,2).toUpperCase()}</div><div><h3>{row.business}</h3>{row.verified?<span className={styles.verified}>✓ Verified business</span>:<small className={styles.note}>Listed business</small>}<p className={styles.location}>{row.city}, {row.province}</p></div></div><NearbyDistanceBadge place={row.city+", "+row.province}/><strong className={styles.labels}>{row.categories.map(categoryLabel).join(" · ")}</strong><p className={styles.reviewLine}>{row.review_count?("★ "+row.rating+" · "+row.review_count+" completed-service review"+(row.review_count===1?"":"s")):"No completed-service reviews yet"}</p>
 {row.sponsored_artwork&&<div className={styles.sponsored}><img loading="lazy" src={artworkUrl(row.sponsored_artwork)} alt="Sponsored business poster"/><div><small>Sponsored</small><strong>{row.sponsored_slogan}</strong></div></div>}
 <p className={styles.copy}>{id?row.description:row.description.slice(0,200)+(row.description.length>200?"…":"")}</p>{row.hours&&<p className={styles.note}>{row.hours}</p>}<div className={styles.actions}>{own===row.id?<Link href="/services/manage" className={styles.gold}>Manage your profile</Link>:<><RequireAuthLink href={"/messages?provider="+row.id} className={styles.outline}>Message</RequireAuthLink>{row.verified&&<RequireAuthLink href={"/services/request?provider="+row.id+"&category="+row.categories[0]} className={styles.gold}>Request service</RequireAuthLink>}</>}{!id&&<Link href={"/services?provider="+row.id} className={styles.textButton}>View business</Link>}</div>
 {id&&<section className={styles.serviceReviews}><h3>Customer reviews</h3>{row.reviews?.length?row.reviews.map((r,i)=><article key={i}><strong>{"★".repeat(r.rating)} · Verified service</strong><p>{r.body||"Rated completed service."}</p><small>{new Date(r.created_at).toLocaleDateString("en-ZA")}</small></article>):<p>No verified service reviews yet.</p>}</section>}</article>)}</div>}
 {near&&rows.length===100&&<p className={styles.note}>Showing up to 100 matches, ordered by estimated town distance. Search a town to narrow your results.</p>}{!near&&!loading&&(more||page>1)&&<div className={styles.actions}><button className={styles.outline} disabled={page<=1} onClick={()=>router.push(href(category?.key,query,location,page-1))}>Previous</button><span>Page {page}</span><button className={styles.outline} disabled={!more} onClick={()=>router.push(href(category?.key,query,location,page+1))}>Next</button></div>}</section></div></main>
}

