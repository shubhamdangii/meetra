import Link from "next/link";

const questions = [
  ["Andar jaake bolun kya?", <>Bas bolo, “Hi, main Minglos meetup ke liye aaya hoon.” Event page par <b>Location</b> mein meeting point ya venue details dekho. Host ko apna pass dikha do.</>],
  ["Sab ek dusre ko jaante honge toh?", <>Akele aana bilkul okay hai. Host ko bata do ki ye tumhara first meetup hai. Unse group mein introduce karne ko bol sakte ho.</>],
  ["Ye meetup hai ya speed dating?", <>Seat booking hai, rishta booking nahi. Minglos pe log ek activity ke liye milte hain. Dosti ho jaaye toh bonus.</>],
  ["Bestie last minute maan gayi. +1 la sakte hain?", <>Seat request mein +1 ka option aur availability check karo. Agar option hai toh request mein dono seats add karo aur approval confirm hone do.</>],
  ["10 minute late ho gaya toh?", <>Event ka meeting point aur arrival instructions check karo. Agar plan move karta hai, jaise Run Club, nikalne se pehle host ko message karo agar event chat available hai.</>],
  ["Main aaya, par vibe match nahi hui?", <>Jaldi jaana okay hai. Host ko bata sakte ho. Agar uncomfortable feel ho, team se <Link href="/safety/#contact">Help &amp; safety</Link> par contact karo.</>],
] as const;

export default function FirstMeetupFaq() {
  return (
    <section aria-labelledby="first-meetup-faq">
      <h3 id="first-meetup-faq" style={{ margin: "1.25rem 0 .4rem" }}>First meetup?</h3>
      {questions.map(([question, answer]) => <details className="acc" key={question}><summary>{question}</summary><div className="acc-body">{answer}</div></details>)}
    </section>
  );
}
