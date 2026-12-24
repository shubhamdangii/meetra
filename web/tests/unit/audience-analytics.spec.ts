import { test, expect } from "@playwright/test";
import { nextAudienceSession, isLikelyAnalyticsBot, recordAudienceActivity, syncAudienceDevice, resetAudiencePage, audienceOptedOut } from "../../src/lib/conversion-attribution";
import { audienceRows, requestViewRatio } from "../../src/lib/conversion-report";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const id=(n:number)=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
test("same session after short activity, and a new session after inactivity",()=>{
  const first=nextAudienceSession(null,1000,"google",()=>id(1));
  const active=nextAudienceSession(first,1000+29*60_000,"social",()=>id(2));
  expect(active).toEqual({id:id(1),at:1000+29*60_000,source:"google"});
  expect(nextAudienceSession(active,active.at+30*60_000,"social",()=>id(2))).toMatchObject({id:id(2),source:"social"});
  expect(nextAudienceSession({id:"bad",at:1000,source:"google"},1001,"whatsapp",()=>id(3)).id).toBe(id(3));
});
test("basic bot checks and honest ratios",()=>{
  expect(isLikelyAnalyticsBot("Googlebot")).toBe(true);
  expect(isLikelyAnalyticsBot("Mozilla/5.0",true)).toBe(true);
  expect(isLikelyAnalyticsBot("Mozilla/5.0 iPhone Safari")).toBe(false);
  expect(requestViewRatio(5,20)).toBe("25.0%");
  expect(requestViewRatio(5,0)).toBe("N/A");
  const row={city:"bhilwara",unique_visitors:5,visits:7,returning_visitors:2,page_views:9};
  expect(audienceRows([{...row,source:"all"},{...row,source:"social"}],"city")).toEqual([{...row,source:"all"}]);
});
test("browser collector deduplicates navigation, keeps identity, blocks team and opt-out",async()=>{
  const originals=new Map<string,PropertyDescriptor|undefined>();
  const set=(key:string,value:unknown)=>{originals.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});};
  const storage=()=>{const m=new Map<string,string>();return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>m.set(k,v),removeItem:(k:string)=>m.delete(k)};};
  const local=storage(), session=storage(), old=process.env.NEXT_PUBLIC_SITE_ANALYTICS_ENABLED;
  process.env.NEXT_PUBLIC_SITE_ANALYTICS_ENABLED="true";
  set("navigator",{userAgent:"Mozilla/5.0 Safari",webdriver:false});
  set("localStorage",local);set("sessionStorage",session);
  set("window",{});set("document",{visibilityState:"visible",referrer:"https://google.com"});
  const loc={search:""};set("location",loc);
  const hits:Record<string,unknown>[]=[];let internal=false;
  const client={rpc:async (fn:string,args:Record<string,unknown>)=>{
    if(fn==="sync_audience_device")return {data:internal,error:null};
    hits.push(args);return {data:true,error:null};
  }} as unknown as SupabaseClient;
  try{
    resetAudiencePage();
    recordAudienceActivity(client,null,"/","home","view");
    recordAudienceActivity(client,null,"/","home","view");
    await expect.poll(()=>hits.length).toBe(1);
    recordAudienceActivity(client,null,"/e/bhilwara/my-event/","event","view","my-event","bhilwara");
    recordAudienceActivity(client,null,"/e/bhilwara/my-event/","event","join","my-event","bhilwara");
    await expect.poll(()=>hits.length).toBe(3);
    expect(hits[1].p_visitor_id).toBe(hits[0].p_visitor_id);
    expect(hits[1].p_session_id).toBe(hits[0].p_session_id);
    expect(hits[1].p_city).toBe("bhilwara");
    internal=true;expect(await syncAudienceDevice(client,id(9))).toBe(true);
    expect(audienceOptedOut()).toBe(true);
    recordAudienceActivity(client,null,"/meetups/bhilwara/","explore","view");
    await new Promise(r=>setTimeout(r,150));expect(hits).toHaveLength(3);
  }finally{
    for(const [k,d] of originals)if(d)Object.defineProperty(globalThis,k,d);else Reflect.deleteProperty(globalThis,k);
    if(old===undefined)delete process.env.NEXT_PUBLIC_SITE_ANALYTICS_ENABLED;else process.env.NEXT_PUBLIC_SITE_ANALYTICS_ENABLED=old;
    resetAudiencePage();
  }
});

test("isolated database: dedup, city/source, admin/QA after logout, paid and creator",async()=>{
  test.setTimeout(90_000);
  test.skip(!process.env.PGLITE_MODULE,"Set PGLITE_MODULE to run isolated database regression");
  const {PGlite}=await import(process.env.PGLITE_MODULE!);
  const db=new PGlite();
  const sql=await readFile(resolve(process.cwd(),"../supabase/migrations/20261224150000_audience_event_analytics.sql"),"utf8");
  const q=(statement:string,args:unknown[]=[])=>db.query(statement,args);
  const user=(n:number)=>q("select set_config('test.uid',$1,false)",[n?id(n):""]);
  try{
    await db.exec(`create schema private;create schema auth;create schema cron;create role anon;create role authenticated;
      create function cron.schedule(text,text,text) returns int language sql as $$select 1$$;
      create table auth.users(id uuid primary key,email text);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
      create table public.users(id uuid primary key,auth_id uuid);
      create table public.main_admin_emails(email text);
      create table public.city_admins(user_id uuid);
      create table public.custom_plans(id bigint,plan_ref text,status text,deleted_at timestamptz,city_slug text,title text,starts_on date,price int,price_type text);
      create table public.plan_requests(id bigint,plan_ref text,user_id uuid,created_at timestamptz,status text,paid_at timestamptz,refund_status text,is_complimentary boolean,party_size int);
      create table private.conversion_requests(request_id bigint primary key,source text);
      create table private.conversion_signups(user_id uuid,day date,city text,source text);
      create function private.conversion_city(text) returns text language sql as $$select coalesce($1,'unknown')$$;
      create function private.conversion_source(text) returns text language sql as $$select coalesce($1,'direct_unknown')$$;
      create function private.is_admin() returns boolean language sql stable as $$select auth.uid()='${id(100)}'::uuid$$;
      create function private.door_eligible(r public.plan_requests) returns boolean language sql stable as $$select r.status in ('approved','attended') and r.refund_status is distinct from 'refunded' and (r.paid_at is not null or r.is_complimentary)$$;
      insert into auth.users values ('${id(1)}','member@example.invalid'),('${id(2)}','creator@example.invalid'),('${id(100)}','main@example.invalid'),('${id(101)}','city@example.invalid'),('${id(102)}','qa-isolated-fixture@minglos.in');
      insert into public.users select id,id from auth.users;
      insert into public.main_admin_emails values('main@example.invalid');
      insert into public.city_admins values ('${id(101)}');
      insert into public.custom_plans values(1,'event-one','approved',null,'bhilwara','Event One',current_date,999,'paid');
      insert into public.plan_requests values
        (1,'event-one','${id(1)}',now(),'approved',now(),null,false,2),
        (2,'event-one','${id(2)}',now(),'approved',null,null,true,1),
        (3,'event-one','${id(102)}',now(),'approved',now(),null,false,1),
        (4,'event-one','${id(1)}',now(),'cancelled',now(),'refunded',false,1),
        (5,'event-one','${id(2)}',now(),'pending',null,null,true,1);`);
    await db.exec(sql);
    const hit=async(h:number,v:number,s:number,route="event",ref:string|null="event-one",kind="view",source="social")=>(await q("select public.record_audience_hit($1,$2,$3,$4,$5,$6,$7,$8) ok",[id(h),id(v),id(s),"jaipur",source,route,ref,kind])).rows[0].ok;
    const report=async(period="30")=>(await q("select public.audience_report($1,null,null) report",[period])).rows[0].report;
    await user(0);
    expect(await hit(10,20,30)).toBe(true);
    expect(await hit(10,20,30)).toBe(true); // idempotent retry
    await hit(11,20,30); await hit(12,20,31); await hit(13,21,32,"home",null);await hit(14,20,31,"event","event-one","join");
    expect(await hit(15,20,30,"event","invalid")).toBe(false);
    await hit(16,20,31,"home",null,"view","google"); // same visitor, second city/source
    expect((await q("select has_table_privilege('anon','private.audience_hits','SELECT') ok")).rows[0].ok).toBe(false);
    expect((await q("select has_function_privilege('anon','public.audience_report(text,text,text)','EXECUTE') ok")).rows[0].ok).toBe(false);
    for(const [account,visitor] of [[100,90],[101,91],[102,92]]){
      await user(0);await hit(1000+visitor,visitor,visitor);
      await user(account);expect((await q("select public.sync_audience_device($1) excluded",[id(visitor)])).rows[0].excluded).toBe(true);
      expect(await hit(2000+visitor,visitor,visitor)).toBe(false);
      await user(0);expect(await hit(3000+visitor,visitor,visitor)).toBe(false);
    }
    await expect(report()).rejects.toThrow(/Main admin required/);
    await user(100);const data=await report("today");
    expect(data.totals).toEqual({unique_visitors:2,returning_visitors:1,visits:3,page_views:5});
    expect(data.events[0]).toMatchObject({event_ref:"event-one",city:"bhilwara",unique_visitors:1,page_views:3,joiners:1,requests:4,confirmed:2,paid:1,creators:1,confirmed_seats:3});
    expect(data.groups.find((g:{city:string;source:string})=>g.city==="bhilwara"&&g.source==="all")).toMatchObject({unique_visitors:1,visits:2});
    expect((await report("yesterday")).totals.unique_visitors).toBe(0);
    const google=(await q("select public.audience_report('today',null,'google') report")).rows[0].report;
    expect(google.totals).toEqual({unique_visitors:1,returning_visitors:0,visits:1,page_views:1});
  }finally{await db.close();}
});
