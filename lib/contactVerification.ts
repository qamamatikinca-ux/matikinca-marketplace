export function normaliseVerificationPhone(input:string){const n=input.trim().replace(/[ ()-]/g,"");return /^0[6-8][0-9]{8}$/.test(n)?"+27"+n.slice(1):/^27[6-8][0-9]{8}$/.test(n)?"+"+n:/^\+27[6-8][0-9]{8}$/.test(n)?n:""}
export type ContactStatus={emailVerified:boolean;phone:string;phoneVerified:boolean;whatsapp:string;whatsappVerified:boolean;requestedVerified:boolean};
export function contactPostingReady(status:ContactStatus){return status.emailVerified}
// Email is required for posting. SMS ownership verification is deferred by product decision.
export const contactEnforcementEnabled=true;
