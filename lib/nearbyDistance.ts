// Distance estimates are intentionally based on public town centres, not street
// addresses or live vehicle tracking. The viewer's position is never needed here.
import { resolveSouthAfricanLocation, SOUTH_AFRICAN_PROVINCES } from "@/lib/southAfricaLocations";

export type GeoPoint={lat:number;lon:number};
export type PublicTown={name:string;province:string;query:string};
export function normaliseTown(value:string){
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
}
export function validPoint(value:unknown):value is GeoPoint {
  if(!value||typeof value!=="object")return false;
  const p=value as GeoPoint;
  return typeof p.lat==="number"&&typeof p.lon==="number"&&Number.isFinite(p.lat)&&Number.isFinite(p.lon)&&Math.abs(p.lat)<=90&&Math.abs(p.lon)<=180;
}
export function validSouthAfricanTownPoint(value:unknown):value is GeoPoint{
  return validPoint(value)&&value.lat>=-35&&value.lat<=-21&&value.lon>=16&&value.lon<=34;
}
export function approximateDevicePoint(point:GeoPoint):GeoPoint|null{
  if(!validPoint(point))return null;
  // One-time browser permission, then keep only an approximately 1 km grid cell.
  return {lat:Math.round(point.lat*100)/100,lon:Math.round(point.lon*100)/100};
}
export function publicTown(value:string|null|undefined):PublicTown|null{
  const raw=String(value||"").trim();
  if(!raw||raw.length>100||/[\d@/\\:]/.test(raw))return null;
  // Listing feeds may contain City, Province, or City — Province.
  const parts=raw.split(/\s*[,·]\s*|\s+[—–-]\s+/).map(x=>x.trim()).filter(Boolean);
  if(parts.length>3)return null;
  if(parts.length>1&&["south africa","rsa"].includes(normaliseTown(parts[parts.length-1])))parts.pop();
  // Some legacy rows repeat the province in the city and province fields.
  if(parts.length===3){
    const first=resolveSouthAfricanLocation(parts[1]);
    const second=resolveSouthAfricanLocation(parts[2]);
    if(first?.kind==="province"&&second?.kind==="province"&&first.province===second.province)parts.pop();
  }
  if(parts.length>2||!parts[0])return null;
  const name=parts[0];
  if(name.length<2||name.length>75||!/^[\p{L}\p{M}][\p{L}\p{M} .,'’\-]*$/u.test(name))return null;
  if(/\b(street|road|avenue|crescent|highway|lane|boulevard|drive|building|unit|flat|apartment)\b/i.test(name))return null;
  const known=resolveSouthAfricanLocation(name);
  if(known&&known.kind!=="place")return null;
  if(["south africa","nationwide","all south africa","unknown","not specified","on request"].includes(normaliseTown(name)))return null;
  const supplied=parts[1]?resolveSouthAfricanLocation(parts[1]):null;
  if(parts[1]&&supplied?.kind!=="province")return null;
  if(known?.province&&supplied?.province&&known.province!==supplied.province)return null;
  const province=supplied?.province||known?.province||"";
  const canonical=known?.name||name;
  return {name:canonical,province,query:[canonical,province].filter(Boolean).join(", ")};
}
export function townKey(place:string|null|undefined){
  const town=publicTown(place);return town?normaliseTown(town.query):"";
}
export function townCoordinateMatch<T extends {name:string;province:string;kind:string;lat:number;lon:number}>(town:PublicTown,rows:T[]):T|null{
  const canonical=normaliseTown(town.name);
  const candidates=rows.filter(row=>{
    if(row.kind!=="place"||!validSouthAfricanTownPoint(row))return false;
    if(!SOUTH_AFRICAN_PROVINCES.some(p=>p===row.province))return false;
    if(town.province&&row.province!==town.province)return false;
    const known=resolveSouthAfricanLocation(row.name);
    return normaliseTown(row.name)===canonical||(known?.kind==="place"&&normaliseTown(known.name)===canonical);
  });
  const provinces=new Set(candidates.map(row=>row.province));
  // An ambiguous identical locality name must not silently pick the wrong province.
  return provinces.size===1?candidates[0]||null:null;
}
export function straightLineKm(a:GeoPoint,b:GeoPoint):number{
  const rad=Math.PI/180;
  const dLat=(b.lat-a.lat)*rad,dLon=(b.lon-a.lon)*rad;
  const h=Math.sin(dLat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLon/2)**2;
  return 6371.0088*2*Math.asin(Math.sqrt(Math.max(0,Math.min(1,h))));
}
export function distanceLabel(km:number){
  return "≈ "+Math.max(1,Math.round(km)).toLocaleString("en-ZA")+" km";
}
export function nearestFirst<T>(rows:readonly T[],distance:(row:T)=>number|undefined):T[]{
  return rows.map((row,index)=>({row,index,km:distance(row)})).sort((a,b)=>{
    const x=a.km??Infinity,y=b.km??Infinity;
    return x===y?a.index-b.index:x<y?-1:1;
  }).map(entry=>entry.row);
}
export function listingTown(row:{city?:string|null;province?:string|null}){
  const town=publicTown(row.city);
  if(!town)return "";
  const province=row.province?resolveSouthAfricanLocation(row.province):null;
  if(town.province&&province?.kind==="province"&&town.province!==province.province)return "";
  return town.province?town.query:[town.name,province?.kind==="province"?province.province:""].filter(Boolean).join(", ");
}
export function resultTown(row:{location?:string|null;scope?:string}){
  // A dealership may publish a physical street address rather than a town.
  // Distances only use structured locality fields in the four marketplace categories.
  return !row.scope||["job","contract","asset","driver"].includes(row.scope)?row.location:null;
}
