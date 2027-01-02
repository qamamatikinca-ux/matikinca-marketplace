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
type BrandColour="navy"|"charcoal"|"green"|"burgundy";
const PALETTES:Record<BrandColour,{ink:string;accent:string;paper:string}>={navy:{ink:"#112b43",accent:"#eba931",paper:"#f7f7f3"},charcoal:{ink:"#202323",accent:"#e7b53b",paper:"#fbf9f5"},green:{ink:"#163c33",accent:"#91b5a0",paper:"#f6f7f1"},burgundy:{ink:"#542329",accent:"#dba291",paper:"#faf5f1"}};
function cover(c:CanvasRenderingContext2D,img:HTMLImageElement,x:number,y:number,w:number,h:number,position:number){
 const scale=Math.max(w/img.width,h/img.height);c.save();c.beginPath();c.rect(x,y,w,h);c.clip();
 c.drawImage(img,x+(w-img.width*scale)*(position/100),y+(h-img.height*scale)*.5,img.width*scale,img.height*scale);c.restore();
}
async function fileImage(file:File){const url=URL.createObjectURL(file);try{return await loadImg(url);}finally{URL.revokeObjectURL(url);}}
type PosterDetails={business:string;slogan:string;services:string;town:string;logo?:string;photo?:File;colour?:BrandColour;position?:number};
export async function drawServicePoster(canvas:HTMLCanvasElement,details:PosterDetails){
 const out=document.createElement("canvas");out.width=1080;out.height=1350;const c=out.getContext("2d");if(!c)throw Error("Poster preview unavailable.");
 const logo=details.logo?await loadImg(details.logo).catch(()=>null):null;
 const photo=details.photo?await fileImage(details.photo):null;
 const palette=PALETTES[details.colour||"navy"],{ink,accent,paper}=palette;
 c.fillStyle=paper;c.fillRect(0,0,1080,1350);
 // The provider owns the visual identity; LoadLink's placement is discreet.
 c.fillStyle=ink;c.fillRect(0,0,1080,14);
 const left=logo?214:56;
 if(logo){c.fillStyle="#fff";c.fillRect(56,48,130,130);const scale=Math.min(112/logo.width,112/logo.height);c.drawImage(logo,121-logo.width*scale/2,113-logo.height*scale/2,logo.width*scale,logo.height*scale);}
 fit(c,details.business,left,102,1024-left,54,ink,800);
 fit(c,details.town,left,151,1024-left,28,"#555d5d",500);
 c.fillStyle=accent;c.fillRect(56,192,968,5);
 if(photo){
  cover(c,photo,56,224,968,530,details.position??50);
  // A clipped corner accent is a print-layout detail, not an overlay over the subject.
  c.fillStyle=accent;c.beginPath();c.moveTo(1012,696);c.lineTo(1024,696);c.lineTo(1024,754);c.lineTo(930,754);c.closePath();c.fill();
  textBlock(c,details.slogan||"Services for your fleet.",56,851,968,83,41,2,ink,800);
  c.fillStyle=accent;c.fillRect(56,982,62,5);
  textBlock(c,details.services||"Contact us for service details",56,1037,968,36,24,2,ink,600);
 }else{
  c.fillStyle=ink;c.fillRect(56,224,968,604);
  c.fillStyle=accent;c.fillRect(96,278,72,7);
  textBlock(c,details.slogan||"Services for your fleet.",96,426,880,94,42,3,"#fff",800);
  c.fillStyle=accent;c.beginPath();c.moveTo(1024,681);c.lineTo(1024,828);c.lineTo(771,828);c.closePath();c.fill();
  fit(c,"OUR SERVICES",56,912,968,26,"#555d5d",700);
  textBlock(c,details.services||"Contact us for service details",56,982,968,48,28,3,ink,700);
 }
 c.fillStyle=ink;c.fillRect(0,1158,1080,192);
 c.fillStyle=accent;c.fillRect(56,1200,9,96);
 fit(c,"FIND US ON LOADLINK",88,1240,842,40,"#fff",800);
 fit(c,"View our business profile and get in touch",88,1291,842,25,"#fff",400);
 c.strokeStyle=accent;c.lineWidth=5;c.beginPath();c.moveTo(954,1209);c.lineTo(1008,1209);c.lineTo(1008,1263);c.moveTo(1008,1209);c.lineTo(948,1269);c.stroke();
 canvas.width=1080;canvas.height=1350;const target=canvas.getContext("2d");if(!target)throw Error("Poster preview unavailable.");target.drawImage(out,0,0);
}
export default function ServiceArtwork({uid,profile,logo,ads,refresh}:{uid:string;profile:ServiceProfile;logo?:string;ads:Ad[];refresh:()=>void}){
 const [days,setDays]=useState(7),[slogan,setSlogan]=useState("Professional fleet services"),[mode,setMode]=useState<"create"|"upload">("create"),[photo,setPhoto]=useState<File|null>(null),[poster,setPoster]=useState<File|null>(null),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [colour,setColour]=useState<BrandColour>("navy"),[position,setPosition]=useState(50);
 const canvas=useRef<HTMLCanvasElement>(null),request=useRef(crypto.randomUUID()),lock=useRef(false);
 useEffect(()=>{let active=true;if(mode==="create"&&canvas.current){const preview=document.createElement("canvas");void drawServicePoster(preview,{business:profile.business,slogan,services:profile.categories.map(categoryLabel).join(" · "),town:profile.city+", "+profile.province,logo:artworkUrl(logo),photo:photo||undefined,colour,position}).then(()=>{if(!active||!canvas.current)return;canvas.current.width=1080;canvas.current.height=1350;canvas.current.getContext("2d")?.drawImage(preview,0,0);}).catch(()=>{if(active)setError("Could not render the photo. Choose another image.");});}return()=>{active=false;};},[mode,profile,slogan,logo,photo,colour,position]);
 async function submit(){if(lock.current||!consent)return;lock.current=true;setBusy(true);setError("");try{
 let file=poster;if(mode==="create"){if(!canvas.current)throw Error("Create your poster first.");const exportCanvas=document.createElement("canvas");await drawServicePoster(exportCanvas,{business:profile.business,slogan,services:profile.categories.map(categoryLabel).join(" · "),town:profile.city+", "+profile.province,logo:artworkUrl(logo),photo:photo||undefined,colour,position});const blob=await new Promise<Blob|null>(r=>exportCanvas.toBlob(r,"image/png"));if(!blob)throw Error("Poster could not be exported.");file=new File([blob],"LoadLink-poster.png",{type:"image/png"});}
 if(!file)throw Error("Choose your poster.");const bitmap=await fileImage(file);const valid=Math.abs(bitmap.width/bitmap.height-.8)<.025&&bitmap.width>=800;if(!valid)throw Error("Use a 4:5 portrait poster, at least 800 × 1000 px (recommended 1080 × 1350).");
 const artwork=await uploadServiceFile(file,uid,"loadlink-service-artwork");
 const res=await serviceAction("ad_create",{request_key:request.current,days,artwork,slogan,consent:true});setNotice("Submitted. Reference "+res.reference+". No payment charged; we'll review the artwork first.");setConsent(false);request.current=crypto.randomUUID();refresh();
 }catch(e){setError(e instanceof Error?e.message:"Could not submit.");}finally{setBusy(false);lock.current=false;}}
 return <div className={styles.stack+" "+styles.adWorkspace}><section className={styles.box}><h2>Advertise your services</h2><p>R20 per day. Sponsored placement in the service directory, with a link to your profile. All artwork and payments are reviewed before publication.</p>
 <div className={styles.switcher}><button type="button" aria-pressed={mode==="create"} onClick={()=>setMode("create")}>Design my poster</button><button type="button" aria-pressed={mode==="upload"} onClick={()=>setMode("upload")}>Upload my own</button></div>
 <label>Headline<input className={styles.field} maxLength={75} value={slogan} onChange={e=>setSlogan(e.target.value)}/></label>
 {mode==="create"?<><label>Your business photo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setPhoto(e.target.files?.[0]||null)}/></label><label>Accent colour<select className={styles.field} value={colour} onChange={e=>setColour(e.target.value as BrandColour)}><option value="navy">Navy & ochre</option><option value="charcoal">Charcoal & gold</option><option value="green">Forest green</option><option value="burgundy">Burgundy</option></select></label>{photo&&<label>Photo position<input type="range" min={0} max={100} step={5} value={position} onChange={e=>setPosition(Number(e.target.value))}/></label>}<figure className={styles.adPreview}><canvas ref={canvas} className={styles.posterCanvas} aria-label="Your advertising poster preview"/><figcaption>Preview · 1080 × 1350 px · 4:5 portrait</figcaption></figure></>:<label>Upload 1080 × 1350 px artwork<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setPoster(e.target.files?.[0]||null)}/></label>}
 <label>Advertising duration<select className={styles.field} value={days} onChange={e=>setDays(Number(e.target.value))}>{Array.from({length:30},(_,i)=>i+1).map(n=><option key={n} value={n}>{n} {n===1?"day":"days"}</option>)}</select></label><div className={styles.total}><span>Advertising total</span><strong>R{days*20}</strong></div>
 <label className={styles.check}><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I own or have permission to use the artwork. I agree to the R{days*20} quote and understand publication starts only after approval and confirmed payment.</label>
 {error&&<p role="alert" className={styles.error}>{error}</p>}{notice&&<p role="status">{notice}</p>}<button className={styles.gold} disabled={!consent||busy||!slogan.trim()} type="button" onClick={()=>void submit()}>{busy?"Submitting…":"Request advertising"}</button></section>
 <section className={styles.box}><h2>Advertising activity</h2>{ads.length?ads.map(a=><article className={styles.record} key={a.id}><div><strong>R{a.amount_cents/100} · {a.days} days</strong><p>{a.status.replaceAll("_"," ")} · {a.reference}</p>{a.ends_at&&<p>Ends {new Date(a.ends_at).toLocaleDateString("en-ZA")}</p>}{a.reason&&<p>{a.reason}</p>}</div>{a.status==="awaiting_payment"&&<a href="/support/cases" className={styles.outline}>Payment assistance</a>}</article>):<p>No advertisements yet.</p>}</section></div>
}
