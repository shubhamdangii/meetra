// This callback is separate from legacy, disabled WhatsApp login.
import { admin, safeEqual, SUPABASE_URL } from "../_shared/common.ts";
import { optInCode,isStop,senderMode,validMetaSignature } from "../_shared/booking-whatsapp.ts";

const VERIFY = Deno.env.get("WA_BOOKING_VERIFY_TOKEN") ?? "";
const SECRET = Deno.env.get("WA_BOOKING_APP_SECRET") ?? "";
const PHONE_ID = Deno.env.get("WA_BOOKING_PHONE_NUMBER_ID") ?? "";
const sender = senderMode(SUPABASE_URL,Deno.env.get("WA_BOOKING_MODE")??"",Deno.env.get("WA_BOOKING_ALLOWED_RECIPIENTS")??"");

Deno.serve(async req=>{
  const url=new URL(req.url);
  if(req.method==="GET"){
    const valid=VERIFY.length>=32 && url.searchParams.get("hub.mode")==="subscribe" && safeEqual(url.searchParams.get("hub.verify_token")??"",VERIFY);
    return valid?new Response(url.searchParams.get("hub.challenge")??"",{status:200}):new Response("Forbidden",{status:403});
  }
  if(req.method!=="POST") return new Response("Method not allowed",{status:405});
  if(!SECRET || !PHONE_ID || !sender.enabled) return new Response("Unavailable",{status:503});
  const raw=await req.text();
  const signature=req.headers.get("X-Hub-Signature-256")??"";
  if(!await validMetaSignature(SECRET,raw,signature)) return new Response("Forbidden",{status:403});
  let payload;
  try { payload=JSON.parse(raw); } catch { return new Response("Bad payload",{status:400}); }
  if(payload?.object!=="whatsapp_business_account") return new Response("ok");
  let retry=false;
  for(const entry of payload.entry??[]){
    for(const change of entry.changes??[]){
      const value=change.value;
      if(change.field!=="messages" || String(value?.metadata?.phone_number_id??"")!==PHONE_ID) continue;
      for(const message of value.messages??[]){
        const phone=String(message?.from??"");
        if(!sender.permits(phone) || message?.type!=="text") continue;
        const body=String(message?.text?.body??"");
        const code=optInCode(body);
        // Meta redelivers webhooks. A delayed/replayed STOP must not revoke
        // a later, fresh opt-in. Only process valid timestamps.
        const time=Number(message?.timestamp);
        if(!Number.isFinite(time)||time<=0||time>Date.now()/1000+60) continue;
        const received=new Date(time*1000).toISOString();
        const result=code?await admin.rpc("accept_booking_whatsapp",{p_code:code,p_phone:phone,p_received_at:received})
          :isStop(body)?await admin.rpc("stop_booking_whatsapp_from_phone",{p_phone:phone,p_received_at:received}):null;
        if(result?.error) retry=true;
      }
      for(const status of value.statuses??[]){
        if(typeof status?.id!=="string" || !["delivered","read","failed"].includes(status.status)) continue;
        const result=await admin.rpc("record_booking_whatsapp_receipt",{p_message_id:status.id,p_status:status.status});
        if(result.error) retry=true;
      }
    }
  }
  return new Response(retry?"Retry":"ok",{status:retry?503:200});
});
