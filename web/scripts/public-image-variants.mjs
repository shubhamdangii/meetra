// Snapshot derivatives for publicly listed event/city photos. Original storage objects stay intact.
// Never enumerate storage, use admin credentials, copy avatars, or fetch signed/private URLs.
import fs from "node:fs/promises";
import path from "node:path";
import {createHash} from "node:crypto";
import sharp from "sharp";
const config = await fs.readFile("src/lib/config.ts","utf8");
const origin = process.env.NEXT_PUBLIC_SUPABASE_URL || config.match(/supabaseUrl: process[^"]+"([^"]+)"/)?.[1];
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || config.match(/supabaseAnonKey: process[^"]+"([^"]+)"/)?.[1];
const manifest = {}, stats = {eligible:0,optimized:0,originalBytes:0,smallestBytes:0,preview480Bytes:0,skipped:0,minPreviewPsnr:99};
const published = new Set();
const publicAlbums = new Set();
const scope = new URL(origin).origin;
async function list(resource,query) {
  const result=[];
  for(let offset=0;;offset+=500){
    const r=await fetch(origin+"/rest/v1/"+resource+"?"+query,{headers:{apikey:key,Range:offset+"-"+(offset+499)},redirect:"error",signal:AbortSignal.timeout(20000)});
    if(!r.ok)throw Error(resource+" HTTP "+r.status);
    const page=await r.json();if(!Array.isArray(page))throw Error("Unexpected catalogue response");
    result.push(...page);if(page.length<500)return result;
  }
}
function add(value){
  if(typeof value!=="string")return;
  try{
    const u=new URL(value);
    if(u.origin===scope&&!u.search&&!u.hash&&!u.username&&!u.password&&/^\/storage\/v1\/object\/public\/(event-media|host-media)\//.test(u.pathname))published.add(value);
  }catch{}
}
const root="public/public-image-variants";
// Remove derivatives from a previous build (including another project).
await fs.rm(root,{recursive:true,force:true});
await fs.mkdir(root,{recursive:true});
for(const [resource,query,field] of [
 ["event_type_images","select=id,url&order=id.asc","url"],
 ["cities","select=slug,image_url&is_live=eq.true&order=slug.asc","image_url"],
 ["custom_plans","select=id,image_url&status=eq.approved&deleted_at=is.null&order=id.asc","image_url"],
 ["rpc/photo_diaries","select=plan_ref,cover&order=plan_ref.asc","cover"],
 // event_photos are explicitly public under the existing photo diary RLS.
 ["event_photos","select=id,plan_ref,url&order=id.asc","url"],
]){
 try{for(const row of await list(resource,query)){
   if(resource==="rpc/photo_diaries")publicAlbums.add(row.plan_ref);
   if(resource==="event_photos"&&!publicAlbums.has(row.plan_ref))continue;
   add(row[field]);
 }}
 catch(e){console.warn("Public photo source unavailable:",resource,e.message);stats.skipped++;}
}
stats.eligible=published.size;
const pending=[...published].sort();
await Promise.all(Array.from({length:4},async()=>{
 while(pending.length){
  const source=pending.pop();
  try{
   const response=await fetch(source,{redirect:"error",signal:AbortSignal.timeout(30000)});
   if(!response.ok||!/^image\/(jpeg|png|webp)(;|$)/i.test(response.headers.get("content-type")||""))throw Error("unavailable");
   const raw=Buffer.from(await response.arrayBuffer());
   if(raw.length>25*1024*1024)throw Error("oversize");
   const m=await sharp(raw,{limitInputPixels:40_000_000}).metadata();
   if(!m.width||!m.height||(m.pages??1)>1)throw Error("unsupported");
   const actual=[5,6,7,8].includes(m.orientation)?m.height:m.width;
   const id=createHash("sha256").update(source).digest("hex").slice(0,32);
   const variants=[];
   for(const w of [...new Set([160,320,480,560,640,720,960].map(x=>Math.min(x,actual)))].sort((a,b)=>a-b)){
    const resized=await sharp(raw,{limitInputPixels:40_000_000}).autoOrient().resize({width:w,withoutEnlargement:true}).png().toBuffer();
    const normalize=bytes=>sharp(bytes).flatten({background:"#fff"}).removeAlpha().raw().toBuffer();
    const a=await normalize(resized);
    const encode=async quality=>{
     const bytes=await sharp(resized).webp({quality,alphaQuality:100,effort:5}).toBuffer();
     const b=await normalize(bytes);
     if(a.length!==b.length)return {bytes,score:0};
     let error=0;for(let i=0;i<a.length;i++)error+=(a[i]-b[i])**2;
     return {bytes,score:error?10*Math.log10(255**2*a.length/error):99};
    };
    // Mid-size carousel previews can use a smaller encode only when it still
    // clears a stricter quality floor. Otherwise keep the existing quality.
    let candidate=w>=480&&w<=720?await encode(68):null;
    if(!candidate||candidate.score<30.5)candidate=await encode(76);
    const {bytes:jpeg,score}=candidate;
    if(jpeg.length>=raw.length||score<30)continue;
    stats.minPreviewPsnr=Math.min(stats.minPreviewPsnr,score);
    const name=id+"-"+w+".webp";
    await fs.writeFile(path.join(root,name),jpeg);
    variants.push([w,name,jpeg.length]);
   }
   stats.originalBytes+=raw.length;
   if(variants.length){
    manifest[source]=variants.map(([w,name])=>[w,name]);
    stats.optimized++;stats.smallestBytes+=variants[0][2];stats.preview480Bytes+=(variants.findLast(([w])=>w<=480)??variants[0])[2];
   }else{stats.smallestBytes+=raw.length;stats.preview480Bytes+=raw.length;}
  }catch{stats.skipped++;}
 }
}));
await fs.writeFile("src/lib/public-image-variants.json",JSON.stringify(Object.fromEntries(Object.entries(manifest).sort(([a],[b])=>a.localeCompare(b)))));
console.log("Public image derivatives:",JSON.stringify(stats));
