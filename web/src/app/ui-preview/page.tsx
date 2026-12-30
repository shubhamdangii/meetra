import { SplitWordmark, TicketPreview } from "@/components/previews/MinglosUiPreview";
export const metadata = { robots: { index: false, follow: false }, title: "Internal UI review" };
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const covers = `${base}/images/template-covers`;
export default function Page() {
  return <main style={{ maxWidth: 780, width: "100%", margin:"0 auto", padding:"16px 14px 60px", color:"#20291f", fontFamily:"var(--font-home-body,var(--font-body)), sans-serif" }}>
    <div style={{padding:"12px 0", fontSize:12, color:"#5b665a"}}>Minglos UI preview · Illustrative events only</div>
    <div style={{ background:"linear-gradient(130deg,#2f5138,#6a8c4b)", color:"#fff", padding:"28px 15px", textAlign:"center", borderRadius:22, marginBottom:24 }}>
      <SplitWordmark />
    </div>
    <section style={{background:"#f1f4ef", borderRadius:22, padding:"16px 12px", display:"grid", gap:12}}>
      <h2 style={{fontSize:18, marginBottom:2, fontFamily:"var(--font-home-heading,var(--font-display)), sans-serif"}}>Tickets for your next plan</h2>
      <p style={{fontSize:13, color:"#616b60"}}>Today · Wed 30 Dec</p>
      <TicketPreview title="Bowling in Teams + Dinner" image={covers+"/bowling-bash/1.webp"} dateTime="Today, 8 PM" price="₹999" venue="M3M 65th Avenue" repeatDates={["13", "20 Jan"]} status="Group forming" capacity={16} remainingSeats={4} category="Sports" />
      <TicketPreview title="2 AM Deep Talks · What 2026 Taught Us" image={covers+"/2am-deep-talks/1.webp"} dateTime="Today, 11:30 PM" price="₹199" venue="Golf Course Road" repeatDates={["8", "15", "22 Jan"]} status="Group forming" capacity={16} category="Conversation" />
      <p style={{fontSize:13, color:"#616b60", marginTop:6}}>Tomorrow · Thu 31 Dec</p>
      <TicketPreview title="Acoustic Jam & Chai" image={covers+"/acoustic-jam/1.webp"} dateTime="Tomorrow, 7 PM" price="Free" venue="Community café" status="Group forming" capacity={12} />
      <TicketPreview title="Candle Making Workshop" image={covers+"/candle-making/1.webp"} dateTime="Tomorrow, 5 PM" />
    </section>
  </main>;
}
