import { test, expect } from "@playwright/test";
import { payForSeat, rupees } from "../../src/lib/razorpay";
import { bookingJourney } from "../../src/lib/booking-journey";
test("new online checkout never touches the backend or loads provider",async()=>{
 const client = new Proxy({}, {get(){throw Error("unexpected checkout call");}}) as Parameters<typeof payForSeat>[0];
 await expect(payForSeat(client,{plan_ref:"event",request_id:1})).rejects.toThrow("Online checkout is paused");
 expect(rupees(19900)).toBe("₹199");
});
test("approved unpaid online or manual booking remains locked until verified",()=>{
 for(const paymentMode of ["online","whatsapp"]){
 const e={price:199,priceType:"reservation",paymentMode};
 const j=bookingJourney(e,{status:"approved"},true)!;
 expect(j.steps.at(-1)?.state).toBe("locked");
 expect(j.note).toContain("official payment instructions");
 expect(bookingJourney(e,{status:"approved",paid_at:"2026-12-23"},true)?.steps.at(-1)?.state).toBe("done");
 }
 expect(bookingJourney({price:0,priceType:"free"},{status:"approved"},true)?.steps.at(-1)?.state).toBe("done");
});
