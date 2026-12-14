// Separate authorized relay. Email is never sent from the browser or from an admin-supplied address.
import {hostPromotionTemplate} from "./template.js";
import {admin,safeEqual,SUPABASE_URL} from "../_shared/common.ts";
const MODE=Deno.env.get("HOST_PROMOTION_EMAIL_MODE")??"";
const SECRET=Deno.env.get("BOOKING_EMAIL_RELAY_SECRET")??"";
const ALLOWED=new Set((Deno.env.get("HOST_PROMOTION_EMAIL_ALLOWED_RECIPIENTS")??"").split(",").map(x=>x.toLowerCase().trim()).filter(Boolean));
const configured=MODE==="production"&&SUPABASE_URL==="https://eqzwolwhecotwiphmjrd.supabase.co"||MODE==="staging"&&SUPABASE_URL==="https://xzpujadspyhrtassekkd.supabase.co"&&ALLOWED.size>0;
const permits=(to:string)=>typeof to==="string"&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)&&(MODE==="production"||ALLOWED.has(to.toLowerCase()));
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
Deno.serve(async req=>{
  if(req.method!=="POST")return reply({error:"Method not allowed"},405);
  if(SECRET.length<32||!safeEqual(req.headers.get("x-booking-email-relay")??"",SECRET))return reply({error:"Unauthorized"},401);
  if(!configured)return reply({error:"Sender not configured"},503);
  try {
    const body=await req.json();
    if(body.action==="claim"){
      const {data,error}=await admin.rpc("claim_host_promotion_notifications",{p_channel:"email"});
      if(error)return reply({error:"Queue unavailable"},503);
      const jobs=[];
      for(const row of data??[]){
        if(!permits(row.recipient)){
          await admin.rpc("finish_host_promotion_notification",{p_id:row.id,p_token:row.token,p_outcome:"skipped",p_message_id:null});
          continue;
        }
        jobs.push({id:row.id,token:row.token,mail:{...hostPromotionTemplate(row.name,MODE),to:row.recipient}});
      }
      return reply({jobs});
    }
    if(!/^\d+$/.test(String(body.id))||! /^(?:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(String(body.token)))return reply({error:"Invalid claim"},400);
    const args={p_id:String(body.id),p_token:String(body.token)};
    if(body.action==="current"&&permits(body.email)){
      const {data,error}=await admin.rpc("host_promotion_notification_current",{...args,p_recipient:body.email});
      if(error)return reply({error:"Queue unavailable"},503);
      return reply({current:data===true});
    }
    if(body.action==="finish"&&["accepted","skipped","rejected","ambiguous","unconfigured"].includes(body.outcome)){
      const {data,error}=await admin.rpc("finish_host_promotion_notification",{...args,p_outcome:body.outcome,p_message_id:null});
      if(error)return reply({error:"Queue unavailable"},503);
      return reply({finished:data===true});
    }
    return reply({error:"Invalid action"},400);
  }catch{return reply({error:"Host email service unavailable"},503);}
});
