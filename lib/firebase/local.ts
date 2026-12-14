"use client";
const KEY="loadlink-firebase-device-v1";
export type SavedPush={userId:string;token:string};
export function savedPush():SavedPush|null{try{const x=JSON.parse(localStorage.getItem(KEY)||"null");return x&&typeof x.userId==="string"&&typeof x.token==="string"?x:null}catch{return null}}
export function setSavedPush(value:SavedPush|null){try{if(value)localStorage.setItem(KEY,JSON.stringify(value));else localStorage.removeItem(KEY)}catch{}}
