import {COPY,ROLE_COPY,tr,isLanguage,type CopyKey,type GuideLanguage} from "./guideCopy";
export type GuideRole=keyof typeof ROLE_COPY;
export type TourStep={key:CopyKey;title:string;instruction:string;detail?:string;href:string;selector?:string;text?:string;action?:{href:string;label:string}};
type Target={key:CopyKey;href:string;selector?:string;text?:string;action?:{href:string;label:string};signedIn?:{href:string;selector?:string;text?:string}};
const JOBS="/jobs?portal=job", job="[data-loadlink-jobs-search-shell]", contract="[data-loadlink-contracts-search-shell]", vehicle="[data-loadlink-vehicle-entry-actions]", menu="[data-loadlink-menu-trigger]";
const target=(key:CopyKey,href:string,selector:string,extra?:Partial<Target>):Target=>({key,href,selector,...extra});
const tool=(key:CopyKey,text:string):Target=>({key,href:"/tools",text});
const STEPS={
 profile:target("profile","/driver-portal",'[data-loadlink-driver-entry-actions] a:last-child'),
 jobSearch:target("jobSearch",JOBS,job+' input[aria-label="Job or truck type"]'),
 driverCategory:target("driverCategory",JOBS,job+" select"),
 location:target("location",JOBS,job+' input[aria-label="Filter jobs by South African location"]'),
 runSearch:target("runSearch",JOBS,job+" [data-ll-primary-search]"),
 jobApply:target("jobApply",JOBS,"#matching-jobs h2"),
 contract:target("contract","/contracts",contract+' input[aria-label="Contract or scope"]'),
 contractApply:target("contractApply","/contracts","#matching-contracts h2"),
 messages:target("messages","/search",menu),
 history:target("history","/history",'[aria-label="History sections"]'),
 profit:tool("profit","Trip profitability & price guide"),
 quote:tool("quote","Rate quote"),
 trip:tool("trip","Trip brief"),
 pod:tool("pod","POD request"),
 incident:tool("incident","Incident update"),
 roadside:target("roadside","/services",'main a[href="/services/request?roadside=1"]'),
 serviceFind:target("serviceFind","/services",'[data-ll-service-category]'),
 requestService:target("requestService","/services",'main a[href="/services/request"]'),
 postJob:target("postJob",JOBS,'main a[href="/jobs/list"]',{text:"Post job"}),
 postContract:target("postContract","/contracts",'main a[href="/contracts/post"]'),
 browseDrivers:target("browseDrivers","/driver-portal",'[data-loadlink-driver-entry-actions] a:first-child'),
 myPosts:target("myPosts",JOBS,'[data-loadlink-jobs-secondary-action]'),
 browseVehicles:target("browseVehicles","/list-your-vehicle",vehicle+" a"),
 vehicleSearch:target("vehicleSearch","/list-your-vehicle",'input[aria-label="Search vehicles"]'),
 listVehicle:target("listVehicle","/list-your-vehicle",vehicle+" button:first-child"),
 dealerRegister:target("dealerRegister","/list-your-vehicle",vehicle+" button:first-child",{action:{href:"/dealer/apply",label:"Dealership application"}}),
 dealerStock:target("dealerStock","/list-your-vehicle",menu,{action:{href:"/dealer",label:"Dealership centre"}}),
 priceGuide:target("priceGuide","/tools",'main a[href="/tools/vehicle-price-guide"]'),
 packages:target("packages","/packages",'[aria-label="LoadLink plans"] h2'),
 dealerPackage:target("dealerPackage","/packages","#dealer-benefits summary"),
 serviceRegister:target("serviceRegister","/services",'main a[href="/services/manage"]'),
 serviceRequest:target("serviceRequest","/services",'main a[href="/services/manage?tab=requests"]',{signedIn:{href:"/services/manage",text:"Requests",selector:'[role="tablist"] button[role="tab"]:nth-child(2)'}}),
 network:target("network","/services",'main a[href="/services/manage"]',{signedIn:{href:"/services/manage",selector:'[role="tablist"] button[role="tab"]:nth-child(3)'},action:{href:"/services/manage?tab=network",label:"Business network"}}),
 advertising:target("advertising","/services",'main a[href="/services/manage"]',{signedIn:{href:"/services/manage",selector:'[role="tablist"] button[role="tab"]:nth-child(4)'},action:{href:"/services/manage?tab=advertising",label:"Advertising"}}),
 searchAll:target("searchAll","/search","#loadlink-results-search"),
 searchFilter:target("searchFilter","/search",'[aria-label="Marketplace categories"]'),
 help:target("help","/help",'input[aria-label="Search help"]'),
} satisfies Record<CopyKey,Target>;
const ROLE_STEPS:Record<GuideRole,CopyKey[]>={
 driver:["profile","driverCategory","location","runSearch","jobApply","messages","trip","pod","incident","roadside","history","help"],
 transporter:["jobSearch","location","runSearch","jobApply","contract","contractApply","profit","quote","trip","pod","serviceFind","roadside","messages","history","packages"],
 customer:["postJob","postContract","browseDrivers","myPosts","messages","quote","trip","pod","history","requestService","help"],
 dealer:["dealerRegister","browseVehicles","vehicleSearch","listVehicle","dealerStock","messages","serviceFind","requestService","priceGuide","dealerPackage"],
 vehicle:["browseVehicles","vehicleSearch","priceGuide","listVehicle","myPosts","messages","serviceFind","requestService","packages"],
 service:["serviceRegister","serviceFind","serviceRequest","network","advertising","roadside","messages","help"],
 explore:["searchAll","searchFilter","location","jobApply","browseVehicles","serviceFind","help"],
};
export const GUIDE_ROLES=["driver","transporter","customer","dealer","vehicle","service","explore"] as GuideRole[];
export const GUIDE=Object.fromEntries(GUIDE_ROLES.map(role=>[role,{label:ROLE_COPY[role][0][0],description:ROLE_COPY[role][1][0],steps:ROLE_STEPS[role].map(key=>STEPS[key])}])) as Record<GuideRole,{label:string;description:string;steps:Target[]}>;
export const ROLE_DESTINATIONS:Record<GuideRole,string>={driver:"/driver-portal",transporter:JOBS,customer:JOBS,dealer:"/packages#dealer-package",vehicle:"/list-your-vehicle",service:"/services",explore:"/search"};
export const ROLE_PREVIEW:Record<GuideRole,CopyKey[]>={driver:["profile","driverCategory","incident"],transporter:["jobSearch","contract","profit"],customer:["postJob","browseDrivers","myPosts"],dealer:["dealerRegister","dealerStock","dealerPackage"],vehicle:["vehicleSearch","listVehicle","priceGuide"],service:["serviceRegister","network","advertising"],explore:["searchAll","serviceFind","help"]};
export function isGuideRole(x:unknown):x is GuideRole{return typeof x==="string"&&Object.prototype.hasOwnProperty.call(GUIDE,x);}
export type GuideState={status:"active"|"complete"|"skipped";role?:GuideRole;step?:number;target?:string;until?:number;mode?:"tour";language?:GuideLanguage;version?:number};
export const GUIDE_EVENT="loadlink-welcome-guide-changed";
export const GUIDE_LANGUAGE_EVENT="loadlink-guide-language-changed";
export const GUIDE_METADATA="loadlink_welcome_guide_v1";
const KEY="loadlink-welcome-guide-v1:", LANGUAGE_KEY="loadlink-guide-language";
export function readGuideLanguage():GuideLanguage{try{const v=localStorage.getItem(LANGUAGE_KEY);return isLanguage(v)?v:"en";}catch{return "en";}}
export function saveGuideLanguage(language:GuideLanguage){try{localStorage.setItem(LANGUAGE_KEY,language);}catch{}window.dispatchEvent(new Event(GUIDE_LANGUAGE_EVENT));}
export function parseGuide(value:unknown):GuideState|null{
 if(!value||typeof value!=="object")return null;
 const v=value as GuideState;
 if(!["active","complete","skipped"].includes(v.status))return null;
 if(v.role!==undefined&&!isGuideRole(v.role))return null;
 if(v.status==="active"&&!v.role)return null;
 // Old tours used a different step order. Restart the selected role rather
 // than silently displaying unrelated instructions on a previous route.
 if(v.status==="active"&&v.role&&v.version!==2)return {...v,version:2,step:1,target:STEPS[ROLE_STEPS[v.role][0]].href};
 return {...v,language:isLanguage(v.language)?v.language:undefined};
}
export function readGuide(id:string):GuideState|null{try{return parseGuide(JSON.parse(localStorage.getItem(KEY+id)||"null"));}catch{return null;}}
export function writeGuide(id:string,state:GuideState){try{localStorage.setItem(KEY+id,JSON.stringify(state));}catch{}window.dispatchEvent(new Event(GUIDE_EVENT));}
export function saveGuide(id:string,state:GuideState){writeGuide(id,state);if(id==="guest"){try{sessionStorage.setItem("loadlink-guide-signin",JSON.stringify(state));}catch{}}}
export function stepNumber(input:unknown,role:GuideRole){const n=Number(input);return Number.isFinite(n)?Math.max(1,Math.min(GUIDE[role].steps.length,Math.floor(n))):1;}
export function targetPath(href:string){return href.split(/[?#]/)[0];}
export function getStep(role:GuideRole,n:number,signedIn:boolean,_dealerReady:boolean,language:GuideLanguage="en"):TourStep{
 const selected=GUIDE[role].steps[stepNumber(n,role)-1];
 const raw=role==="vehicle"&&selected.key==="myPosts"?{...selected,href:"/list-your-vehicle",selector:menu}:selected;
 const actual=signedIn&&raw.signedIn?{...raw,...raw.signedIn,action:undefined}:raw;
 const copy:readonly [Parameters<typeof tr>[0],Parameters<typeof tr>[0],Parameters<typeof tr>[0]?]=COPY[actual.key];
 return {...actual,title:tr(copy[0],language),instruction:tr(copy[1],language),detail:copy[2]?tr(copy[2],language):undefined};
}
export function startStep(id:string,role:GuideRole,n:number,signedIn:boolean,dealerReady:boolean,language:GuideLanguage=readGuideLanguage()){
 const step=getStep(role,n,signedIn,dealerReady,language);
 saveGuide(id,{status:"active",role,step:stepNumber(n,role),target:step.href,until:Date.now()+60*60*1000,mode:"tour",language,version:2});
 return step.href;
}
