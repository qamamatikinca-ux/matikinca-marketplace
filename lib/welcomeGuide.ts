export type GuideRole="driver"|"transporter"|"customer"|"dealer"|"vehicle"|"service"|"explore";
export type TourStep={
 title:string; instruction:string; href:string; selector?:string; text?:string;
 /** An account-restricted page is not opened automatically for a guest. */
 privateHref?:string; privateSelector?:string; privateText?:string; privateInstruction?:string; dealerAccess?:boolean;
 action?:{href:string;label:string};
};
type Role={label:string;description:string;steps:TourStep[]};
const JOBS="/jobs?portal=job";
const jobSearch="[data-loadlink-jobs-search-shell]";
const contractSearch="[data-loadlink-contracts-search-shell]";
const vehicleEntry="[data-loadlink-vehicle-entry-actions]";
const serviceFilters='[aria-label="Filter services"]';
export const GUIDE:Record<GuideRole,Role>={
 transporter:{label:"Transporter / contractor",description:"Find work for your fleet and apply for contracts.",steps:[
  {title:"Find a load for your truck",instruction:"In Job or truck type, enter what you operate, such as side tipper. Choose a city or town, or Show near me. Select a vehicle category and tap Search jobs.",href:JOBS,selector:jobSearch},
  {title:"Check the offer before you apply",instruction:"Open a listing from the results. Check the vehicle required, collection and delivery details, the stated rate and any documents requested. Use the listing's application or contact option when you're ready.",href:JOBS,selector:"#matching-jobs h2"},
  {title:"Find longer-term contracts",instruction:"Enter a scope, such as mining or recurring delivery, and a location. Choose a contract category, then search. Open a result to read the requirements before applying.",href:"/contracts",selector:contractSearch},
  {title:"Follow up with the listing owner",instruction:"Open Messages from the menu to find your conversations. Use it to follow up on applications and confirm details with the other party. History is for completed jobs and contracts.",href:JOBS,selector:"[data-loadlink-jobs-secondary-action]",privateHref:"/messages",privateSelector:'[aria-label="Conversation folders"]',privateInstruction:"Use Inbox, Potential deals or Archived to find conversations. Open the relevant conversation to follow up on an application or confirm a deal. History is for completed work.",action:{href:"/messages",label:"Open messages"}},
  {title:"Find support for your fleet",instruction:"Select the service you need, such as repairs or tyres. Search by town or choose Show near me. Open a provider to see their details and contact them or request assistance.",href:"/services",selector:serviceFilters}
 ]},
 driver:{label:"Driver",description:"Build your professional profile and find driving jobs.",steps:[
  {title:"Set up your driver profile",instruction:"Select Driver profile to start. You will be asked to sign in if needed. Complete your personal details, licence, employment experience and required documents. Submit for verification when ready.",href:"/driver-portal",selector:'[data-loadlink-driver-entry-actions] a:last-child',privateHref:"/driver-profile",privateSelector:'[aria-label="Driver application steps"]',privateInstruction:"Use the application steps to complete your personal details, licence, experience, documents and review. Submit only when your actual information is correct."},
  {title:"Search for driving vacancies",instruction:"Under Category, choose Professional Driver. Enter your preferred town and any relevant search term, then tap Search jobs. Read the licence and experience requirements in the results.",href:JOBS,selector:jobSearch},
  {title:"Apply and talk to employers",instruction:"Open a suitable result and follow the application or contact process on that listing. Keep conversations with the employer in Messages; never send licence documents to unverified contacts.",href:JOBS,selector:"#matching-jobs h2",action:{href:"/messages",label:"Open messages"}},
  {title:"Keep a record of your work",instruction:"Use the Drivers section of History to view completed assignments and driver records when available. You can find History in your account menu.",href:"/history#driver-records",selector:'[aria-label="History sections"]'},
  {title:"Use your roadside tools",instruction:"Open the incident reporting tool to record a breakdown or accident. If you need roadside assistance, use Request roadside assistance from the incident workflow. Contact emergency services directly in an emergency.",href:"/tools",text:"Incident update",action:{href:"/services/request?roadside=1",label:"Roadside assistance"}}
 ]},
 customer:{label:"Hire transport",description:"Post a load or contract and find available drivers.",steps:[
  {title:"Post a transport job",instruction:"Tap Post job to open the posting form. Enter the type of vehicle, job details, location, rate and contact information. Review the listing before submitting.",href:JOBS,text:"Post job",privateHref:"/jobs/list",privateText:"Post a",privateInstruction:"Complete the job form one section at a time. Include the required vehicle, load, location, rate and contact details. Review before submitting."},
  {title:"Post recurring work",instruction:"For recurring transport or longer-term work, use Post contract. Provide the scope, dates, location, commercial terms and any required documents.",href:"/contracts",text:"Post contract",privateHref:"/contracts/post",privateText:"Post a contract"},
  {title:"Browse available drivers",instruction:"Tap View available drivers to browse approved driver profiles. Compare experience and location before contacting a candidate.",href:"/driver-portal",selector:'[data-loadlink-driver-entry-actions] a:first-child'},
  {title:"Manage your posts",instruction:"Open My posts to see the status of your own listings and manage them. Use Messages for enquiries and applications; update or close listings when the job is filled.",href:JOBS,selector:"[data-loadlink-jobs-secondary-action]",privateHref:"/my-posts",privateText:"My posts",action:{href:"/messages",label:"Open messages"}}
 ]},
 dealer:{label:"Dealership",description:"Register your business, manage stock and sales leads.",steps:[
  {title:"Register your dealership",instruction:"Start a dealership application with your registered business name, company registration, address, contact details and authorised representative. Submit the requested verification documents. Approval is required for the public showroom.",href:"/list-your-vehicle",selector:vehicleEntry,privateHref:"/dealer/apply",privateText:"Dealership application",action:{href:"/dealer/apply",label:"Open dealership application"}},
  {title:"List and organise stock",instruction:"Choose the vehicle or mobile unit entry to see how listings are created. Add genuine vehicle photographs, specifications, price and availability. Verified dealerships with an active Dealer plan can manage their full inventory from the Dealership Centre.",href:"/list-your-vehicle",selector:vehicleEntry,privateHref:"/dealer?section=inventory",privateText:"Inventory",dealerAccess:true,privateInstruction:"Use Inventory to organise available, reserved and sold stock. Add a vehicle with its actual price, mileage, specifications and photographs."},
  {title:"See how customers find your stock",instruction:"Browse the actual Vehicle marketplace. Buyers can open a vehicle and contact its owner. With approved Dealer access, use your public showroom and the Leads section to organise enquiries, appointments and quotations.",href:"/list-your-vehicle#vehicle-marketplace",selector:"#vehicle-marketplace h2",privateHref:"/dealer?section=leads",privateText:"Leads",dealerAccess:true,privateInstruction:"Open Leads to view incoming enquiries. Use the customer follow-up, appointment and quotation tools available in your workspace."},
  {title:"Compare the actual packages",instruction:"Review Standard, Pro and Dealer on this page. Dealer includes unlimited inventory, up to 30 photos per listing, a public showroom after approval and enquiry management. Select a package only when you are ready; the tour does not subscribe you.",href:"/packages",text:"Dealer",selector:'[aria-label="LoadLink plans"] h2'}
 ]},
 vehicle:{label:"Vehicle owner / buyer",description:"Buy, sell or rent trucks, trailers and mobile units.",steps:[
  {title:"Browse available vehicles",instruction:"Open Vehicle marketplace and use the search and filters to find the type of vehicle you need. Open a listing to check the actual photographs, price and specifications.",href:"/list-your-vehicle#vehicle-marketplace",selector:"#vehicle-marketplace h2"},
  {title:"Start a new listing",instruction:"Choose List a vehicle or the mobile unit option. Enter the real specifications and take clear photos of your own vehicle. Continue through the posting form to review before publishing.",href:"/list-your-vehicle",selector:vehicleEntry},
  {title:"Understand listing packages",instruction:"Compare the Standard daily listing credit with Pro and Dealer. Review the live fees and included limits before selecting a package. The tour never purchases a package.",href:"/packages",text:"Dealer",selector:'[aria-label="LoadLink plans"] h2'}
 ]},
 service:{label:"Service provider",description:"List your business, serve fleets and receive enquiries.",steps:[
  {title:"Create your business profile",instruction:"Tap List your business and choose the service category you actually provide. Add your location, coverage area, opening hours and business documents. Applicable licences must be submitted for verification.",href:"/services",text:"List your business",privateHref:"/services/manage",privateText:"Business"},
  {title:"Manage incoming requests",instruction:"Open My requests to view requests sent to your business after approval. Review the request details, respond or decline, and arrange assistance with the customer.",href:"/services",text:"My requests",privateHref:"/services/manage?tab=requests",privateText:"Requests"},
  {title:"Reach businesses and advertise",instruction:"From your verified business workspace, use Business network to approach businesses that accept proposals. Advertising is optional at R20 per day; upload your original artwork or design it using your business logo and photograph.",href:"/services",text:"List your business",privateHref:"/services/manage?tab=network",privateText:"Business network",action:{href:"/services/manage?tab=advertising",label:"View advertising"}}
 ]},
 explore:{label:"Just looking around",description:"Explore the marketplace and learn where to find help.",steps:[
  {title:"Search the marketplace",instruction:"Enter a vehicle, job, driver or service in search. Choose a category and location in Filters, or use nearby search if you wish. Open an actual result to learn more.",href:"/search",selector:'input[role="combobox"],input[type="search"]',text:"Search"},
  {title:"Find help when you need it",instruction:"Search the Help Centre for an answer or choose a help topic. If you still need assistance, use Talk to an agent.",href:"/help",selector:'[aria-label="Search help"]'}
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
export function getStep(role:GuideRole,n:number,signedIn:boolean,dealerReady:boolean){
 const step=GUIDE[role].steps[stepNumber(n,role)-1];
 const usePrivate=Boolean(step.privateHref&&signedIn&&(!step.dealerAccess||dealerReady));
 return {...step,href:usePrivate?step.privateHref!:step.href,selector:usePrivate?step.privateSelector:step.selector,text:usePrivate?step.privateText:step.text,instruction:usePrivate?(step.privateInstruction||step.instruction):step.instruction};
}
export function startStep(id:string,role:GuideRole,n:number,signedIn:boolean,dealerReady:boolean){
 const step=getStep(role,n,signedIn,dealerReady);
 saveGuide(id,{status:"active",role,step:stepNumber(n,role),target:step.href,until:Date.now()+60*60*1000,mode:"tour"});
 return step.href;
}
