import Link from "next/link";

const questions = [
  ["What should I say when I arrive?", <>Try “Hi, I’m here for the Minglos meetup.” Check <b>Location</b> on the event page for the meeting point, then show your pass to the host.</>],
  ["What if everyone already knows each other?", <>Coming solo is welcome. Tell the host it’s your first meetup and ask them to introduce you to the group.</>],
  ["Is this a meetup or speed dating?", <>It’s a meetup. You’re here to share an activity, and making friends is a bonus.</>],
  ["Can I bring a friend at the last minute?", <>Check whether the event offers a +1 and has seats available. If it does, request both seats and wait for confirmation.</>],
  ["What if I’m ten minutes late?", <>Check the meeting point and arrival instructions. For a moving group like Run Club, message the host before you leave if event chat is available.</>],
  ["What if I’m not enjoying the meetup?", <>It’s okay to leave early. Let the host know if you can. If you feel uncomfortable, contact the team through <Link href="/safety/#contact">Help &amp; safety</Link>.</>],
] as const;

export default function FirstMeetupFaq() {
  return (
    <section aria-labelledby="first-meetup-faq">
      <h3 id="first-meetup-faq" style={{ margin: "1.25rem 0 .4rem" }}>First meetup?</h3>
      {questions.map(([question, answer]) => <details className="acc" key={question}><summary>{question}</summary><div className="acc-body">{answer}</div></details>)}
    </section>
  );
}
