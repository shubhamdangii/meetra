// Staging has no diary rows. Copy only the approved public gallery files at build time.
// A missing or withdrawn photo must never be replaced with a different city's image.
import sharp from "sharp";
import fs from "node:fs/promises";
if(process.env.NEXT_PUBLIC_APP_ENV!=="staging" || process.env.NEXT_PUBLIC_BASE_PATH!=="/meetra-staging")throw Error("Staging only");
const albums={
  "delhi": [
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797267230578-r2md9.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797494507463-cea3u.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797267232597-61o2b.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797267236538-ub683.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797267239268-f9fbl.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797494475896-vf9ce.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797267205286-74448.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797494469876-sk5xv.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797494468219-dlj18.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797494463079-mqz82.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797494460510-mh4s7.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797494457639-7jzir.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797494451140-sbksz.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797494398067-lnvx1.jpg",
    "/storage/v1/object/public/event-media/diaries/x1132-delhi-20261213/1797494341280-1zre1.jpg"
  ],
  "ahmedabad": [
    "/storage/v1/object/public/event-media/diaries/x982-ahmedabad-20261204/1797154018113-pxl5e.jpg",
    "/storage/v1/object/public/event-media/diaries/x982-ahmedabad-20261204/1797154018879-mvxcp.jpg",
    "/storage/v1/object/public/event-media/diaries/x982-ahmedabad-20261204/1797154019365-penga.jpg",
    "/storage/v1/object/public/event-media/diaries/x982-ahmedabad-20261204/1797154019841-xkcn7.jpg",
    "/storage/v1/object/public/event-media/diaries/x982-ahmedabad-20261204/1797154020807-v88gl.jpg",
    "/storage/v1/object/public/event-media/diaries/x982-ahmedabad-20261204/1797154021284-sda4v.jpg",
    "/storage/v1/object/public/event-media/diaries/x982-ahmedabad-20261204/1797154021729-ic65y.jpg",
    "/storage/v1/object/public/event-media/diaries/x982-ahmedabad-20261204/1797154056411-8j5s9.jpg"
  ]
};
for(const [city,paths] of Object.entries(albums)){
 const folder="public/images/recaps/"+city;
 await fs.mkdir(folder,{recursive:true});
 let index=0;
 await Promise.all(Array.from({length:4},async()=>{
   while(index<paths.length){
    const n=index++,path=paths[n];
    if(!path.startsWith("/storage/v1/object/public/event-media/diaries/"))throw Error("Unexpected public media path");
    const r=await fetch("https://eqzwolwhecotwiphmjrd.supabase.co"+path,{redirect:"error",signal:AbortSignal.timeout(20000)});
    if(!r.ok||!r.headers.get("content-type")?.startsWith("image/"))throw Error(city+" image unavailable: "+r.status);
    await sharp(Buffer.from(await r.arrayBuffer())).rotate().resize({width:960,height:1200,fit:"inside",withoutEnlargement:true}).webp({quality:79}).toFile(folder+"/"+(n+1)+".webp");
   }
 }));
}
