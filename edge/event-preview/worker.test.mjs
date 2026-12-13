import test from "node:test";
import assert from "node:assert/strict";
import {buildPreview,cover,metaHtml,loadPreview,handle} from "./worker.mjs";
const id="x1132-delhi-20261213";
const row={plan_ref:id,title:"Jibhi & Shoja Mountain Escape | 3D/2N",city_slug:"delhi",starts_at:"2026-12-13T15:30:00Z",price:0,price_type:"free",blurb:"Trip expenses separately",image_url:"/images/trips/jibhi.webp",event_type:"Sunrise Trek",status:"approved",is_active:true,deleted_at:null,cancel_reason:null};
const city={slug:"delhi",name:"Delhi",is_live:true};
test("correct event, date in India, free booking not free trip",()=>{
 const p=buildPreview(row,city,id); assert.match(p.title,/Jibhi & Shoja/);assert.match(p.description,/13 Dec,? 2026/);assert.match(p.description,/9:00 pm/i);assert.match(p.description,/Free booking · extras may apply/);assert.match(p.description,/Trip expenses separately/);assert.equal(p.url,"https://minglos.in/event/?id="+id);assert.equal(p.image,"https://minglos.in/images/trips/jibhi.webp");
});
test("paid event amount",()=>assert.match(buildPreview({...row,price:499,price_type:"reservation"},city,id).description,/₹499 booking fee/));
test("private, cancelled, QA, inactive, mismatched and unpublished cities excluded",()=>{
 for(const overrides of [{status:"pending"},{is_active:false},{deleted_at:"2026-12-01"},{cancel_reason:"cancelled"},{title:"QA Test only"},{plan_ref:"other"}])assert.equal(buildPreview({...row,...overrides},city,id),null);
 assert.equal(buildPreview(row,{...city,is_live:false},id),null);
});
test("injection escaped, disallowed images fallback, absolute URL",()=>{
 const html=metaHtml(buildPreview({...row,title:'"><script>alert(1)</script>'},city,id));assert.ok(!html.includes("<script>"));assert.match(html,/&quot;&gt;&lt;script&gt;/);
 assert.equal(cover({...row,image_url:"//evil.example/a"}),"https://minglos.in/images/events/Sunrise%20Trek/cover.webp");
});
test("anon database query restricts public rows and uses no user credentials",async()=>{
 const queries=[];const p=await loadPreview(id,{SUPABASE_ANON_KEY:"anon"},async(u,o)=>{queries.push([u,o]);return Response.json([u.pathname.endsWith("custom_plans")?row:city]);});
 assert.ok(p);assert.equal(queries[0][0].searchParams.get("plan_ref"),"eq."+id);assert.equal(queries[0][0].searchParams.get("status"),"eq.approved");assert.equal(queries[0][1].headers.apikey,"anon");assert.equal(queries[1][0].searchParams.get("is_live"),"eq.true");
});
test("duplicate/missing events and invalid references",async()=>{
 assert.equal(await loadPreview(id,{SUPABASE_ANON_KEY:"anon"},async()=>Response.json([row,row])),null);
 assert.equal(await loadPreview("bad,or",{SUPABASE_ANON_KEY:"anon"},()=>{throw Error("must not fetch")}),null);
});
test("origin remains usable on database failure or unrelated route",async()=>{
 const f=async(x)=>{if(x instanceof Request)return new Response("original",{headers:{"content-type":"text/html"}});throw Error("offline");};
 const env={SUPABASE_ANON_KEY:"anon"};
 assert.equal(await (await handle(new Request("https://minglos.in/event/?id="+id),env,f,class {})).text(),"original");
 assert.equal(await (await handle(new Request("https://minglos.in/events/"),env,f,class {})).text(),"original");
});
test("valid preview rewrites only metadata and preserves origin body, headers, CSP", async()=>{
 const original='<html><head><meta property="og:title" content="generic"></head><body>booking UI</body></html>';
 let added="",removed=false;
 class Adapter {
   on(selector,handler){if(selector==="head")handler.element({prepend(t,opts){assert.equal(opts.html,true);added=t;}});else handler.element({remove(){removed=true;}});return this;}
   async transform(r){assert.equal(r.headers.get("cache-control"),"no-store");assert.equal(r.headers.get("etag"),null);assert.equal(r.headers.get("content-security-policy"),"default-src 'self'");const body=await r.text();return new Response(body.replace('<meta property="og:title" content="generic">',added),{headers:r.headers});}
 }
 const f=async x=>x instanceof Request?new Response(original,{headers:{"content-type":"text/html","etag":"generic","content-security-policy":"default-src 'self'"}}):Response.json([x.pathname.endsWith("custom_plans")?row:city]);
 const result=await handle(new Request("https://minglos.in/event/?id="+id),{SUPABASE_ANON_KEY:"anon"},f,Adapter);
 const html=await result.text();assert.ok(removed);assert.match(html,/Jibhi &amp; Shoja/);assert.match(html,/booking UI/);assert.equal((html.match(/property="og:title"/g)||[]).length,1);
});
