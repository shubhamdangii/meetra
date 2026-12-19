import {chromium} from "@playwright/test";
import fs from "node:fs";
const prefix=process.env.QA_BASE_PATH==="/meetra-staging"?"/meetra-staging":"/meetra";
const root="http://localhost:3100"+prefix;
const browser=await chromium.launch(process.env.HOST_CHROMIUM_PATH ? {executablePath:process.env.HOST_CHROMIUM_PATH} : {});
try {
 console.log("AUDIT suites",fs.readdirSync("tests/audit").join(","));
 const allowed = ["events","saved","games","profile","login","host","guides","swipe","game","event","chat","ticket","host-profile","merch","partners","past","about","safety","play","santa","event-photos","hosts","notifications","privacy","terms"];
 const routes=allowed.filter(x=>fs.existsSync("out/"+x+"/index.html"));
 console.log("AUDIT routes",routes.join(","));
 const issues=new Map();
 for(const width of [360,1366,320,768]){
  const ctx=await browser.newContext({viewport:{width,height:760},serviceWorkers:"block"});
  await ctx.route("**/*",r=>r.request().url().startsWith(root+"/")?r.continue():r.abort());
  const queue=["",...routes.filter(x=>width===360||width===1366||"events saved games profile login host guides swipe".split(" ").includes(x))];
  await Promise.all([1,2,3].map(async()=>{
   const p=await ctx.newPage();
   let path;
   function report(key){const rows=issues.get(key)||[];rows.push(width+"/"+path);issues.set(key,rows)}
   p.on("pageerror",e=>report("error "+e.message.slice(0,85)));
   while((path=queue.shift())!==undefined){
    try{
     await p.goto(root+"/"+(path?path+"/":""),{waitUntil:"domcontentloaded",timeout:12000});
     await p.waitForTimeout(450);
     const data=await p.evaluate(prefix=>{
      const results=[];
      if(document.documentElement.scrollWidth>innerWidth+2)results.push("overflow "+document.documentElement.scrollWidth);
      if(!document.body.innerText.trim())results.push("blank");
      const links=[];
      for(const el of document.querySelectorAll("button,a[href],input,select,textarea,img")){
       const b=el.getBoundingClientRect();
       if(!b.width||!b.height||el.closest('[aria-hidden=true]')||getComputedStyle(el).visibility==='hidden')continue;
       const label=el.tagName+"."+String(el.className).slice(0,32);
       if(el.tagName==="IMG"){if(!el.hasAttribute("alt"))results.push("alt "+label);continue}
       if(el.tagName==="A"&&el.origin===location.origin&&el.pathname.startsWith(prefix+"/"))links.push(el.pathname);
       if(!(el.innerText?.trim()||(el.closest("details:not([open])")&&el.textContent?.trim())||el.ariaLabel||el.title||el.placeholder||el.labels?.length||el.querySelector("img[alt],svg title")||el.hasAttribute("aria-labelledby")))results.push("name "+label);
       if(b.height<24&&b.width<24)results.push("tiny "+label);
       if(el.clientWidth&&el.scrollWidth>el.clientWidth+4&&getComputedStyle(el).overflowX==="hidden")results.push("clip "+label);
      }
      return {results:[...new Set(results)],links:[...new Set(links)]};
     },prefix);
     for(const key of data.results)report(key);
     for(const link of data.links)if(!fs.existsSync("out"+decodeURIComponent(link.slice(prefix.length))))report("missing "+link);
    }catch(e){report("failed "+e.message.slice(0,70))}
   }
  }));
  await ctx.close();
 }
 for(const [key,rows] of issues)console.log("AUDIT",key,rows.length,rows.slice(0,5).join(","));
 console.log("AUDIT done");
}finally{await browser.close()}
