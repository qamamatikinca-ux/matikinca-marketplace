// Only fixed event categories and generated application chunk coordinates may leave LoadLink.
export const sources=["route-boundary","global-boundary","component-boundary","browser-error","browser-rejection","server-request","connection-test"] as const;
export type Source=typeof sources[number];
export type Frame={filename:string;lineno:number;colno:number;in_app:true};
export const kinds=["Error","TypeError","ReferenceError","RangeError","SyntaxError","URIError","EvalError","UnknownError"] as const;
export type Kind=typeof kinds[number];
const filePattern=/^(?:\/?_next\/static\/chunks\/|\/?\.next\/server\/chunks\/)(?:[a-zA-Z0-9_-]+\/){0,3}[a-zA-Z0-9_.-]+\.js$/;
export function cleanFrames(value:unknown):Frame[]{
 if(!Array.isArray(value))return [];
 return value.slice(0,12).flatMap(raw=>{
  if(!raw||typeof raw!=="object")return [];
  const f=raw as Record<string,unknown>;
  if(typeof f.filename!=="string"||f.filename.length>200||!filePattern.test(f.filename)||!Number.isSafeInteger(f.lineno)||!Number.isSafeInteger(f.colno)||Number(f.lineno)<1||Number(f.colno)<0||Number(f.lineno)>10000000||Number(f.colno)>10000000)return [];
  return [{filename:f.filename,lineno:Number(f.lineno),colno:Number(f.colno),in_app:true as const}];
 });
}
export function errorKind(error:unknown):Kind{
 const name=error instanceof Error?error.name:"UnknownError";
 return (kinds as readonly string[]).includes(name)?name as Kind:"UnknownError";
}
export function stackFrames(error:unknown):Frame[]{
 if(!(error instanceof Error)||typeof error.stack!=="string")return [];
 const frames=error.stack.slice(0,16000).split("\n").slice(1,30).flatMap(line=>{
  const m=line.match(/((?:\/_next\/static\/chunks\/|\.next\/server\/chunks\/)[a-zA-Z0-9_./-]+\.js):(\d+):(\d+)\)?\s*$/);
  return m?[{filename:m[1],lineno:Number(m[2]),colno:Number(m[3])}]:[];
 });
 return cleanFrames(frames).reverse();
}
export function browserFamily():string{
 if(typeof navigator==="undefined")return "unknown";
 const u=navigator.userAgent;
 return /Edg\//.test(u)?"Edge":/CriOS|Chrome\//.test(u)?"Chrome":/FxiOS|Firefox\//.test(u)?"Firefox":/Safari\//.test(u)?"Safari":"other";
}
export const browsers=["Edge","Chrome","Firefox","Safari","other","unknown"] as const;
