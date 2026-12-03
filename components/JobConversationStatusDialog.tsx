"use client";
import Link from "next/link";
export default function JobConversationStatusDialog({listingId,listingTitle,listingKind="job",onExit}:{listingId:string;threadId:string;listingTitle:string;listingKind?:"job"|"contract";onExit:()=>void;onCompleted?:()=>void}){
 return <div role="dialog" aria-modal="true" aria-labelledby="job-closure-title" className="fixed inset-0 z-[2147483600] flex items-center justify-center overflow-y-auto bg-black/60 px-4 py-5">
  <section className="my-auto max-h-[86dvh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 text-black">
   <h2 id="job-closure-title" className="text-xl font-bold">Review {listingKind} completion</h2>
   <p className="mt-3 break-words text-sm font-semibold">{listingTitle}</p>
   <p className="mt-2 text-sm leading-6 text-black/70">Select who completed the work. Both parties must confirm before the listing is archived and History is updated.</p>
   <div className="mt-5 grid grid-cols-2 gap-2"><button type="button" onClick={onExit} className="min-h-12 rounded-xl border border-black/15 text-sm font-semibold">Still open</button><Link href={"/history/completion/"+listingId} onClick={onExit} className="flex min-h-12 items-center justify-center rounded-xl bg-[#f6b800] px-3 text-sm font-semibold text-black">Review completion</Link></div>
  </section>
 </div>;
}
