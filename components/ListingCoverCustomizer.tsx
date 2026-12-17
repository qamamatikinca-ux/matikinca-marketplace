"use client";

import {useEffect,useRef,useState} from "react";
import {getLoadLinkIntelligence} from "@/lib/loadlinkIntelligence";
import { InformationIcon } from "@/components/ListingMediaRecommendation";

const SKINS=["#f1c4a4","#ce9870","#a86a47","#75462f","#503226"] as const;
const HAIR=["Short","Curly","Shaved"] as const;
const CLOTHES=["Work shirt","Reflective vest","Polo"] as const;
type Kind="job"|"contract"|"equipment";
const activePro=(x:Awaited<ReturnType<typeof getLoadLinkIntelligence>>)=>x.authenticated&&x.account_status==="active"&&x.plan==="pro"&&["active","trialing","grace_period"].includes(x.plan_state);
// Remove only nearly uniform, edge-connected background pixels, keeping enclosed logo details.
function clearLogoBackground(image:HTMLImageElement){const c=document.createElement("canvas");const scale=Math.min(1,512/Math.max(image.naturalWidth,image.naturalHeight));c.width=Math.max(1,Math.round(image.naturalWidth*scale));c.height=Math.max(1,Math.round(image.naturalHeight*scale));const ctx=c.getContext("2d");if(!ctx)return image;ctx.drawImage(image,0,0,c.width,c.height);const pixels=ctx.getImageData(0,0,c.width,c.height),d=pixels.data,w=c.width,h=c.height,n=w*h;const corners=[0,w-1,(h-1)*w,n-1];const base=corners.map(i=>[d[i*4],d[i*4+1],d[i*4+2],d[i*4+3]]).find(a=>a[3]>240&&corners.filter(i=>Math.max(...a.slice(0,3).map((v,j)=>Math.abs(v-d[i*4+j])))<28).length>=3);if(!base)return c;const seen=new Uint8Array(n),queue=new Int32Array(n);let head=0,tail=0;function add(i:number){if(seen[i])return;seen[i]=1;const j=i*4;if(d[j+3]<10||Math.max(Math.abs(d[j]-base![0]),Math.abs(d[j+1]-base![1]),Math.abs(d[j+2]-base![2]))<28)queue[tail++]=i;}for(let x=0;x<w;x++){add(x);add((h-1)*w+x)}for(let y=0;y<h;y++){add(y*w);add(y*w+w-1)}while(head<tail){const i=queue[head++];d[i*4+3]=0;const x=i%w;if(x>0)add(i-1);if(x<w-1)add(i+1);if(i>=w)add(i-w);if(i<n-w)add(i+w)}ctx.putImageData(pixels,0,0);return c;}
function imageFrom(src:string):Promise<HTMLImageElement>{return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error("The cover image could not load."));img.src=src;});}
function round(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number,color:string){ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
function ellipse(ctx:CanvasRenderingContext2D,x:number,y:number,rx:number,ry:number,color:string){ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();}
export default function ListingCoverCustomizer({kind,details,disabled,onApply}:{kind:Kind;details:{title:string;location:string;vehicle:string;rate:string;timing:string;poster:string};disabled?:boolean;onApply:(file:File)=>Promise<void>|void}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const {title,location,vehicle,rate,timing,poster}=details;
 const [skin,setSkin]=useState(2),[hair,setHair]=useState(0),[clothes,setClothes]=useState(1),[open,setOpen]=useState(false),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [pro,setPro]=useState(false),[logoFile,setLogoFile]=useState<File|null>(null),[removeBackground,setRemoveBackground]=useState(true);
 useEffect(()=>{if(!open)return;let active=true;void getLoadLinkIntelligence().then(x=>{if(active)setPro(activePro(x))}).catch(()=>{if(active)setPro(false)});return()=>{active=false}},[open]);
 useEffect(()=>{
  if(!open)return;let active=true;setReady(false);
  const render=async()=>{let logo:HTMLImageElement|HTMLCanvasElement=clearLogoBackground(await imageFrom("/images/loadlink-logo-light.png"));if(pro&&logoFile){const url=URL.createObjectURL(logoFile);try{const original=await imageFrom(url);logo=removeBackground?clearLogoBackground(original):original;}finally{URL.revokeObjectURL(url)}}if(!active)return;const c=canvas.current?.getContext("2d");if(!c)return;
  const s=SKINS[skin];c.clearRect(0,0,1200,675);c.fillStyle="#f5f0e7";c.fillRect(0,0,1200,675);
  ellipse(c,940,310,275,275,"#e8decd");ellipse(c,905,610,248,29,"#d7cbb8");
  const shirt=clothes===1?"#e1a623":clothes===2?"#637c77":"#344c59";
  round(c,752,354,222,251,64,shirt);round(c,824,322,72,72,25,s);ellipse(c,859,260,82,91,s);ellipse(c,782,272,14,22,s);ellipse(c,936,272,14,22,s);
  if(hair===0){ellipse(c,859,198,79,40,"#242120");round(c,781,199,18,45,8,"#242120");}
  if(hair===1){for(let i=0;i<9;i++)ellipse(c,790+i*17,195-9*Math.sin(i*Math.PI/8),18,22,"#242120");}
  if(hair===2)ellipse(c,859,195,72,22,s);
  ellipse(c,834,262,5,6,"#29221d");ellipse(c,887,262,5,6,"#29221d");c.strokeStyle="#62422e";c.lineWidth=3;c.beginPath();c.arc(862,284,15,.2,Math.PI-.2);c.stroke();
  if(clothes===1){round(c,778,395,29,167,4,"#ece8db");round(c,921,395,29,167,4,"#ece8db");round(c,766,508,193,24,4,"#ece8db");}
  if(clothes===2){c.fillStyle="#344b47";c.beginPath();c.moveTo(814,365);c.lineTo(859,409);c.lineTo(902,365);c.fill();}
  const lw=logo instanceof HTMLCanvasElement?logo.width:logo.naturalWidth,lh=logo instanceof HTMLCanvasElement?logo.height:logo.naturalHeight;const scale=Math.min(245/lw,76/lh);c.drawImage(logo,213.5-lw*scale/2,108-lh*scale/2,lw*scale,lh*scale);
  const fitted=(value:string,max:number,size:number,weight="normal")=>{const text=value.trim();let n=size;c.font=weight+" "+n+"px Arial";while(c.measureText(text).width>max&&n>24){n-=2;c.font=weight+" "+n+"px Arial";}let out=text;while(c.measureText(out).width>max&&out.length>1)out=out.slice(0,-1);return out===text?out:out.slice(0,-1)+"…";};
  c.fillStyle="#956800";c.font="bold 25px Arial";c.fillText(kind==="contract"?"CONTRACT":kind==="equipment"?"EQUIPMENT":"JOB OPPORTUNITY",70,205);
  c.fillStyle="#222c30";c.fillText(fitted(title||"Listing opportunity",620,54,"bold"),70,273);
  const rows=[["Location",location],["Required",vehicle],["Rate / terms",rate],["Timing",timing],["Posted by",poster]].filter(([,value])=>value.trim());
  rows.forEach(([label,value],i)=>{const y=330+i*62;c.fillStyle="#6a6257";c.font="bold 20px Arial";c.fillText(label.toUpperCase(),70,y);c.fillStyle="#222c30";c.fillText(fitted(value,635,30,"bold"),70,y+32);});
  round(c,70,645,100,7,3,"#e5a928");setReady(true);};
  void render().catch(()=>{if(active)setError("The illustration could not load. Reopen the editor to retry, or upload a real photo.")});return()=>{active=false};
 },[open,skin,hair,clothes,kind,pro,logoFile,removeBackground,title,location,vehicle,rate,timing,poster]);
 async function apply(){if(!ready||busy||disabled||!canvas.current)return;setBusy(true);setError("");try{if(pro&&logoFile&&!activePro(await getLoadLinkIntelligence()))throw Error("An active Pro plan is required to use a business logo.");const blob=await new Promise<Blob|null>(resolve=>canvas.current?.toBlob(resolve,"image/png"));if(!blob)throw Error("The cover could not be saved.");await onApply(new File([blob],"loadlink-illustration.png",{type:"image/png"}));setOpen(false);}catch(e){setError(e instanceof Error?e.message:"The cover could not be saved.")}finally{setBusy(false)}}
 return <div className="rounded-xl border border-current/10 p-3">
 <button type="button" disabled={disabled||busy} onClick={()=>setOpen(v=>!v)} className="min-h-10 w-full text-left text-sm font-semibold">{open?"Close illustration editor":"Customise illustration"}</button>
 {open?<div className="grid gap-3"><canvas ref={canvas} width={1200} height={675} aria-label="Preview of your listing illustration" className="aspect-video w-full rounded-lg bg-[#f5f0e7]"/>
 <fieldset disabled={busy||disabled} className="grid gap-3"><legend className="sr-only">Character appearance</legend><div><p className="mb-2 text-xs font-semibold">Skin tone</p><div className="flex flex-wrap gap-2">{SKINS.map((color,i)=><button key={color} type="button" aria-label={"Skin tone "+(i+1)} aria-pressed={skin===i} onClick={()=>setSkin(i)} style={{backgroundColor:color}} className={"h-9 w-9 rounded-full border-2 "+(skin===i?"border-[#f6b800] ring-2 ring-current/30":"border-current/15")}/>)}</div></div>
 <label className="grid gap-1 text-xs font-semibold">Hair<select className="min-h-11 rounded-lg border border-current/20 bg-transparent px-2 text-inherit" value={hair} onChange={e=>setHair(Number(e.target.value))}>{HAIR.map((v,i)=><option key={v} value={i}>{v}</option>)}</select></label>
 <label className="grid gap-1 text-xs font-semibold">Clothing<select className="min-h-11 rounded-lg border border-current/20 bg-transparent px-2 text-inherit" value={clothes} onChange={e=>setClothes(Number(e.target.value))}>{CLOTHES.map((v,i)=><option key={v} value={i}>{v}</option>)}</select></label>{pro?<div className="grid gap-2 border-t border-current/10 pt-3"><label className="grid gap-1 text-xs font-semibold">Business logo (optional)<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(!file)return;if(!["image/png","image/jpeg","image/webp"].includes(file.type)||file.size>5*1024*1024){setError("Choose a PNG, JPEG or WebP logo under 5 MB.");return;}setError("");setLogoFile(file);}} className="w-full text-xs"/></label>{logoFile?<><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={removeBackground} onChange={e=>setRemoveBackground(e.target.checked)}/>Remove solid background</label><button type="button" onClick={()=>setLogoFile(null)} className="text-left text-xs underline">Use LoadLink logo instead</button></>:null}<p className="flex items-start gap-2 text-xs opacity-65"><InformationIcon/><span>Pro accounts can use their own logo. Background removal works best on plain, uniform backgrounds.</span></p></div>:<p className="flex items-start gap-2 text-xs opacity-65"><InformationIcon/><span>Pro accounts can replace the LoadLink logo with their own business logo.</span></p>}</fieldset>
 <button type="button" disabled={!ready||busy||disabled} onClick={()=>void apply()} className="min-h-11 rounded-xl bg-[#f6b800] px-3 text-sm font-semibold text-black disabled:opacity-45">{busy?"Saving…":"Use this illustration"}</button>
 <p className="text-xs opacity-65">Illustration only, not a photograph of the listed equipment or person.</p></div>:null}{error?<p role="alert" className="mt-2 text-xs">{error}</p>:null}</div>
}
