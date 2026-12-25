// Staging-only recovery candidate. No deployment or provider credentials are enabled here.
import { admin, safeEqual, SUPABASE_URL } from "../_shared/common.ts";
import { senderMode, sendTemplate, type Job } from "../_shared/booking-whatsapp.ts";

const HOOK_SECRET = Deno.env.get("WA_BOOKING_HOOK_SECRET") ?? "";
const ACCESS_TOKEN = Deno.env.get("WA_BOOKING_ACCESS_TOKEN") ?? "";
const PHONE_ID = Deno.env.get("WA_BOOKING_PHONE_NUMBER_ID") ?? "";
const MODE = Deno.env.get("WA_BOOKING_MODE") ?? "";
const GRAPH_VERSION = Deno.env.get("WA_BOOKING_GRAPH_VERSION") ?? "";
const sender = senderMode(SUPABASE_URL,MODE,Deno.env.get("WA_BOOKING_ALLOWED_RECIPIENTS") ?? "");
const respond = (body:unknown,status=200) => Response.json(body,{status});

Deno.serve(async req=>{
  // Even a misconfigured production deployment must fail closed.
  if (MODE !== "staging" || SUPABASE_URL !== "https://xzpujadspyhrtassekkd.supabase.co") return new Response("Unavailable", {status:503});
  if (req.method!=="POST") return respond({error:"Method not allowed"},405);
  if (HOOK_SECRET.length<32 || !safeEqual(req.headers.get("X-Booking-WhatsApp-Secret")??"",HOOK_SECRET)) return respond({error:"Forbidden"},403);
  if (!sender.enabled || !ACCESS_TOKEN || !/^\d+$/.test(PHONE_ID) || !/^v\d+\.\d+$/.test(GRAPH_VERSION)) return respond({error:"Sender not configured"},503);
  const {data,error}=await admin.rpc("claim_booking_whatsapp");
  if(error) return respond({error:"Queue unavailable"},503);
  let count=0;
  for(const job of (data??[]) as Job[]){
    let result: Awaited<ReturnType<typeof sendTemplate>> | {outcome:"skipped"|"unconfigured"};
    if(!sender.permits(job.phone)) result={outcome:"skipped"};
    else {
      const eligible=await admin.rpc("booking_whatsapp_can_send",{p_id:job.id,p_token:job.token});
      result=eligible.error?{outcome:"unconfigured"}:eligible.data!==true?{outcome:"skipped"}:await sendTemplate(job,MODE,GRAPH_VERSION,PHONE_ID,ACCESS_TOKEN);
    }
    if(MODE==="staging"){
      console.info("booking_whatsapp_send_result",JSON.stringify({
        outcome:result.outcome,
        ...("providerStatus" in result ? {providerStatus:result.providerStatus} : {}),
        ...("providerErrorCode" in result ? {providerErrorCode:result.providerErrorCode} : {}),
      }));
    }
    const saved=await admin.rpc("finish_booking_whatsapp",{p_id:job.id,p_token:job.token,p_outcome:result.outcome,p_message_id:"messageId" in result?result.messageId??null:null});
    if(saved.error) console.error("WhatsApp queue finish failed"); // no provider payload, token or phone
    count++;
  }
  return respond({processed:count});
});
