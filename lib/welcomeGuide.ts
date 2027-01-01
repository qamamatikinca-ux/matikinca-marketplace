export type GuideRole="driver"|"transporter"|"customer"|"dealer"|"vehicle"|"service"|"explore";
export type TourStep={title:string;instruction:string;href:string;selector?:string;text?:string;action?:{href:string;label:string};};
type Role={label:string;description:string;steps:TourStep[]};
const JOBS="/jobs?portal=job";
const job="[data-loadlink-jobs-search-shell]";
const contract="[data-loadlink-contracts-search-shell]";
const vehicle="[data-loadlink-vehicle-entry-actions]";
const menu="[data-loadlink-menu-trigger]";
const jobLocation:TourStep={title:"Choose your location",instruction:"Enter a city or town and select a suggestion. To use your current location, choose Show near me in the suggestions.",href:JOBS,selector:job+' input[aria-label="Filter jobs by South African location"]'};
const jobSearch:TourStep={title:"Run your search",instruction:"Tap Search jobs to see the matching listings below. You can leave fields blank to search more broadly.",href:JOBS,selector:job+" [data-ll-primary-search]"};
const jobResults:TourStep={title:"Read the listing",instruction:"Available jobs appear below this heading. Open View full details to review requirements before using Apply with LoadLink profile. No application is sent by this tour.",href:JOBS,selector:"#matching-jobs h2"};
const messages:TourStep={title:"Keep conversations in LoadLink",instruction:"Open this menu, then Messages, to follow up with a listing owner or employer. Sign in first if needed.",href:JOBS,selector:menu,action:{href:"/messages",label:"Open Messages"}};
const services:TourStep={title:"Filter fleet services",instruction:"Choose the service you need from Category, such as repairs or tyre suppliers. You can then search by location.",href:"/services",selector:"#ll-service-category"};
export const GUIDE:Record<GuideRole,Role>={
 transporter:{label:"Transporter / contractor",description:"Find work for your fleet and apply for contracts.",steps:[
  {title:"Search by vehicle or work type",instruction:"Type the work or vehicle you operate, for example side tipper or mining.",href:JOBS,selector:job+' input[aria-label="Job or truck type"]'},
  jobLocation,
  {title:"Narrow your search",instruction:"Choose the relevant vehicle category, or leave All categories selected.",href:JOBS,selector:job+" select"},
  jobSearch,jobResults,
  {title:"Find contract opportunities",instruction:"Search by scope, for example mining or recurring delivery. Use the location and category fields before selecting Search contracts.",href:"/contracts",selector:contract+' input[aria-label="Contract or scope"]'},
  {...messages,href:"/contracts"},services
 ]},
 driver:{label:"Driver",description:"Build your professional profile and find driving jobs.",steps:[
  {title:"Create your driver profile",instruction:"Tap Driver profile (or Update driver profile) to add your licence, experience and documents. Sign in if requested; submit only when your details are correct.",href:"/driver-portal",selector:'[data-loadlink-driver-entry-actions] a:last-child'},
  {title:"Find driver vacancies",instruction:"Open Category and select Professional Driver. This switches the results to driver vacancies.",href:JOBS,selector:job+" select"},
  jobLocation,jobSearch,
  {title:"Review vacancies",instruction:"Vacancies appear below this heading after searching. Check the employer's requirements and use the listing's application or contact option.",href:JOBS,selector:"#matching-jobs h2"},
  messages,
  {title:"Report a roadside incident",instruction:"Open Incident update to record a breakdown or accident. Use roadside assistance if you need help; in an emergency contact emergency services directly.",href:"/tools",text:"Incident update",action:{href:"/services/request?roadside=1",label:"Roadside assistance"}}
 ]},
 customer:{label:"Hire transport",description:"Post a load or contract and find available drivers.",steps:[
  {title:"Post a transport job",instruction:"Tap Post job. Enter your load, vehicle requirements, location, rate and contact details in the posting form.",href:JOBS,text:"Post job"},
  {title:"Post longer-term work",instruction:"Use Post contract for recurring or project work. Enter the scope, commercial terms, dates and requested documents.",href:"/contracts",text:"Post contract"},
  {title:"Browse available drivers",instruction:"Tap View available drivers to browse approved profiles and compare experience before making contact.",href:"/driver-portal",selector:'[data-loadlink-driver-entry-actions] a:first-child'},
  {title:"Manage your listings",instruction:"Open My posts to view your submissions and manage your listings. Sign in if needed.",href:JOBS,selector:"[data-loadlink-jobs-secondary-action]"},
  messages
 ]},
 dealer:{label:"Dealership",description:"Register your business, manage stock and sales leads.",steps:[
  {title:"Start listing business stock",instruction:"Choose List vehicle. The seller setup asks whether you are an owner or a dealership. To register your business directly, open the dealership application.",href:"/list-your-vehicle",selector:vehicle+" button:first-child",action:{href:"/dealer/apply",label:"Dealership application"}},
  {title:"See the marketplace",instruction:"Tap Browse marketplace to see where approved vehicles are displayed to customers.",href:"/list-your-vehicle",selector:vehicle+" a"},
  {title:"Find stock",instruction:"Buyers can search make, model or equipment here, then filter by their needs. Listings must use genuine vehicle details and photographs.",href:"/list-your-vehicle",selector:'input[aria-label="Search vehicles"]'},
  {title:"Keep sales enquiries organised",instruction:"Open the menu and use Dealership centre after your business is approved and your Dealer package is active. Messages is also available to talk to buyers.",href:"/list-your-vehicle",selector:menu,action:{href:"/dealer/apply",label:"Dealership application"}},
  {title:"Review the Dealer package",instruction:"The Dealer package below shows its current price and benefits, including inventory, showroom after approval and enquiry management. Only choose a package if you wish to subscribe.",href:"/packages",selector:"#dealer-package h2"}
 ]},
 vehicle:{label:"Vehicle owner / buyer",description:"Buy, sell or rent trucks, trailers and mobile units.",steps:[
  {title:"Browse vehicles and equipment",instruction:"Tap Browse marketplace to view approved commercial stock.",href:"/list-your-vehicle",selector:vehicle+" a"},
  {title:"Find a vehicle",instruction:"Enter the make, model or equipment here. Review a listing's price, photos and specifications.",href:"/list-your-vehicle",selector:'input[aria-label="Search vehicles"]'},
  {title:"List your vehicle",instruction:"Tap List vehicle to enter specifications, genuine pictures and asking price. The separate List mobile unit option is for mobile units.",href:"/list-your-vehicle",selector:vehicle+" button:first-child"},
  {title:"Compare packages",instruction:"Review the actual listing fees and benefits displayed under Standard, Pro and Dealer. The tour never buys a package.",href:"/packages",selector:'[aria-label="LoadLink plans"] h2'}
 ]},
 service:{label:"Service provider",description:"List your business, serve fleets and receive enquiries.",steps:[
  {title:"Create your service profile",instruction:"Tap List your business or Manage my services. Choose your service categories, business details and applicable licensing documents for verification.",href:"/services",selector:'main a[href="/services/manage"]'},
  {title:"Manage requests",instruction:"My requests opens your service workspace. After approval, view incoming enquiries, respond and arrange assistance.",href:"/services",selector:'main a[href="/services/manage?tab=requests"]'},
  services,
  {title:"Manage advertising",instruction:"Open your business workspace to review optional advertising at R20 per day. Upload your own artwork or design a poster with your logo and photo. No payment is made by the tour.",href:"/services",selector:'main a[href="/services/manage"]',action:{href:"/services/manage?tab=advertising",label:"Advertising workspace"}}
 ]},
 explore:{label:"Just looking around",description:"Explore the marketplace and learn where to find help.",steps:[
  {title:"Search the marketplace",instruction:"Type a vehicle, job, driver or service here to find relevant listings.",href:"/search",selector:"#loadlink-results-search"},
  {title:"Choose what to search",instruction:"Select the relevant category to narrow the results.",href:"/search",selector:'[aria-label="Marketplace categories"] button[aria-selected="true"]'},
  {title:"Find help",instruction:"Search the Help Centre for a topic or question. If you need more help, use the support options on this page.",href:"/help",selector:'input[aria-label="Search help"]'}
 ]}
};
export const GUIDE_ROLES=Object.keys(GUIDE) as GuideRole[];
export function isGuideRole(x:unknown):x is GuideRole{return typeof x==="string"&&Object.prototype.hasOwnProperty.call(GUIDE,x);}
export type GuideState={status:"active"|"complete"|"skipped";role?:GuideRole;step?:number;target?:string;until?:number;mode?:"tour"};
export const GUIDE_EVENT="loadlink-welcome-guide-changed";
export const GUIDE_METADATA="loadlink_welcome_guide_v1";
const KEY="loadlink-welcome-guide-v1:";
export function parseGuide(value:unknown):GuideState|null{
 if(!value||typeof value!=="object")return null;
 const v=value as GuideState;
 if(!["active","complete","skipped"].includes(v.status))return null;
 if(v.role!==undefined&&!isGuideRole(v.role))return null;
 if(v.status==="active"&&!v.role)return null;
 return v;
}
export function readGuide(id:string):GuideState|null{try{return parseGuide(JSON.parse(localStorage.getItem(KEY+id)||"null"));}catch{return null;}}
export function writeGuide(id:string,state:GuideState){try{localStorage.setItem(KEY+id,JSON.stringify(state));}catch{}window.dispatchEvent(new Event(GUIDE_EVENT));}
export function saveGuide(id:string,state:GuideState){writeGuide(id,state);if(id==="guest"){try{sessionStorage.setItem("loadlink-guide-signin",JSON.stringify(state));}catch{}}}
export function stepNumber(input:unknown,role:GuideRole){const n=Number(input);return Number.isFinite(n)?Math.max(1,Math.min(GUIDE[role].steps.length,Math.floor(n))):1;}
export function targetPath(href:string){return href.split(/[?#]/)[0];}
export function getStep(role:GuideRole,n:number,_signedIn:boolean,_dealerReady:boolean){
 return GUIDE[role].steps[stepNumber(n,role)-1];
}
export function startStep(id:string,role:GuideRole,n:number,signedIn:boolean,dealerReady:boolean){
 const step=getStep(role,n,signedIn,dealerReady);
 saveGuide(id,{status:"active",role,step:stepNumber(n,role),target:step.href,until:Date.now()+60*60*1000,mode:"tour"});
 return step.href;
}
