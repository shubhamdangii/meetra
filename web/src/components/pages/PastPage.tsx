"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DiaryCards, DiaryView, useHostedMemories } from "../Diary";
import { useApp } from "../AppProvider";
import { Empty } from "../ui";

export default function PastPage() {
  // /past/?diary=<plan> opens one photo diary
  const diary = useSearchParams().get("diary");
  if (diary) return <div className="wrap"><DiaryView key={diary} planRef={diary} /></div>;
  return <PastList />;
}

function PastList() {
  const { city } = useApp();
  const { rows: memories, loading } = useHostedMemories(city);
  return (
    <div className="wrap">
      <section className="page-hero">
        <span className="eyebrow">Past nights</span>
        <h1>Been there, <span className="serif">together.</span></h1>
        <p>From the first awkward hello to the group photo at the end. A look inside the plans that already happened.</p>
      </section>
      <section className="past-memories">
        <div className="group-head"><h3>📸 Real meetup memories</h3><span>{memories?.length ?? 0} event{memories?.length === 1 ? "" : "s"}</span></div>
        {loading ? <div className="skeleton" style={{ minHeight: 180 }} /> : memories?.length
          ? <DiaryCards rows={memories} />
          : <Empty title="No hosted memories yet.">Once a hosted meetup has photos, its memory will appear here.</Empty>}
      </section>
      <div className="past-host-invite"><span className="eyebrow">Make the next memory</span><h2>Want to host one too?</h2><p>Bring an idea. We’ll help you bring people together.</p><Link className="btn btn-ink" href="/host/">Host a meetup →</Link></div>
    </div>
  );
}
