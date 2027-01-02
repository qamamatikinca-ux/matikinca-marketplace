"use client";
import LoadLinkImage from "@/components/LoadLinkImage";
import LoadLinkLogo from "@/components/LoadLinkLogo";
import Link from "next/link";
import {useEffect,useRef,useState,type ReactNode} from "react";
import {clearActiveAccountState} from "@/lib/accountState";
import {canOpenDealerSection} from "@/lib/dealer/access";
import type {DealerProfile,DealerSection,DealerWorkspaceState} from "@/lib/dealer/types";
import {useLoadLinkAccount} from "@/lib/loadLinkAccountStore";
import {supabase} from "@/lib/supabaseClient";
import DealerGlobalSearch from "./DealerGlobalSearch";

const mainTabs: {id:DealerSection;label:string;description:string}[]=[
 {id:"overview",label:"Home",description:"Your dealership today"},
 {id:"inventory",label:"Stock",description:"Manage and list vehicles"},
 {id:"leads",label:"Sales",description:"Enquiries, quotes and viewings"},
 {id:"tradeins",label:"Trade-ins",description:"Get offers on customer vehicles"},
 {id:"marketing",label:"Status",description:"Post updates and promote your vehicles"},
 {id:"messages",label:"Inbox",description:"Customer conversations"}
];
const groups:{label:string;items:{id:DealerSection;label:string;description:string}[]}[]=[
 {label:"Sales & customers",items:[
 {id:"customers",label:"Customers",description:"Customer records"},
 {id:"showroom",label:"Showroom",description:"Your public dealership page"},
 {id:"reviews",label:"Reviews",description:"Customer feedback"},
 {id:"analytics",label:"Reports",description:"Sales and stock performance"}]},
 {label:"Business settings",items:[
 {id:"team",label:"Team",description:"Staff and permissions"},
 {id:"verification",label:"Verification",description:"Documents and approval"},
 {id:"billing",label:"Subscription",description:"Plan, invoices and payments"},
 {id:"activity",label:"Activity",description:"Workspace history"},
 {id:"settings",label:"Dealership settings",description:"Branches and preferences"},
 {id:"support",label:"Help & support",description:"Get help with LoadLink"}]}
];
function attention(c:DealerWorkspaceState){if(c.account_status==="blocked"||c.account_status==="suspended")return {text:"Account "+c.account_status,section:"support" as DealerSection};if(c.subscription_status!=="active")return {text:"Check your subscription",section:"billing" as DealerSection};if(c.verification_status!=="approved")return {text:"Complete dealership verification",section:"verification" as DealerSection};return null;}
export default function DealerShell({darkMode,toggleTheme,profile,context,section,setSection,children,unreadMessages=0}:{darkMode:boolean;toggleTheme:()=>void;profile:DealerProfile;context:DealerWorkspaceState;section:DealerSection;setSection:(s:DealerSection)=>void;onAddVehicle:()=>void;children:ReactNode;unreadMessages?:number}){
 const account=useLoadLinkAccount();
 const [searchOpen,setSearchOpen]=useState(false),[signingOut,setSigningOut]=useState(false),[signOutError,setSignOutError]=useState("");
 const menu=useRef<HTMLDialogElement>(null);
 const can=(id:DealerSection)=>canOpenDealerSection(context,id);
 const action=attention(context);
 const title=[...mainTabs,...groups.flatMap(g=>g.items)].find(x=>x.id===section)?.label||"Home";
 function go(id:DealerSection){if(menu.current?.open)menu.current.close();setSearchOpen(false);if(section!==id){setSection(id);window.scrollTo({top:0,behavior:"auto"});}}
 function openMenu(){if(menu.current&&!menu.current.open)menu.current.showModal();}
 useEffect(()=>{setSearchOpen(false);if(menu.current?.open)menu.current.close();},[section]);
 async function signOut(){if(signingOut)return;setSigningOut(true);setSignOutError("");try{const {error}=await supabase.auth.signOut();if(error)throw error;clearActiveAccountState();window.location.assign("/");}catch{setSignOutError("Could not sign out. Please try again.");}finally{setSigningOut(false);}}
 const surface=darkMode?"bg-[#111111] border-white/10":"bg-white border-black/10";
 const activeClass="ll-workbench-active";
 const adminName=account.profile.full_name||profile.name||"Your account";
 function navigationRow(item:{id:DealerSection;label:string;description:string},detail=false){return <button key={item.id} type="button" onClick={()=>go(item.id)} aria-current={section===item.id?"page":undefined} className={"dc-studio-row "+(section===item.id?activeClass:"")}><Icon name={item.id} active={section===item.id}/><span className="min-w-0 flex-1"><span className="dc-studio-nav-label">{item.label}</span>{detail?<small>{item.description}</small>:null}</span>{!can(item.id)?<span className="text-xs opacity-65">Access</span>:null}{detail?<Chevron/>:null}</button>;}
 return <main data-loadlink-dealer-native="true" data-loadlink-dealer-design="dec04-polish" data-dealer-status-release="dec05" data-dealer-clean="true" data-dealer-edition="workbench" data-dealer-studio="true" data-theme={darkMode?"dark":"light"} className={`min-h-screen ${darkMode?"bg-[#090909] text-white":"bg-[#f6f7f8] text-[#171717]"}`}>
  <header className="dc-studio-topbar">
   <div className="dc-studio-topbar-inner">
    <Link href="/" aria-label="Return to LoadLink marketplace" className="dc-studio-logo"><LoadLinkLogo theme={darkMode?"dark":"light"} showGlow={false}/></Link>
    <span className="dc-studio-topbar-label">Dealer Centre</span>
    <div className="dc-studio-topbar-actions">
     <button type="button" className="dc-studio-icon" aria-label="Search dealership" aria-expanded={searchOpen} onClick={()=>setSearchOpen(v=>!v)}><SearchIcon/></button>
     <Link href="/notifications" aria-label="Notifications" className="dc-studio-icon"><BellIcon/></Link>
     <button type="button" className="dc-studio-icon dc-studio-menu-trigger" aria-label="All dealership tools and account" aria-haspopup="dialog" onClick={openMenu}><MenuIcon/></button>
    </div>
   </div>
   {searchOpen?<div className="mx-auto max-w-3xl px-4 pb-3"><DealerGlobalSearch darkMode={darkMode} setSection={go}/></div>:null}
  </header>
  <div className="dc-studio-layout">
   <aside className={`dc-studio-sidebar ${surface}`} aria-label="Dealership menu">
    <div className="dc-studio-business"><span className="dc-studio-avatar">{profile.profile_image_url?<LoadLinkImage src={profile.profile_image_url} alt="" className="h-full w-full object-cover"/>:profile.name.slice(0,2).toUpperCase()}</span><div className="min-w-0"><strong className="block truncate text-sm">{profile.name}</strong><p className="mt-1 text-xs opacity-65">{context.showroom_status==="live"?"Showroom live":"Showroom not public"}</p></div></div>
    <nav className="dc-studio-menu" aria-label="Desktop dealership navigation">{mainTabs.map(item=>navigationRow(item))}{groups.map(group=><section key={group.label}><h2>{group.label}</h2>{group.items.map(item=>navigationRow(item))}</section>)}</nav>
    <button type="button" onClick={openMenu} className="dc-studio-row"><MenuIcon/><span className="flex-1">Account & preferences</span><Chevron/></button>
   </aside>
   <div className="ll-dealer-native-content dc-studio-content" data-dealer-section={section}>
    {section!=="overview"?<div className="dc-studio-breadcrumb"><button type="button" onClick={()=>go("overview")}>Dealer Centre</button><span aria-hidden="true">/</span><strong>{title}</strong></div>:null}
    {action&&(section==="overview"||section==="billing"||section==="verification"||section==="support")?<div className="ll-dealer-native-attention" role="status"><span>{action.text}</span><button type="button" onClick={()=>go(action.section)}>Review <Chevron/></button></div>:null}

    {children}
   </div>
  </div>
  <nav className={`dc-studio-tabbar ${surface}`} aria-label="Dealership navigation">{mainTabs.filter(item=>item.id!=="marketing").map(item=><button key={item.id} type="button" aria-current={section===item.id?"page":undefined} onClick={()=>go(item.id)} aria-label={item.label+(item.id==="messages"&&unreadMessages>0?", "+unreadMessages+" unread":"")}><span className={"dc-studio-tab-icon "+(section===item.id?activeClass:"")}><Icon name={item.id} active={section===item.id}/>{item.id==="messages"&&unreadMessages>0?<span className="dc-studio-unread">{unreadMessages>99?"99+":unreadMessages}</span>:null}</span><span>{item.label}</span></button>)}</nav>
  <dialog ref={menu} className={`dc-studio-dialog ${surface} ${darkMode?"text-white":"text-black"}`} aria-labelledby="dealer-menu-title" onClick={e=>{if(e.target===e.currentTarget)menu.current?.close();}}>
   <div className="dc-studio-dialog-content">
    <div className="dc-studio-dialog-header"><h2 id="dealer-menu-title">Dealer menu</h2><button type="button" className="dc-studio-icon" aria-label="Close tools" onClick={()=>menu.current?.close()}><CloseIcon/></button></div>
    <div className="dc-studio-business"><span className="dc-studio-avatar">{account.profile.avatar_url?<LoadLinkImage src={account.profile.avatar_url} alt="" className="h-full w-full object-cover"/>:adminName.slice(0,2).toUpperCase()}</span><div className="min-w-0"><strong className="block truncate">{profile.name}</strong><p className="mt-1 text-xs opacity-65">{adminName} · {context.role.replaceAll("_"," ")}</p></div></div>
    <div className="dc-studio-menu">
     <section><h2>Workspace</h2>{mainTabs.map(item=>navigationRow(item))}</section>
     {groups.map(group=><section key={group.label}><h2>{group.label}</h2>{group.items.map(item=>navigationRow(item))}</section>)}
     <section><h2>Account</h2><button type="button" onClick={toggleTheme} className="dc-studio-row" aria-pressed={darkMode}><ThemeIcon/><span className="flex-1">Dark mode</span><span>{darkMode?"On":"Off"}</span></button><Link href="/account/settings" className="dc-studio-row"><Icon name="settings"/><span className="flex-1">Account settings</span><Chevron/></Link><Link href="/" className="dc-studio-row"><Icon name="overview"/><span className="flex-1">Back to marketplace</span><Chevron/></Link><button type="button" disabled={signingOut} onClick={()=>void signOut()} className="dc-studio-row"><span className="text-red-500">{signingOut?"Signing out…":"Sign out"}</span></button>{signOutError?<p role="alert" className="p-3 text-sm text-red-500">{signOutError}</p>:null}</section>
    </div>
   </div>
  </dialog>
 </main>;
}
export function DealerToolDirectory({context,onSelect}:{context:DealerWorkspaceState;onSelect:(section:DealerSection)=>void}){
 return <section className="ll-dealer-directory" aria-label="All dealership tools">
  <h2>Dealership tools</h2>
  {groups.map(group=><div key={group.label} className="ll-dealer-directory-group"><h3>{group.label}</h3><div className="ll-dealer-directory-grid">{group.items.map(item=><button key={item.id} type="button" onClick={()=>onSelect(item.id)} className="ll-dealer-directory-item" aria-label={item.label+(!canOpenDealerSection(context,item.id)?", access required":"")}><span className="ll-dealer-directory-icon"><Icon name={item.id}/></span><span className="ll-dealer-directory-label">{item.label}{!canOpenDealerSection(context,item.id)?<small>Access required</small>:null}</span><Chevron/></button>)}</div></div>)}
 </section>;
}
function Icon({name,active=false}:{name:string;active?:boolean}){const cls=`h-[20px] w-[20px] ${active?"text-[#b88600]":"opacity-55"}`;const c={viewBox:"0 0 24 24",className:cls,fill:"none",stroke:"currentColor",strokeWidth:1.8,strokeLinecap:"round" as const,strokeLinejoin:"round" as const};if(name==="overview")return <svg {...c}><path d="M4 11 12 4l8 7v9H4z"/><path d="M9 20v-6h6v6"/></svg>;if(name==="inventory")return <svg {...c}><path d="M4 8.5h16v10H4z"/><path d="M6 8.5 7.5 5h9L18 8.5"/><path d="M8 18.5v1.5M16 18.5v1.5"/></svg>;if(name==="customers")return <svg {...c}><circle cx="12" cy="8" r="3.5"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/></svg>;if(name==="leads")return <svg {...c}><path d="M5 6h14v10H9l-4 3z"/><path d="M8 10h8M8 13h5"/></svg>;if(name==="tradeins")return <svg {...c}><path d="M4 7h15l-4-4M20 17H5l4 4M19 7l-4 4M5 17l4-4"/></svg>;if(name==="messages")return <svg {...c}><path d="M4 6h16v12H4z"/><path d="m4 8 8 6 8-6"/></svg>;if(name==="analytics"||name==="activity")return <svg {...c}><path d="M5 19V10M10 19V5M15 19v-7M20 19V8"/></svg>;if(name==="showroom")return <svg {...c}><path d="M4 10h16v10H4z"/><path d="m3 10 2-5h14l2 5"/></svg>;if(name==="verification")return <svg {...c}><path d="M12 3.5 19 6v5.5c0 4.4-2.7 7.7-7 9-4.3-1.3-7-4.6-7-9V6z"/><path d="m8.5 12 2.2 2.2 4.8-5"/></svg>;if(name==="billing")return <svg {...c}><rect x="4" y="6" width="16" height="12" rx="2"/><path d="M4 10h16"/></svg>;if(name==="settings")return <svg {...c}><circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/></svg>;if(name==="marketing")return <svg {...c}><circle cx="12" cy="12" r="8" strokeDasharray="12 4"/><path d="M12 9v6M9 12h6"/></svg>;if(name==="reviews")return <svg {...c}><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-3-5.5 3 1-6.2L3 9.6l6.2-.9z"/></svg>;if(name==="support")return <svg {...c}><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1 .7-1.5 1.2-1.5 2.5M12 17h.01"/></svg>;if(name==="team")return <svg {...c}><circle cx="9" cy="9" r="3"/><circle cx="17" cy="10" r="2"/><path d="M4 19c.6-3.2 2.5-5 5-5s4.4 1.8 5 5M14 15c2.6 0 4.3 1.3 5 4"/></svg>;return <svg {...c}><circle cx="6" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18" cy="12" r="1"/></svg>}
function BellIcon(){return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6.5 9.5a5.5 5.5 0 0 1 11 0c0 6 2.5 6.5 2.5 6.5H4s2.5-.5 2.5-6.5Z"/><path d="M9.5 19a2.8 2.8 0 0 0 5 0"/></svg>}

function Glyph({children}:{children:ReactNode}){return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>}
function Chevron(){return <Glyph><path d="m9 18 6-6-6-6"/></Glyph>}
function SearchIcon(){return <Glyph><circle cx="10.5" cy="10.5" r="6"/><path d="m16 16 4 4"/></Glyph>}
function MenuIcon(){return <Glyph><path d="M4 6h16M4 12h16M4 18h16"/></Glyph>}
function CloseIcon(){return <Glyph><path d="m6 6 12 12M18 6 6 18"/></Glyph>}
function ThemeIcon(){return <Glyph><path d="M20 15.2A8 8 0 0 1 8.8 4 8.3 8.3 0 1 0 20 15.2Z"/></Glyph>}
