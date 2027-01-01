export type GuideRole = "driver" | "transporter" | "customer" | "dealer" | "vehicle" | "service" | "explore";
type Step = { title:string; description:string; tips:string[]; href:string; action:string; extra?:{href:string;label:string}; packages?:boolean };
type Role = { label:string; description:string; photo:string; destination:string; steps:Step[] };
export const GUIDE:Record<GuideRole,Role> = {
 driver:{label:"Driver",description:"Find driving jobs and build your professional profile.",photo:"/images/driver-profile-hero.jpg",destination:"/driver-profile",steps:[
 {title:"Create your driver profile",description:"Give employers the information they need to find you.",tips:["Add your licence, driving experience and preferred work area.","Provide the required documents for verification."],href:"/driver-profile",action:"Open driver profile"},
 {title:"Find driving work",description:"Search available jobs in your town or province.",tips:["Look for professional driver opportunities.","Read the requirements before applying with your LoadLink profile."],href:"/jobs",action:"Browse jobs"},
 {title:"Keep track of applications",description:"Return to your activity to check your applications and respond to employers.",tips:["Check History for your activity.","Use Messages to discuss the job with the employer."],href:"/history",action:"Open history",extra:{href:"/messages",label:"Messages"}},
 {title:"Get help on the road",description:"Use LoadLink tools when you need assistance during a trip.",tips:["Use the incident reporting tools to record details.","Request roadside assistance from available service providers when needed."],href:"/tools",action:"Open driver tools",extra:{href:"/services/request?roadside=1",label:"Roadside assistance"}}]},
 transporter:{label:"Transporter or contractor",description:"Find loads, transport contracts and fleet opportunities.",photo:"/images/jobs/jobs-hero-fleet.jpg",destination:"/contracts",steps:[
 {title:"Find suitable loads",description:"Search jobs by location and vehicle type.",tips:["Check pickup and destination requirements.","Compare the listing requirements with your fleet."],href:"/jobs",action:"Browse jobs"},
 {title:"Apply for contracts",description:"Find longer-term transport opportunities and submit your application.",tips:["Review the requirements and documents.","Use your LoadLink profile where the listing supports it."],href:"/contracts",action:"Browse contracts"},
 {title:"Manage your applications",description:"Review your activity and keep conversations in LoadLink.",tips:["Check History for progress.","Use Messages to discuss arrangements with the listing owner."],href:"/history",action:"Open history",extra:{href:"/messages",label:"Messages"}},
 {title:"Keep your fleet working",description:"Find workshops, tyres, fuel and other fleet services.",tips:["Search providers by service and area.","Request assistance when you need it."],href:"/services",action:"Explore services"}]},
 customer:{label:"Looking to hire transport",description:"Post a load, find transport or recruit a driver.",photo:"/images/jobs/jobs-hero-fleet.jpg",destination:"/jobs/list",steps:[
 {title:"Post your transport requirement",description:"Tell transporters what you need moved and where.",tips:["Include the vehicle type, location and practical requirements.","For longer-term work, post a contract instead."],href:"/jobs/list",action:"Post a job",extra:{href:"/contracts/post",label:"Post a contract"}},
 {title:"Find a driver",description:"Browse driver profiles and check relevant experience.",tips:["Use the location and availability information to shortlist candidates.","Contact suitable candidates through LoadLink."],href:"/drivers",action:"Find drivers"},
 {title:"Manage your listings",description:"Keep track of your posts and applications in one place.",tips:["Review incoming applications on your posts.","Use Messages to arrange the next steps."],href:"/my-posts",action:"Open my posts",extra:{href:"/messages",label:"Messages"}}]},
 dealer:{label:"Dealership",description:"Sell commercial vehicles and manage your showroom.",photo:"/images/truck-1.jpg",destination:"/dealer",steps:[
 {title:"Apply as a dealership",description:"Set up your dealership account and submit it for review.",tips:["Provide your actual business details and requested documents.","Your dealership features remain subject to verification."],href:"/dealer/apply",action:"Dealership application"},
 {title:"Build your showroom",description:"Use the dealership workspace to organise your stock once access is approved.",tips:["Add accurate vehicle details, prices and actual photographs.","Keep available, reserved and sold vehicles up to date."],href:"/dealer",action:"Open dealership",extra:{href:"/list-your-vehicle",label:"Vehicle marketplace"}},
 {title:"Manage enquiries and sales",description:"Your dealer workspace helps you follow up with customers.",tips:["Manage leads, quotations and appointments where available.","Review inventory and engagement once your dealership is active."],href:"/dealer",action:"Dealer workspace"},
 {title:"Choose the right package",description:"Compare options for occasional vehicle sales and a full dealership operation.",tips:[],href:"/packages",action:"Compare all packages",packages:true}]},
 vehicle:{label:"Vehicle owner or buyer",description:"Buy, sell or rent commercial vehicles and equipment.",photo:"/images/truck-1.jpg",destination:"/list-your-vehicle",steps:[
 {title:"Browse the vehicle marketplace",description:"Find trucks, trailers and equipment suited to your needs.",tips:["Filter by vehicle type and location.","Review details and contact the listing owner."],href:"/list-your-vehicle",action:"Open vehicles"},
 {title:"List your vehicle",description:"Create a listing with genuine vehicle details and photographs.",tips:["Choose the correct listing type and price.","Review the requirements before publishing."],href:"/list-your-vehicle",action:"List a vehicle"},
 {title:"Compare listing options",description:"Choose a package only if it suits how often you list vehicles.",tips:[],href:"/packages",action:"Compare all packages",packages:true}]},
 service:{label:"Service provider",description:"Reach fleets, dealerships and drivers who need your services.",photo:"/images/jobs/jobs-hero-fleet.jpg",destination:"/services/manage",steps:[
 {title:"List your business",description:"Create your business profile and submit the required information for review.",tips:["Choose the services you actually provide.","Include your coverage area and any applicable business licences."],href:"/services/manage",action:"Create business profile"},
 {title:"Receive service enquiries",description:"Find and respond to service requests from people on LoadLink.",tips:["Keep your business availability and contact details current.","Review incoming requests and respond through LoadLink."],href:"/services/manage?tab=requests",action:"Manage requests"},
 {title:"Reach more businesses",description:"Verified service providers can approach relevant vehicle owners and dealerships.",tips:["Use the business network for relevant service enquiries.","Optional sponsored advertising is R20 per day and subject to review and payment."],href:"/services/manage?tab=network",action:"Business network",extra:{href:"/services/manage?tab=advertising",label:"Advertising"}}]},
 explore:{label:"Just exploring",description:"Have a look around before deciding what you need.",photo:"/images/jobs/jobs-hero-fleet.jpg",destination:"/",steps:[
 {title:"Explore LoadLink",description:"Find jobs, contracts, drivers and commercial vehicles.",tips:["Use search to find the right type of listing.","Choose a town or turn on nearby search if you wish."],href:"/search",action:"Search marketplace",extra:{href:"/location-settings",label:"Location settings"}},
 {title:"Your account and support",description:"Create an account when you are ready to interact with the marketplace.",tips:["Find your account, activity and messages in the menu.","The Help centre is available whenever you need assistance."],href:"/help",action:"Open help"}]}
};
export const GUIDE_ROLES=Object.keys(GUIDE) as GuideRole[];
export function isGuideRole(x:unknown):x is GuideRole{return typeof x==="string"&&Object.prototype.hasOwnProperty.call(GUIDE,x);}
export type GuideState={status:"active"|"complete"|"skipped";role?:GuideRole;step?:number;target?:string;until?:number};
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
export function guideHref(role:GuideRole,step:number){return "/start?role="+role+"&step="+step;}
export function stepNumber(input:unknown,role:GuideRole){const n=Number(input);return Number.isFinite(n)?Math.max(1,Math.min(GUIDE[role].steps.length,Math.floor(n))):1;}
export function targetPath(href:string){return href.split(/[?#]/)[0];}
