import { SplitWordmark, TicketPreview } from "@/components/previews/MinglosUiPreview";
import styles from "@/components/previews/MinglosUiPreview.module.css";

export const metadata = { robots: { index: false, follow: false }, title: "Internal UI review" };
const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const covers = `${base}/images/template-covers`;
const photos = `${base}/images/recaps/shaam-mastani-past`;

export default function Page() {
  return <main className={styles.previewPage}>
    <p className={styles.previewLabel}>Independent design preview · Example events, not bookable</p>
    <div className={styles.previewHero}><SplitWordmark /></div>
    <section className={styles.ticketSheet} aria-labelledby="tickets-title">
      <h2 className={styles.previewHeading} id="tickets-title">Plans this week</h2>
      <p className={styles.dayHeading}>Today <small>Wed 30 Dec</small></p>
      <TicketPreview title="Bowling in Teams + Dinner" image={covers+"/bowling-bash/1.webp"} dateTime="Today, 8 PM" price="₹999" venue="M3M 65th Avenue" repeatDates={["13", "20 Jan"]} status="Group forming" capacity={16} />
      <TicketPreview title="2 AM Deep Talks · What 2026 Taught Us" image={covers+"/2am-deep-talks/1.webp"} dateTime="Today, 11:30 PM" price="₹199" venue="Golf Course Road" repeatDates={["8", "15", "22 Jan"]} status="Group forming" capacity={16} />
      <p className={styles.dayHeading}>Tomorrow <small>Thu 31 Dec</small></p>
      <TicketPreview title="Acoustic Jam & Chai" image={covers+"/acoustic-jam/1.webp"} dateTime="Tomorrow, 7 PM" price="Free" venue="Community café" status="Group forming" capacity={12} />
      <TicketPreview title="Candle Making Workshop" image={covers+"/candle-making/1.webp"} dateTime="Tomorrow, 5 PM" />
    </section>
    <section className={styles.eventPreview} aria-labelledby="event-preview-title">
      <p className={styles.previewLabel}>Event detail concept · Sample details with photos from a past Minglos meetup</p>
      <div className={styles.eventGallery}>
        <img src={photos+"/2.webp"} alt="Past Minglos evening meetup under string lights" width={1100} height={619}/>
        <img src={photos+"/1.webp"} alt="Music and a gathering at a past meetup" width={720} height={540}/>
        <img src={photos+"/3.webp"} alt="Guests at a past Minglos meetup" width={720} height={540}/>
      </div>
      <h2 className={styles.eventTitle} id="event-preview-title">Shaam Mastani · An evening of music</h2>
      <dl className={styles.eventDetails}>
        <div><dt>When</dt><dd>Friday, 8 PM</dd></div><div><dt>Where</dt><dd>Venue to be confirmed</dd></div>
        <div><dt>Group</dt><dd>Planned for 16</dd></div><div><dt>Price</dt><dd>₹499</dd></div>
      </dl>
      <nav className={styles.eventTabs} aria-label="Event information"><a href="#event-details">Details</a><a href="#event-plan">The plan</a><a href="#event-faq">FAQs</a></nav>
      <div className={styles.eventSection} id="event-details"><h3>What you'll do</h3><p>A small group, live music and time to meet new people. Come on your own or with a friend.</p></div>
      <div className={styles.eventSection} id="event-plan"><h3>How the evening runs</h3><div className={styles.eventSteps}><div><span>8:00 PM</span>Arrive and meet the group</div><div><span>8:30 PM</span>Music and conversations</div><div><span>9:30 PM</span>Spend time with your new squad</div></div></div>
      <div className={styles.eventSection}><h3>What's included</h3><div className={styles.eventSteps}><div><span>Included</span>Music and hosted group meetup</div><div><span>Not included</span>Additional purchases at the venue</div><div><span>Bring</span>Just yourself and an open mind</div></div></div>
      <div className={styles.eventSection} id="event-faq"><h3>Before you go</h3><details className={styles.eventFaq}><summary>Can I come on my own?</summary><p>Yes. Minglos is designed for people coming solo.</p></details><details className={styles.eventFaq}><summary>When will I get the venue details?</summary><p>Check the confirmed meetup details after your seat is approved.</p></details></div>
    </section>
  </main>;
}
