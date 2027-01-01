import {Suspense} from "react";
import StartGuide from "./StartGuide";
export const metadata={title:"Getting started",robots:{index:false,follow:true}};
export default function Page(){return <Suspense fallback={<main className="ll-guide-loading">Opening your guide…</main>}><StartGuide/></Suspense>;}
