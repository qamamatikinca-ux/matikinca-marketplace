export function normaliseVerificationPhone(input:string){const n=input.trim().replace(/[ ()-]/g,"");return /^0[6-8][0-9]{8}$/.test(n)?"+27"+n.slice(1):/^27[6-8][0-9]{8}$/.test(n)?"+"+n:/^\+27[6-8][0-9]{8}$/.test(n)?n:""}
export type ContactStatus={emailVerified:boolean;phone:string;phoneVerified:boolean;whatsapp:string;whatsappVerified:boolean;requestedVerified:boolean};
export function contactPostingReady(status:ContactStatus){return status.emailVerified&&status.phoneVerified&&(!status.whatsapp||status.whatsappVerified)}
// Deployment switch: enable only after the tested database migration and SMS credentials are ready.
export const contactEnforcementEnabled=process.env.NEXT_PUBLIC_LOADLINK_CONTACT_ENFORCEMENT==="true";
