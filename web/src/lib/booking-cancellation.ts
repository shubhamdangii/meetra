export const BOLLYTECH_REF = "x1139-bhilwara-20261226";

/** Keep cancellation consequences consistent across the booking entry points. */
export function cancellationNotice(booking: { status: string; is_complimentary?: boolean; paid_at?: string | null }, priceType?: string, planRef?: string) {
  const seat = booking.status === "approved" ? " Your seat will be released and the door pass invalidated." : " You can request again later if seats are left.";
  if (booking.is_complimentary) return seat + " No payment was collected and no refund is due. A complimentary invitation can only be used once.";
  if (planRef === BOLLYTECH_REF) return seat + " If your payment was received, we aim to return the full eligible amount within 24 hours of cancellation. Bank processing times may vary. If you join again, you will need to pay for the new booking separately.";
  if (!booking.paid_at) return seat + " No payment has been recorded.";
  if (booking.status === "pending" || booking.status === "waitlisted") return seat + " Cancelling before confirmation starts an automatic refund. Check Your Plans for updates.";
  return seat + (priceType === "reservation" ? " Confirmed reservations are non-refundable." : " Cancelling a confirmed booking does not start an automatic refund.");
}

import type { SupabaseClient } from "@supabase/supabase-js";
import type { ConfirmOpts } from "@/components/AppProvider";

export const BOLLYTECH_TIER = "bollytech-tier-v1" as const;
export type BollytechOffer = { version: typeof BOLLYTECH_TIER; listed_at: string; starts_at: string };
export const offerKey = (offer: BollytechOffer) => JSON.stringify([offer.version, offer.listed_at, offer.starts_at]);

/** Only an explicitly absent schema element means the pre-migration backend.
 *  Connectivity, permission and other errors must never become legacy consent. */
export async function loadBollytechOffer(client: SupabaseClient): Promise<BollytechOffer | null> {
  const {data,error}=await client.rpc("bollytech_refund_policy_offer");
  if(error){
    if(error.code==="PGRST202" && error.message.includes("bollytech_refund_policy_offer")) return null;
    throw new Error("Refund policy could not be checked. Please retry.");
  }
  if(data===null) return null;
  if(data?.version!==BOLLYTECH_TIER || !Number.isFinite(Date.parse(data.listed_at)) ||
    !Number.isFinite(Date.parse(data.starts_at)) || Date.parse(data.starts_at)<=Date.parse(data.listed_at))
    throw new Error("Refund policy is unavailable. Please retry.");
  return data as BollytechOffer;
}

/** Closed organizer snapshots may keep their request status. Read only the
 * current owner's closed IDs, never infer a door pass from an old status. */
export async function loadBollytechClosedIds(client:SupabaseClient):Promise<Set<number>>{
  const {data,error}=await client.rpc("my_bollytech_closed_attempts");
  if(error){
    if(error.code==="PGRST202"&&error.message.includes("my_bollytech_closed_attempts"))return new Set();
    throw new Error("Could not verify your closed bookings. Please retry.");
  }
  if(!Array.isArray(data)||data.some(id=>!Number.isSafeInteger(id)||id<=0))throw new Error("Could not verify your closed bookings. Please retry.");
  return new Set(data);
}

export const policyBoundaryLabel=(offer:BollytechOffer,portion:number) => {
  const start=Date.parse(offer.listed_at), end=Date.parse(offer.starts_at);
  return new Intl.DateTimeFormat("en-IN",{timeZone:"Asia/Kolkata",day:"numeric",month:"short",hour:"numeric",minute:"2-digit",second:"2-digit",hour12:true})
    .format(new Date(start+(end-start)*portion));
};

export const exactRupees = (paise: number) => new Intl.NumberFormat("en-IN",{
  style:"currency",currency:"INR",minimumFractionDigits:2,maximumFractionDigits:2
}).format(paise/100);

type Quote = {version:typeof BOLLYTECH_TIER;request_id:number;token:string;
  state:"credit_verified"|"no_credit_expected"|"review_required";
  verified_paise:number|null;deduction_percent:number|null;deduction_paise:number|null;refund_paise:number|null};
type Booking = { id:number;status:string;is_complimentary?:boolean;paid_at?:string|null };

function checkedQuote(value:unknown,id:number):Quote {
  const q=value as Quote;
  if(!q||q.version!==BOLLYTECH_TIER||q.request_id!==id||typeof q.token!=="string"||!q.token||
    !["credit_verified","no_credit_expected","review_required"].includes(q.state)) throw new Error("Refund quote unavailable. Please retry.");
  if(q.state==="review_required"){
    if(q.verified_paise!==null||q.refund_paise!==null||q.deduction_paise!==null||q.deduction_percent!==null) throw new Error("Refund quote unavailable. Please retry.");
  }else if(![q.verified_paise,q.refund_paise,q.deduction_paise].every(n=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0)||
    ![0,25,50,75,100].includes(q.deduction_percent??-1)||(q.refund_paise! + q.deduction_paise!) !== q.verified_paise||
    (q.state==="no_credit_expected"&&q.verified_paise!==0)) throw new Error("Refund quote unavailable. Please retry.");
  return q;
}
function quoteNotice(q:Quote) {
  if(q.state==="review_required") return " Your payment has not been reconciled yet. The team will check actual bank credit and the eligible refund under your accepted policy, using the cancellation time. No pass will be issued. Do not pay again for this booking. We aim to resolve eligible refunds within 24 hours; bank processing may vary.";
  if(q.state==="no_credit_expected") return " No payment is recorded and no charge or refund is expected. If your account was debited, contact Minglos for review.";
  return " Verified payment: "+exactRupees(q.verified_paise!)+". Deduction: "+q.deduction_percent+"% ("+exactRupees(q.deduction_paise!)+"). Eligible refund: "+exactRupees(q.refund_paise!)+". "+(q.refund_paise===0?"No return is due.":"We aim to return the eligible amount within 24 hours; bank processing may vary.")+" Your seat and entry pass will be cancelled.";
}

/** Shared guest pathway for Event and Your Plans. Never retry a stale token
 * automatically. Every changed quote requires another full two-step consent. */
export async function cancelBookingWithPolicy(client:SupabaseClient,booking:Booking,planRef:string,priceType:string|undefined,title:string,
  confirm:(options:ConfirmOpts)=>Promise<boolean>):Promise<"cancelled"|"kept"|"changed"> {
  let tier=false;
  if(planRef===BOLLYTECH_REF&&!booking.is_complimentary){
    const {data,error}=await client.from("plan_requests").select("bollytech_refund_policy_version").eq("id",booking.id).eq("plan_ref",planRef).maybeSingle();
    if(error){
      if(error.code!=="42703"||!error.message.includes("bollytech_refund_policy_version"))throw new Error("Could not verify your booking policy. Please retry.");
    }else{
      if(!data) return "changed";
      const version=data.bollytech_refund_policy_version;
      if(version!==null&&version!==BOLLYTECH_TIER)throw new Error("Could not verify your booking policy. Please retry.");
      tier=version===BOLLYTECH_TIER;
    }
  }
  let quote:Quote|null=null;
  if(tier){
    const {data,error}=await client.rpc("bollytech_cancellation_quote",{p_id:booking.id});
    if(error)throw new Error(error.message);
    quote=checkedQuote(data,booking.id);
  }
  let changed=false;
  while(true){
    let reason:string|null=null;
    const ok=await confirm({reason:v=>{reason=v;},title:changed?"Refund estimate changed":booking.status==="approved"?"Give up your seat?":"Cancel your request?",
      danger:true,ok:"Yes, cancel",cancel:"Keep my spot",body:title+"."+(changed?" Review the updated quote before confirming again.":"")+
      (quote?quoteNotice(quote):cancellationNotice(booking,priceType,planRef))});
    if(!ok)return "kept";
    if(quote){
      const {data,error}=await client.rpc("bollytech_cancel_with_quote",{p_id:booking.id,p_token:quote.token,p_reason:reason});
      if(error)throw new Error(error.message);
      if(data?.cancelled===true)return "cancelled";
      if(data?.cancelled===false&&data.quote_changed===true){
        quote=checkedQuote(data.quote,booking.id);changed=true;continue;
      }
      return "changed";
    }
    const {data,error}=await client.from("plan_requests").update({status:"cancelled",cancellation_reason:reason}).eq("id",booking.id).eq("status",booking.status).select("id");
    if(error)throw new Error(error.message);
    return data?.length?"cancelled":"changed";
  }
}
