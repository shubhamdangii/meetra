import {IS_STAGING} from "./config";
import {getSupabase} from "./supabase";
import {eventAlbumPhotos,GOURANSH_LIVE_PLAN_REF,bhilwaraMeetupPhotos} from "./eventAlbums";
export type Shot={key:string;src:string;caption:string;day:string|null};
export async function cityPhotos(city:string,editor=false):Promise<Shot[]>{
  const db=getSupabase();
  if(!db || !city)return [];
  const {data,error}=await db.rpc("city_carousel_photos",{p_city:city,p_editor:editor});
  if(error)throw error;
  const photos:Shot[]=data??[];
  return [...photos,...localShots(city)];
}
export function localShots(city:string){
  const photos:Shot[]=[];
  if(IS_STAGING && (city==="delhi"||city==="ahmedabad")){
    const delhi=city==="delhi";
    const order=delhi?[15,14,12,9,13,1,2,3,4,5,6,7,8,10,11]:[3,8,1,4,7,2,5,6];
    return order.map(i=>({
      key:"recap-"+i,
      src:(process.env.NEXT_PUBLIC_BASE_PATH??"")+"/images/recaps/"+city+"/"+i+".webp",
      caption:delhi?"Jibhi & Shoja Mountain Escape":"Board Games & Chai",
      day:delhi?"2026-12-13":"2026-12-04"
    }));
  }
  if(city==="bhilwara"){
    const local=[...eventAlbumPhotos(GOURANSH_LIVE_PLAN_REF),...bhilwaraMeetupPhotos];
    local.forEach((src,i)=>photos.push({key:"recap-"+(i+1),src,caption:i<8?"Gouransh Is Live":"Bhilwara meetups",day:i<8?"2026-12-06":null}));
  }
  return photos;
}
export function selectShots(photos:Shot[],keys:string[]=[]){
  const picked=keys.flatMap(k=>photos.filter(p=>p.key===k));
  return picked.length?picked:photos.slice(0,5);
}
