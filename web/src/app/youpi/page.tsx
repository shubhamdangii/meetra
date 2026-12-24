import YoupiTest from "@/components/YoupiTest";
import { IS_STAGING } from "@/lib/config";
export default function Page(){
 return IS_STAGING ? <div style={{maxWidth:460,margin:"40px auto",padding:"0 16px 110px"}}><h1>Try a ₹1 booking</h1><p>Preview the guest checkout without reserving a seat.</p><YoupiTest id={0} paise={100}/></div> : null;
}