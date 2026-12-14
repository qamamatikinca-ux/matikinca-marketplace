export const PUSH_PROMPT_KEY="loadlink-push-invite-v1";
export function isPushInviteRoute(path:string){return path==="/"||/^\/(jobs|contracts|marketplace|vehicles|dealerships)\/?$/.test(path)}
export function canInvitePush({ready,authenticated,dismissed,subscribed,blocked,route,cookieOpen}:{ready:boolean;authenticated:boolean;dismissed:boolean;subscribed:boolean;blocked:boolean;route:string;cookieOpen:boolean}){
 return ready&&authenticated&&!dismissed&&!subscribed&&!blocked&&!cookieOpen&&isPushInviteRoute(route);
}
