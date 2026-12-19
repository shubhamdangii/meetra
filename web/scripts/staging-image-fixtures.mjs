// Isolated hosted image QA with public repository samples. No production storage access or DB writes.
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import {spawn} from "node:child_process";
import sharp from "sharp";
if(process.env.NEXT_PUBLIC_APP_ENV!=="staging"||process.env.NEXT_PUBLIC_BASE_PATH!=="/meetra-staging"||process.env.NEXT_PUBLIC_SUPABASE_URL!=="https://xzpujadspyhrtassekkd.supabase.co"||process.env.NEXT_PUBLIC_SITE_URL!=="https://shubhamdangii.github.io/meetra-staging")throw Error("Isolated staging only");
const temp=await fs.mkdtemp(path.join(os.tmpdir(),"stage-photo-fixture-"));
const srcs=["public/images/city-experiences/ahmedabad-heritage.webp","public/images/city-experiences/ahmedabad-street-food.webp","public/images/city-experiences/salsa-social.webp"];
const sources=await Promise.all(srcs.map(src=>sharp(src).resize(1500,1100,{fit:"cover"}).jpeg({quality:96}).toBuffer()));
let origin;
const prefix="/storage/v1/object/public/event-media/";
const server=http.createServer((req,res)=>{
 const p=new URL(req.url,origin).pathname;
 if(p.startsWith("/rest/v1/")){
  const data=p==="/rest/v1/event_type_images"?sources.map((_,i)=>({id:i+1,url:origin+prefix+"fixture-"+i+".jpg"})):[];
  res.setHeader("Content-Type","application/json");return res.end(JSON.stringify(data));
 }
 const m=p.match(/^\/storage\/v1\/object\/public\/event-media\/fixture-(\d+)\.jpg$/);
 if(m&&sources[Number(m[1])]){res.setHeader("Content-Type","image/jpeg");return res.end(sources[Number(m[1])]);}
 res.writeHead(404).end();
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));origin="http://127.0.0.1:"+server.address().port;
try{
 await fs.mkdir(path.join(temp,"src/lib"),{recursive:true});await fs.writeFile(path.join(temp,"src/lib/config.ts"),"");
 await new Promise((resolve,reject)=>{const c=spawn(process.execPath,[path.resolve("scripts/public-image-variants.mjs")],{cwd:temp,env:{...process.env,NEXT_PUBLIC_SUPABASE_URL:origin,NEXT_PUBLIC_SUPABASE_ANON_KEY:"fixture-only"},stdio:"inherit"});c.on("error",reject);c.on("exit",code=>code?reject(Error("Fixture generator "+code)):resolve());});
 const remote=JSON.parse(await fs.readFile("src/lib/public-image-variants.json","utf8"));
 const fixtures=JSON.parse(await fs.readFile(path.join(temp,"src/lib/public-image-variants.json"),"utf8"));
 const covers=JSON.parse(await fs.readFile("src/lib/carousel-covers.json","utf8"));
 await fs.mkdir("public/image-fixture",{recursive:true});
 await fs.cp(path.join(temp,"public/public-image-variants"),"public/public-image-variants",{recursive:true});
 const shots=[];
 for(let i=0;i<sources.length;i++){
  const name="fixture-"+i+".jpg",original=process.env.NEXT_PUBLIC_SITE_URL+"/image-fixture/"+name;
  const variants=fixtures[origin+prefix+name];if(!variants?.length)throw Error("Missing fixture derivatives "+name);
  remote[original]=variants;
  await fs.writeFile("public/image-fixture/"+name,sources[i]);
  shots.push({key:"recap-stage-"+i,src:original,caption:"Staging sample photo "+(i+1),day:"2026-12-06"});
 }
 // Staging data is independent; this fixture is deliberately labelled and never written to the database.
 covers.ahmedabad=[...shots,...(covers.ahmedabad??[])];
 await fs.writeFile("src/lib/public-image-variants.json",JSON.stringify(remote));
 await fs.writeFile("src/lib/carousel-covers.json",JSON.stringify(covers));
 console.log("STAGING fixture: 3 original JPGs, quality-gated WebP previews and city carousel entries");
}finally{await new Promise(r=>server.close(r));await fs.rm(temp,{recursive:true,force:true});}
