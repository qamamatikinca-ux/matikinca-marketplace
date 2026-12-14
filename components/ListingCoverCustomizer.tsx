"use client";

import {useEffect,useRef,useState} from "react";

const SKINS=["#f1c4a4","#ce9870","#a86a47","#75462f","#503226"] as const;
const HAIR=["Short","Curly","Shaved"] as const;
const CLOTHES=["Work shirt","Reflective vest","Polo"] as const;
type Kind="job"|"contract"|"equipment";
function imageFrom(src:string):Promise<HTMLImageElement>{return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error("The cover image could not load."));img.src=src;});}
function round(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number,color:string){ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(x,y,w,h,r);ctx.fill();}
function ellipse(ctx:CanvasRenderingContext2D,x:number,y:number,rx:number,ry:number,color:string){ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,Math.PI*2);ctx.fill();}
export default function ListingCoverCustomizer({kind,disabled,onApply}:{kind:Kind;disabled?:boolean;onApply:(file:File)=>Promise<void>|void}){
 const canvas=useRef<HTMLCanvasElement>(null);
 const [skin,setSkin]=useState(2),[hair,setHair]=useState(0),[clothes,setClothes]=useState(1),[open,setOpen]=useState(false),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 useEffect(()=>{
  if(!open)return;let active=true;setReady(false);
  const render=async()=>{const logo=await imageFrom("/images/loadlink-logo-light.png");if(!active)return;const c=canvas.current?.getContext("2d");if(!c)return;
  const s=SKINS[skin];c.clearRect(0,0,1200,675);c.fillStyle="#f5f0e7";c.fillRect(0,0,1200,675);
  ellipse(c,940,310,275,275,"#e8decd");ellipse(c,905,610,248,29,"#d7cbb8");
  round(c,610,335,490,170,14,"#303b40");round(c,960,375,140,130,12,"#53626a");round(c,980,389,94,60,8,"#cbdde0");round(c,635,353,300,127,6,"#e5a928");
  for(const x of [690,1025]){ellipse(c,x,513,44,44,"#24292b");ellipse(c,x,513,20,20,"#8c9699");}
  const shirt=clothes===1?"#e1a623":clothes===2?"#637c77":"#344c59";
  round(c,752,354,222,251,64,shirt);round(c,824,322,72,72,25,s);ellipse(c,859,260,82,91,s);ellipse(c,782,272,14,22,s);ellipse(c,936,272,14,22,s);
  if(hair===0){ellipse(c,859,198,79,40,"#242120");round(c,781,199,18,45,8,"#242120");}
  if(hair===1){for(let i=0;i<9;i++)ellipse(c,790+i*17,195-9*Math.sin(i*Math.PI/8),18,22,"#242120");}
  if(hair===2)ellipse(c,859,195,72,22,s);
  ellipse(c,834,262,5,6,"#29221d");ellipse(c,887,262,5,6,"#29221d");c.strokeStyle="#62422e";c.lineWidth=3;c.beginPath();c.arc(862,284,15,.2,Math.PI-.2);c.stroke();
  if(clothes===1){round(c,778,395,29,167,4,"#ece8db");round(c,921,395,29,167,4,"#ece8db");round(c,766,508,193,24,4,"#ece8db");}
  if(clothes===2){c.fillStyle="#344b47";c.beginPath();c.moveTo(814,365);c.lineTo(859,409);c.lineTo(902,365);c.fill();}
  round(c,66,57,295,102,18,"#ffffff");const scale=Math.min(245/logo.naturalWidth,76/logo.naturalHeight);c.drawImage(logo,213.5-logo.naturalWidth*scale/2,108-logo.naturalHeight*scale/2,logo.naturalWidth*scale,logo.naturalHeight*scale);
  c.fillStyle="#222c30";c.font="bold 62px Arial";c.fillText(kind==="contract"?"Transport":kind==="equipment"?"Equipment":"Transport",70,300);c.fillText(kind==="contract"?"contract":kind==="equipment"?"opportunity":"job",70,370);c.font="27px Arial";c.fillStyle="#596367";c.fillText("Listing illustration",72,435);round(c,72,462,105,8,4,"#e5a928");setReady(true);};
  void render().catch(()=>{if(active)setError("The illustration could not load. You can still use the standard cover.")});return()=>{active=false};
 },[open,skin,hair,clothes,kind]);
 async function apply(){if(!ready||busy||disabled||!canvas.current)return;setBusy(true);setError("");try{const blob=await new Promise<Blob|null>(resolve=>canvas.current?.toBlob(resolve,"image/png"));if(!blob)throw Error("The cover could not be saved.");await onApply(new File([blob],"loadlink-illustration.png",{type:"image/png"}));setOpen(false);}catch(e){setError(e instanceof Error?e.message:"The cover could not be saved.")}finally{setBusy(false)}}
 return <div className="rounded-xl border border-current/10 p-3">
 <button type="button" disabled={disabled||busy} onClick={()=>setOpen(v=>!v)} className="min-h-10 w-full text-left text-sm font-semibold">{open?"Close illustration editor":"Customise illustration"}</button>
 {open?<div className="grid gap-3"><canvas ref={canvas} width={1200} height={675} aria-label="Preview of your listing illustration" className="aspect-video w-full rounded-lg bg-[#f5f0e7]"/>
 <fieldset disabled={busy||disabled} className="grid gap-3"><legend className="sr-only">Character appearance</legend><div><p className="mb-2 text-xs font-semibold">Skin tone</p><div className="flex flex-wrap gap-2">{SKINS.map((color,i)=><button key={color} type="button" aria-label={"Skin tone "+(i+1)} aria-pressed={skin===i} onClick={()=>setSkin(i)} style={{backgroundColor:color}} className={"h-9 w-9 rounded-full border-2 "+(skin===i?"border-[#f6b800] ring-2 ring-current/30":"border-current/15")}/>)}</div></div>
 <label className="grid gap-1 text-xs font-semibold">Hair<select className="min-h-11 rounded-lg border border-current/20 bg-transparent px-2 text-inherit" value={hair} onChange={e=>setHair(Number(e.target.value))}>{HAIR.map((v,i)=><option key={v} value={i}>{v}</option>)}</select></label>
 <label className="grid gap-1 text-xs font-semibold">Clothing<select className="min-h-11 rounded-lg border border-current/20 bg-transparent px-2 text-inherit" value={clothes} onChange={e=>setClothes(Number(e.target.value))}>{CLOTHES.map((v,i)=><option key={v} value={i}>{v}</option>)}</select></label></fieldset>
 <button type="button" disabled={!ready||busy||disabled} onClick={()=>void apply()} className="min-h-11 rounded-xl bg-[#f6b800] px-3 text-sm font-semibold text-black disabled:opacity-45">{busy?"Saving…":"Use this illustration"}</button>
 <p className="text-xs opacity-65">Illustration only, not a photograph of the listed equipment or person.</p></div>:null}{error?<p role="alert" className="mt-2 text-xs">{error}</p>:null}</div>
}
