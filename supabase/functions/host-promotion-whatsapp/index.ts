import {admin, safeEqual, SUPABASE_URL} from "../_shared/common.ts";
import {senderMode,sendTemplate,type SendResult} from "../_shared/booking-whatsapp.ts";
const HOOK=Deno.env.get("WA_BOOKING_HOOK_SECRET")??"";
const ACCESS=Deno.env.get("WA_BOOKING_ACCESS_TOKEN")??"";
const PHONE=Deno.env.get("WA_BOOKING_PHONE_NUMBER_ID")??"";
const MODE=Deno.env.get("WA_BOOKING_MODE")??"";
const VERSION=Deno.env.get("WA_BOOKING_GRAPH_VERSION")??"";
const sender=senderMode(SUPABASE_URL,MODE,Deno.env.get("WA_BOOKING_ALLOWED_RECIPIENTS")??"");
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"no-store"}});
type Claim={id:string;token:string;recipient:string;name:string};
Deno.serve(async req=>{
  if(req.method!=="POST")return reply({error:"Method not allowed"},405);
  if(HOOK.length<32||!safeEqual(req.headers.get("X-Booking-WhatsApp-Secret")??"",HOOK))return reply({error:"Forbidden"},403);
  if(!sender.enabled||!ACCESS||!/^\d+$/.test(PHONE)||!/^v\d+\.\d+$/.test(VERSION))return reply({error:"Sender not configured"},503);
  const {data,error}=await admin.rpc("claim_host_promotion_notifications",{p_channel:"whatsapp"});
  if(error)return reply({error:"Queue unavailable"},503);
  let processed=0;
  for(const job of (data??[]) as Claim[]){
    let outcome:SendResult|{outcome:"unconfigured"|"skipped"}={outcome:"skipped"};
    if(sender.permits(job.recipient)){
      const eligible=await admin.rpc("host_promotion_notification_current",{p_id:job.id,p_token:job.token,p_recipient:job.recipient});
      outcome=eligible.error?{outcome:"unconfigured"}:eligible.data!==true?{outcome:"skipped"}:await sendTemplate({
        id:job.id,token:job.token,kind:"host_promoted",phone:job.recipient,title:job.name,event_date:"",reference:"",amount:null
      },MODE,VERSION,PHONE,ACCESS);
    }
    const finish=await admin.rpc("finish_host_promotion_notification",{p_id:job.id,p_token:job.token,p_outcome:outcome.outcome,p_message_id:"messageId" in outcome?outcome.messageId??null:null});
    if(finish.error)console.error("Host promotion WhatsApp finish failed");
    processed++;
  }
  return reply({processed});
});
