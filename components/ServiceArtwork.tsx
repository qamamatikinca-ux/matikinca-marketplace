"use client";
import {useEffect,useRef,useState} from "react";
import {artworkUrl,serviceAction,uploadServiceFile,type Ad} from "@/lib/serviceEcosystem";
import {categoryLabel,type ServiceProfile} from "@/lib/serviceProviders";
import styles from "@/app/services/services.module.css";
async function loadImg(src:string){return new Promise<HTMLImageElement>((resolve,reject)=>{const i=new Image();i.crossOrigin="anonymous";i.onload=()=>resolve(i);i.onerror=reject;i.src=src;});}
function fit(c:CanvasRenderingContext2D,t:string,x:number,y:number,w:number,size:number,color:string,weight=700){
 c.fillStyle=color;c.font=weight+" "+size+"px Arial";while(c.measureText(t).width>w&&size>12){size-=2;c.font=weight+" "+size+"px Arial";}c.fillText(t,x,y,w);
}
function lines(c:CanvasRenderingContext2D,t:string,w:number,size:number,weight=700){
 c.font=weight+" "+size+"px Arial";const rows:string[]=[];let row="";for(const word of t.trim().split(/\s+/)){if(row&&c.measureText(row+" "+word).width>w){rows.push(row);row=word;}else row=row?row+" "+word:word;}if(row)rows.push(row);return rows;
}
function textBlock(c:CanvasRenderingContext2D,t:string,x:number,y:number,w:number,size:number,min:number,max:number,color:string,weight=700){
 let rows=lines(c,t,w,size,weight);while((rows.length>max||rows.some(row=>c.measureText(row).width>w))&&size>min){size-=2;rows=lines(c,t,w,size,weight);}const line=Math.round(size*1.13);rows.slice(0,max).forEach((row,i)=>fit(c,row,x,y+i*line,w,size,color,weight));return y+Math.min(rows.length,max)*line;
}
function cover(c:CanvasRenderingContext2D,img:HTMLImageElement,x:number,y:number,w:number,h:number){const scale=Math.max(w/img.width,h/img.height);c.save();c.beginPath();c.rect(x,y,w,h);c.clip();c.drawImage(img,x+(w-img.width*scale)/2,y+(h-img.height*scale)/2,img.width*scale,img.height*scale);c.restore();}
async function fileImage(file:File){const url=URL.createObjectURL(file);try{return await loadImg(url);}finally{URL.revokeObjectURL(url);}}
export async function drawServicePoster(canvas:HTMLCanvasElement,details:{business:string;slogan:string;services:string;town:string;logo?:string;photo?:File}){
 // Render to a separate canvas, so a slow image load never leaves a partially drawn preview.
 const out=document.createElement("canvas");out.width=1080;out.height=1350;const c=out.getContext("2d");if(!c)throw Error("Poster preview unavailable.");
 const logo=details.logo?await loadImg(details.logo).catch(()=>null):null;
 const photo=details.photo?await fileImage(details.photo):null;
 c.fillStyle="#101212";c.fillRect(0,0,1080,1350);
 if(photo){cover(c,photo,0,0,1080,820);const top=c.createLinearGradient(0,0,0,260);top.addColorStop(0,"rgba(0,0,0,.84)");top.addColorStop(1,"rgba(0,0,0,0)");c.fillStyle=top;c.fillRect(0,0,1080,260);const shade=c.createLinearGradient(0,415,0,820);shade.addColorStop(0,"rgba(16,18,18,0)");shade.addColorStop(1,"#101212");c.fillStyle=shade;c.fillRect(0,415,1080,405);}
 else{const bg=c.createLinearGradient(0,0,1080,1000);bg.addColorStop(0,"#191c1d");bg.addColorStop(1,"#101212");c.fillStyle=bg;c.fillRect(0,0,1080,1100);c.save();c.strokeStyle="#353937";c.lineWidth=2;for(let x=480;x<1600;x+=100){c.beginPath();c.moveTo(x,160);c.lineTo(x-440,850);c.stroke();}c.restore();c.fillStyle="#e8b638";c.beginPath();c.moveTo(920,0);c.lineTo(1080,0);c.lineTo(1080,215);c.lineTo(1030,285);c.closePath();c.fill();}
 c.fillStyle="#e8b638";c.fillRect(0,0,1080,10);
 if(logo){c.fillStyle="#fff";c.fillRect(62,62,150,112);const scale=Math.min(128/logo.width,90/logo.height);c.drawImage(logo,137-logo.width*scale/2,118-logo.height*scale/2,logo.width*scale,logo.height*scale);}
 const identityX=logo?235:62;
 fit(c,details.business.toUpperCase(),identityX,109,1018-identityX,48,"#fff",800);
 fit(c,details.town,identityX,151,1018-identityX,28,"#f1f1ec",500);
 const headlineY=photo?760:418;
 c.fillStyle="#e8b638";c.fillRect(62,headlineY-116,86,7);
 const next=textBlock(c,details.slogan||"Fleet services.",62,headlineY,950,96,40,photo?2:3,"#fff",800);
 const serviceY=Math.min(Math.max(next+18,photo?960:800),1025);
 const service=details.services||"Contact us for service details";
 textBlock(c,service,62,serviceY,950,40,27,3,"#e8b638",600);
 c.fillStyle="#e8b638";c.fillRect(0,1160,1080,190);
 fit(c,"FIND US ON LOADLINK",62,1236,860,42,"#111",800);
 fit(c,"Sponsored service  •  Message us on LoadLink",62,1290,940,28,"#111",500);
 c.strokeStyle="#111";c.lineWidth=5;c.beginPath();c.moveTo(960,1216);c.lineTo(1010,1216);c.lineTo(1010,1266);c.moveTo(1010,1216);c.lineTo(955,1271);c.stroke();
 canvas.width=1080;canvas.height=1350;const target=canvas.getContext("2d");if(!target)throw Error("Poster preview unavailable.");target.drawImage(out,0,0);
}
export default function ServiceArtwork({uid,profile,logo,ads,refresh}:{uid:string;profile:ServiceProfile;logo?:string;ads:Ad[];refresh:()=>void}){
 const [days,setDays]=useState(7),[slogan,setSlogan]=useState("Keep your fleet moving."),[mode,setMode]=useState<"create"|"upload">("create"),[photo,setPhoto]=useState<File|null>(null),[poster,setPoster]=useState<File|null>(null),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const canvas=useRef<HTMLCanvasElement>(null),request=useRef(crypto.randomUUID()),lock=useRef(false);
 useEffect(()=>{let active=true;if(mode==="create"&&canvas.current){const preview=document.createElement("canvas");void drawServicePoster(preview,{business:profile.business,slogan,services:profile.categories.map(categoryLabel).join(" · "),town:profile.city+", "+profile.province,logo:artworkUrl(logo),photo:photo||undefined}).then(()=>{if(!active||!canvas.current)return;canvas.current.width=1080;canvas.current.height=1350;canvas.current.getContext("2d")?.drawImage(preview,0,0);}).catch(()=>{if(active)setError("Could not render the photo. Choose another image.");});}return()=>{active=false;};},[mode,profile,slogan,logo,photo]);
 async function submit(){if(lock.current||!consent)return;lock.current=true;setBusy(true);setError("");try{
 let file=poster;if(mode==="create"){if(!canvas.current)throw Error("Create your poster first.");const exportCanvas=document.createElement("canvas");await drawServicePoster(exportCanvas,{business:profile.business,slogan,services:profile.categories.map(categoryLabel).join(" · "),town:profile.city+", "+profile.province,logo:artworkUrl(logo),photo:photo||undefined});const blob=await new Promise<Blob|null>(r=>exportCanvas.toBlob(r,"image/png"));if(!blob)throw Error("Poster could not be exported.");file=new File([blob],"LoadLink-poster.png",{type:"image/png"});}
 if(!file)throw Error("Choose your poster.");const bitmap=await fileImage(file);const valid=Math.abs(bitmap.width/bitmap.height-.8)<.025&&bitmap.width>=800;if(!valid)throw Error("Use a 4:5 portrait poster, at least 800 × 1000 px (recommended 1080 × 1350).");
 const artwork=await uploadServiceFile(file,uid,"loadlink-service-artwork");
 const res=await serviceAction("ad_create",{request_key:request.current,days,artwork,slogan,consent:true});setNotice("Submitted. Reference "+res.reference+". No payment charged; we'll review the artwork first.");setConsent(false);request.current=crypto.randomUUID();refresh();
 }catch(e){setError(e instanceof Error?e.message:"Could not submit.");}finally{setBusy(false);lock.current=false;}}
 return <div className={styles.stack}><section className={styles.box}><h2>Advertise your services</h2><p>R20 per day. Sponsored placement in the service directory, with a link to your profile. All artwork and payments are reviewed before publication.</p>
 <div className={styles.switcher}><button type="button" aria-pressed={mode==="create"} onClick={()=>setMode("create")}>Design my poster</button><button type="button" aria-pressed={mode==="upload"} onClick={()=>setMode("upload")}>Upload my own</button></div>
 <label>Headline<input className={styles.field} maxLength={75} value={slogan} onChange={e=>setSlogan(e.target.value)}/></label>
 {mode==="create"?<><label>Business photo (recommended)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setPhoto(e.target.files?.[0]||null)}/></label><canvas ref={canvas} className={styles.posterCanvas} aria-label="Your advertising poster preview"/><p className={styles.note}>Use a clear photograph of your workshop, fleet or team for the photo-led design. Your own logo is included if supplied. 1080 × 1350 px · 4:5 portrait.</p></>:<label>Upload 1080 × 1350 px artwork<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setPoster(e.target.files?.[0]||null)}/></label>}
 <label>Days<select className={styles.field} value={days} onChange={e=>setDays(Number(e.target.value))}>{Array.from({length:30},(_,i)=>i+1).map(n=><option key={n} value={n}>{n} {n===1?"day":"days"}</option>)}</select></label><div className={styles.total}><span>Advertising total</span><strong>R{days*20}</strong></div>
 <label className={styles.check}><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I own or have permission to use the artwork. I agree to the R{days*20} quote and understand publication starts only after approval and confirmed payment.</label>
 {error&&<p role="alert" className={styles.error}>{error}</p>}{notice&&<p role="status">{notice}</p>}<button className={styles.gold} disabled={!consent||busy||!slogan.trim()} type="button" onClick={()=>void submit()}>{busy?"Submitting…":"Request advertising"}</button></section>
 <section className={styles.box}><h2>Advertising activity</h2>{ads.length?ads.map(a=><article className={styles.record} key={a.id}><div><strong>R{a.amount_cents/100} · {a.days} days</strong><p>{a.status.replaceAll("_"," ")} · {a.reference}</p>{a.ends_at&&<p>Ends {new Date(a.ends_at).toLocaleDateString("en-ZA")}</p>}{a.reason&&<p>{a.reason}</p>}</div>{a.status==="awaiting_payment"&&<a href="/support/cases" className={styles.outline}>Payment assistance</a>}</article>):<p>No advertisements yet.</p>}</section></div>
}
