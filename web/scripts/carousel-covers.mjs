import sharp from "sharp";
import fs from "node:fs/promises";
import { readPublicBuildConfig } from "./public-build-config.mjs";
const { origin: url, key: apikey } = await readPublicBuildConfig();
async function rows(path){
 const res=await fetch(url+"/rest/v1/"+path,{headers:{apikey},redirect:"error",signal:AbortSignal.timeout(20000)});
 if(!res.ok)throw Error("Carousel query failed "+res.status);
 return res.json();
}
const covers={};
const folder="public/images/recaps";
await fs.mkdir(folder,{recursive:true});
const cities=await rows("cities?select=slug&is_live=eq.true");
for(const {slug} of cities){
 const photos=await rows("rpc/city_carousel_photos?p_city="+encodeURIComponent(slug));
 if(!photos.length)continue;
 covers[slug]=await Promise.all(photos.map(async p=>{
   if(!/^photo-\d+$/.test(p.key)||!p.src.startsWith(url+"/storage/v1/object/public/event-media/diaries/"))return p;
   try{
     const r=await fetch(p.src,{redirect:"error",signal:AbortSignal.timeout(18000)});
     if(!r.ok)return p;
     await sharp(Buffer.from(await r.arrayBuffer())).rotate().resize({width:960,height:1200,fit:"inside",withoutEnlargement:true}).webp({quality:78}).toFile(folder+"/"+p.key+".webp");
     return {...p,src:"/images/recaps/"+p.key+".webp"};
   }catch{return p}
 }));
}
await fs.writeFile("src/lib/carousel-covers.json",JSON.stringify(covers));
