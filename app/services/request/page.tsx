import {Suspense} from "react";
import ServiceRequestForm from "./ServiceRequestForm";
export default function Page(){return <Suspense fallback={<main/>}><ServiceRequestForm/></Suspense>}
