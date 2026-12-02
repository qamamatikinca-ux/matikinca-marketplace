import {supabase} from "@/lib/supabaseClient";
export const APPLICATION_CV_BUCKET="loadlink-application-cvs";
export const APPLICATION_CV_MAX_BYTES=5*1024*1024;
export const applicationCvPath=(userId:string,applicationId:string)=>userId+"/"+applicationId+"/cv.pdf";
export async function validateApplicationCv(file:File){
  if(!file.name.toLowerCase().endsWith(".pdf")||(file.type&&file.type!=="application/pdf"))throw Error("Choose a PDF CV.");
  if(!file.size||file.size>APPLICATION_CV_MAX_BYTES)throw Error("Your CV must be between 1 byte and 5 MB.");
  const header=new TextDecoder().decode(await file.slice(0,5).arrayBuffer());
  if(header!=="%PDF-")throw Error("This file is not a valid PDF.");
}
export async function uploadApplicationCv(userId:string,applicationId:string,file:File){
  await validateApplicationCv(file);
  const {error}=await supabase.storage.from(APPLICATION_CV_BUCKET).upload(applicationCvPath(userId,applicationId),file,{contentType:"application/pdf",upsert:false});
  if(error)throw Error("Could not upload your CV. Please check your connection and try again.");
}
export async function removeApplicationCv(userId:string,applicationId:string){
  return supabase.storage.from(APPLICATION_CV_BUCKET).remove([applicationCvPath(userId,applicationId)]);
}
export async function downloadApplicationCv(userId:string,applicationId:string){
  const {data,error}=await supabase.storage.from(APPLICATION_CV_BUCKET).download(applicationCvPath(userId,applicationId));
  if(error||!data)throw Error("The CV is unavailable or you no longer have access.");
  const url=URL.createObjectURL(new Blob([data],{type:"application/octet-stream"}));
  const link=document.createElement("a");link.href=url;link.download="Driver-CV.pdf";document.body.appendChild(link);link.click();link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
