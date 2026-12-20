import covers from "./carousel-covers.json";
const snapshots=covers as Record<string,Shot[]>;
import {getSupabase} from "./supabase";
import {pastEventPhoto} from "./pastEventPhotos";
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

export type LandingShot = Shot & { city: string };

export async function publicDiaryCovers(): Promise<LandingShot[]> {
  const db = getSupabase();
  if (!db) return [];
  const { data, error } = await db.rpc("photo_diaries", { p_city: null });
  if (error) throw error;
  const diaries = (data ?? []) as { plan_ref: string; title: string; city_slug: string; starts_at: string; cover: string | null }[];
  return diaries.flatMap(diary => {
    const src = pastEventPhoto(diary.plan_ref, diary.cover);
    if (!src || !diary.title || !diary.city_slug || !diary.starts_at) return [];
    return [{ key: `diary-${diary.plan_ref}`, src, caption: diary.title, day: diary.starts_at, city: diary.city_slug }];
  });
}

// Reuse the locale formatter: constructing one per photo is expensive on mobile.
let eventDayFormatter: Intl.DateTimeFormat | undefined;
export function landingShots(selectedCity: string, liveCities: readonly string[], curated: LandingShot[], diaries: LandingShot[]) {
  const cities = [...new Set([selectedCity, ...(liveCities.length ? liveCities : Object.keys(snapshots)), ...diaries.map(shot => shot.city)])]
    .filter(city => city && city !== "all");
  const byCity = new Map(cities.map(city => [city, [] as LandingShot[]]));
  const seen = new Set<string>();
  const candidates = [...curated, ...cities.flatMap(city => localShots(city).map(shot => ({ ...shot, city }))), ...diaries];
  for (const shot of candidates) {
    const time = shot.day ? Date.parse(shot.day) : NaN;
    const day = Number.isFinite(time) ? (eventDayFormatter ??= new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" })).format(time) : "";
    const event = [shot.city, shot.caption.trim().toLowerCase(), day].join("|");
    if (seen.has(event)) continue;
    seen.add(event);
    byCity.get(shot.city)?.push(shot);
  }
  // Alternate cities before repeating a city, so its whole album never fills the first slides.
  const groups = [...byCity.values()];
  return Array.from({ length: Math.max(0, ...groups.map(group => group.length)) }, (_, index) =>
    groups.flatMap(group => group[index] ? [group[index]] : [])).flat();
}
