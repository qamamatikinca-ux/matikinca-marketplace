// Called only after a successful, server-confirmed profile or listing submission.
export const EMAIL_OPT_IN_EVENT="loadlink:email-opt-in-ready";
export const EMAIL_OPT_IN_PENDING="loadlink:email-opt-in-pending";
export function requestEmailOptIn(){
 if(typeof window==="undefined")return;
 try{sessionStorage.setItem(EMAIL_OPT_IN_PENDING,String(Date.now()));}catch{}
 window.dispatchEvent(new Event(EMAIL_OPT_IN_EVENT));
}
