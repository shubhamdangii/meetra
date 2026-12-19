import covers from "./carousel-covers.json";
const snapshots=covers as Record<string,Shot[]>;
import {getSupabase} from "./supabase";
import {eventAlbumPhotos,GOURANSH_LIVE_PLAN_REF,bhilwaraMeetupPhotos} from "./eventAlbums";
export type Shot={key:string;src:string;caption:string;day:string|null};
export async function cityPhotos(city:string,editor=false):Promise<Shot[]>{
  const db=getSupabase();
  if(!db || !city)return [];
  const {data,error}=await db.rpc("city_carousel_photos",{p_city:city,p_editor:editor});
  if(error)throw error;
  const photos:Shot[]=data??[];
  const cached=new Map(localShots(city).map(p=>[p.key,p]));
  return [...photos.map(p=>({...p,src:cached.get(p.key)?.src??p.src})),...localShots(city).filter(p=>p.key.startsWith("recap-"))];
}
export function localShots(city:string){
  const photos:Shot[]=[];
  if(city==="bhilwara"){
    const local=[...eventAlbumPhotos(GOURANSH_LIVE_PLAN_REF),...bhilwaraMeetupPhotos];
    local.forEach((src,i)=>photos.push({key:"recap-"+(i+1),src,caption:i<8?"Gouransh Is Live":"Bhilwara meetups",day:i<8?"2026-12-06":null}));
  }
  return [...(Object.hasOwn(snapshots,city)?snapshots[city]:[]),...photos];
}
export function selectShots(photos:Shot[],keys:string[]=[]){
  const picked=keys.flatMap(k=>photos.filter(p=>p.key===k));
  return picked.length?picked:photos.slice(0,5);
}
