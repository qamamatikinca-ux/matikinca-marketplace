import {redirect} from "next/navigation";
export default async function RecruitmentRedirect({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){const p=await searchParams;const id=p.applicationThread||p.application||p.id;redirect(typeof id==="string"&&id?"/messages?applicationThread="+encodeURIComponent(id):"/messages");}
