// Dedicated, existing-authorized-relay-only endpoint. No mail data from the frontend.
import {subadminWelcomeTemplate} from "./template.js";
import {admin,safeEqual,SUPABASE_URL} from "../_shared/common.ts";
const MODE=Deno.env.get("SUBADMIN_WELCOME_EMAIL_MODE")??"";
const SECRET=Deno.env.get("BOOKING_EMAIL_RELAY_SECRET")??"";
const ALLOWED=new Set((Deno.env.get("SUBADMIN_WELCOME_EMAIL_ALLOWED_RECIPIENTS")??"").split(",").map(x=>x.toLowerCase().trim()).filter(Boolean));
const configured=(MODE==="production"&&SUPABASE_URL==="https://eqzwolwhecotwiphmjrd.supabase.co")||
  (MODE==="staging"&&SUPABASE_URL==="https://xzpujadspyhrtassekkd.supabase.co"&&ALLOWED.size>0);
const permits=(to:unknown):to is string=>typeof to==="string"&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)&&!to.endsWith("@wa.meetra.invalid")&&
  (MODE==="production"||ALLOWED.has(to.toLowerCase()));
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
Deno.serve(async req=>{
  if(req.method!=="POST")return reply({error:"Method not allowed"},405);
  if(SECRET.length<32||!safeEqual(req.headers.get("x-booking-email-relay")??"",SECRET))return reply({error:"Unauthorized"},401);
  if(!configured)return reply({error:"Sender not configured"},503);
  try {
    const body=await req.json();
    if(body.action==="claim"){
      const {data,error}=await admin.rpc("claim_subadmin_welcome_emails");
      if(error)return reply({error:"Queue unavailable"},503);
      const jobs=[];
      for(const row of data??[]){
        if(!permits(row.recipient)){
          await admin.rpc("finish_subadmin_welcome_email",{p_id:row.id,p_token:row.token,p_outcome:"skipped"});
          continue;
        }
        jobs.push({id:row.id,token:row.token,mail:{...subadminWelcomeTemplate(row.kind,row.city,MODE),to:row.recipient}});
      }
      return reply({jobs});
    }
    if(!/^\d+$/.test(String(body.id))||! /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(String(body.token)))return reply({error:"Invalid claim"},400);
    const args={p_id:String(body.id),p_token:String(body.token)};
    if(body.action==="current"&&permits(body.email)){
      const {data,error}=await admin.rpc("subadmin_welcome_email_current",{...args,p_recipient:body.email});
      if(error)return reply({error:"Queue unavailable"},503);
      return reply({current:data===true});
    }
    if(body.action==="finish"&&["accepted","skipped","rejected","ambiguous","unconfigured"].includes(body.outcome)){
      const {data,error}=await admin.rpc("finish_subadmin_welcome_email",{...args,p_outcome:body.outcome});
      if(error)return reply({error:"Queue unavailable"},503);
      return reply({finished:data===true});
    }
    return reply({error:"Invalid action"},400);
  }catch{return reply({error:"Sub Admin welcome email service unavailable"},503);}
});
