"use client";
// SMS verification is deliberately suspended. Never present a number as verified.
export default function ContactNumberVerification(_props:{phone:string;label?:string;onVerified?:()=>void}){return null;}
