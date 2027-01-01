"use client";
import {useEffect,useRef,useState} from "react";
import {artworkUrl,serviceAction,uploadServiceFile,type Ad} from "@/lib/serviceEcosystem";
import {categoryLabel,type ServiceProfile} from "@/lib/serviceProviders";
import styles from "@/app/services/services.module.css";
async function loadImg(src:string){return new Promise<HTMLImageElement>((resolve,reject)=>{const i=new Image();i.crossOrigin="anonymous";i.onload=()=>resolve(i);i.onerror=reject;i.src=src;});}
function fit(ctx:CanvasRenderingContext2D,txt:string,x:number,y:number,w:number,size:number,color:string,weight=700){
 ctx.fillStyle=color;ctx.font=weight+" "+size+"px Arial";
 while(ctx.measureText(txt).width>w&&size>24){size-=2;ctx.font=weight+" "+size+"px Arial";}
 ctx.fillText(txt,x,y);
}
function wrap(ctx:CanvasRenderingContext2D,txt:string,x:number,y:number,w:number,size:number,line:number,color:string,max:number,weight=700){ctx.font=weight+" "+size+"px Arial";ctx.fillStyle=color;const rows:string[]=[];let row="";for(const word of txt.split(/\s+/)){const test=row?row+" "+word:word;if(ctx.measureText(test).width>w&&row){rows.push(row);row=word;}else row=test;}if(row)rows.push(row);rows.slice(0,max).forEach((t,i)=>ctx.fillText(t,x,y+i*line));return rows.length;}
export async function drawServicePoster(canvas:HTMLCanvasElement,details:{business:string;slogan:string;services:string;town:string;logo?:string;photo?:File}){
 canvas.width=1080;canvas.height=1350;const c=canvas.getContext("2d");if(!c)throw Error("Poster preview unavailable.");
 c.fillStyle="#f4f1e9";c.fillRect(0,0,1080,1350);
 c.fillStyle="#151515";c.fillRect(0,0,1080,136);c.fillStyle="#e9b436";c.fillRect(0,136,1080,10);
 fit(c,"LOADLINK  /  BUSINESS SERVICES",62,82,950,32,"#ffffff",700);
 c.fillStyle="#ffffff";c.fillRect(64,204,220,208);if(details.logo){try{const logo=await loadImg(details.logo);const scale=Math.min(190/logo.width,180/logo.height);c.drawImage(logo,174-logo.width*scale/2,308-logo.height*scale/2,logo.width*scale,logo.height*scale);}catch{fit(c,details.business.slice(0,2).toUpperCase(),90,330,175,70,"#111");}}
 else fit(c,details.business.slice(0,2).toUpperCase(),90,330,175,70,"#111");
 fit(c,details.business,316,284,695,65,"#151515");
 wrap(c,details.town,319,349,685,32,40,"#595854",2,500);
 c.fillStyle="#e6b63c";c.fillRect(64,456,128,8);
 wrap(c,details.slogan,64,558,952,90,96,"#141414",3,800);
 const photoTop=795,photoH=303;
 if(details.photo){const bm=await createImageBitmap(details.photo);const scale=Math.max(952/bm.width,photoH/bm.height);c.save();c.beginPath();c.rect(64,photoTop,952,photoH);c.clip();c.drawImage(bm,64+(952-bm.width*scale)/2,photoTop+(photoH-bm.height*scale)/2,bm.width*scale,bm.height*scale);c.restore();bm.close();}
 else{c.fillStyle="#1c1c1c";c.fillRect(64,photoTop,952,photoH);c.fillStyle="#e9b436";c.fillRect(64,photoTop,12,photoH);wrap(c,details.services,110,photoTop+90,858,50,65,"#fff",3,700);}
 c.fillStyle="#151515";c.fillRect(0,1158,1080,192);fit(c,"FIND US ON LOADLINK",64,1230,900,42,"#e9b436");fit(c,"Sponsored business  •  Connect in LoadLink Messages",64,1296,952,26,"#fff",500);
}
export default function ServiceArtwork({uid,profile,logo,ads,refresh}:{uid:string;profile:ServiceProfile;logo?:string;ads:Ad[];refresh:()=>void}){
 const [days,setDays]=useState(7),[slogan,setSlogan]=useState("Keep your fleet moving."),[mode,setMode]=useState<"create"|"upload">("create"),[photo,setPhoto]=useState<File|null>(null),[poster,setPoster]=useState<File|null>(null),[consent,setConsent]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const canvas=useRef<HTMLCanvasElement>(null),request=useRef(crypto.randomUUID()),lock=useRef(false);
 useEffect(()=>{if(mode==="create"&&canvas.current)void drawServicePoster(canvas.current,{business:profile.business,slogan,services:profile.categories.map(categoryLabel).join(" · "),town:profile.city+", "+profile.province,logo:artworkUrl(logo),photo:photo||undefined}).catch(()=>setError("Could not render the photo. Choose another image."));},[mode,profile,slogan,logo,photo]);
 async function submit(){if(lock.current||!consent)return;lock.current=true;setBusy(true);setError("");try{
 let file=poster;if(mode==="create"){if(!canvas.current)throw Error("Create your poster first.");await drawServicePoster(canvas.current,{business:profile.business,slogan,services:profile.categories.map(categoryLabel).join(" · "),town:profile.city+", "+profile.province,logo:artworkUrl(logo),photo:photo||undefined});const blob=await new Promise<Blob|null>(r=>canvas.current?.toBlob(r,"image/png"));if(!blob)throw Error("Poster could not be exported.");file=new File([blob],"LoadLink-poster.png",{type:"image/png"});}
 if(!file)throw Error("Choose your poster.");const bitmap=await createImageBitmap(file);const valid=Math.abs(bitmap.width/bitmap.height-.8)<.025&&bitmap.width>=800;bitmap.close();if(!valid)throw Error("Use a 4:5 portrait poster, at least 800 × 1000 px (recommended 1080 × 1350).");
 const artwork=await uploadServiceFile(file,uid,"loadlink-service-artwork");
 const res=await serviceAction("ad_create",{request_key:request.current,days,artwork,slogan,consent:true});setNotice("Submitted. Reference "+res.reference+". No payment charged; we'll review the artwork first.");setConsent(false);request.current=crypto.randomUUID();refresh();
 }catch(e){setError(e instanceof Error?e.message:"Could not submit.");}finally{setBusy(false);lock.current=false;}}
 return <div className={styles.stack}><section className={styles.box}><h2>Advertise your services</h2><p>R20 per day. Sponsored placement in the service directory, with a link to your profile. All artwork and payments are reviewed before publication.</p>
 <div className={styles.switcher}><button type="button" aria-pressed={mode==="create"} onClick={()=>setMode("create")}>Design my poster</button><button type="button" aria-pressed={mode==="upload"} onClick={()=>setMode("upload")}>Upload my own</button></div>
 <label>Headline<input className={styles.field} maxLength={75} value={slogan} onChange={e=>setSlogan(e.target.value)}/></label>
 {mode==="create"?<><label>Real business photo (optional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setPhoto(e.target.files?.[0]||null)}/></label><canvas ref={canvas} className={styles.posterCanvas} aria-label="Your advertising poster preview"/><p className={styles.note}>1080 × 1350 px · 4:5 portrait. Your business logo is used if supplied.</p></>:<label>Upload 1080 × 1350 px artwork<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>setPoster(e.target.files?.[0]||null)}/></label>}
 <label>Days<select className={styles.field} value={days} onChange={e=>setDays(Number(e.target.value))}>{Array.from({length:30},(_,i)=>i+1).map(n=><option key={n} value={n}>{n} {n===1?"day":"days"}</option>)}</select></label><div className={styles.total}><span>Advertising total</span><strong>R{days*20}</strong></div>
 <label className={styles.check}><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/> I own or have permission to use the artwork. I agree to the R{days*20} quote and understand publication starts only after approval and confirmed payment.</label>
 {error&&<p role="alert" className={styles.error}>{error}</p>}{notice&&<p role="status">{notice}</p>}<button className={styles.gold} disabled={!consent||busy||!slogan.trim()} type="button" onClick={()=>void submit()}>{busy?"Submitting…":"Request advertising"}</button></section>
 <section className={styles.box}><h2>Advertising activity</h2>{ads.length?ads.map(a=><article className={styles.record} key={a.id}><div><strong>R{a.amount_cents/100} · {a.days} days</strong><p>{a.status.replaceAll("_"," ")} · {a.reference}</p>{a.ends_at&&<p>Ends {new Date(a.ends_at).toLocaleDateString("en-ZA")}</p>}{a.reason&&<p>{a.reason}</p>}</div>{a.status==="awaiting_payment"&&<a href="/support/cases" className={styles.outline}>Payment assistance</a>}</article>):<p>No advertisements yet.</p>}</section></div>
}
