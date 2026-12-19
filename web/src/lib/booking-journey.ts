export type JourneyStep = { label: string; state: "done" | "current" | "locked" };
export function bookingJourney(event:{price:number;priceType:string;paymentMode?:string}, request:{status:string;paid_at?:string|null;refund_status?:string|null}, paymentOpen:boolean): {steps:JourneyStep[];note:string} | null {
  if (!["pending","waitlisted","approved","attended"].includes(request.status) || ["refunded","pending","failed"].includes(request.refund_status ?? "")) return null;
  const approved = ["approved","attended"].includes(request.status);
  const paidEvent = event.price > 0 && event.priceType !== "free";
  const paid = !!request.paid_at;
  const pass = approved && (!paidEvent || paid);
  const steps:JourneyStep[] = [
    {label:"Seat requested",state:"done"},
    {label:request.status==="waitlisted"?"Waitlisted":"Approval",state:approved?"done":"current"},
  ];
  if(paidEvent)steps.push({label:event.paymentMode==="whatsapp"?"WhatsApp payment":"Payment",state:approved?(paid?"done":paymentOpen?"current":"locked"):"locked"});
  steps.push({label:request.status==="attended"?"Checked in":"QR pass",state:pass?"done":"locked"});
  const note = request.status==="waitlisted"?"Waiting for an available seat":!approved?"Awaiting team approval":pass?"Your pass is ready":paymentOpen?event.paymentMode==="whatsapp"?"Awaiting WhatsApp payment and verification":"Complete payment to confirm your seat":"Payment is not available yet";
  return {steps,note:request.status==="attended"?"You are checked in":note};
}
