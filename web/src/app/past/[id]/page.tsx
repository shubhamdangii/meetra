import { notFound } from "next/navigation";
import Link from "next/link";
import { DiaryView } from "@/components/Diary";
import { getPublicMemories, memorySeo } from "@/lib/content-seo.server";
import { breadcrumbs, jsonLd, pageMeta, webPage } from "@/lib/seo";

type Props = { params: Promise<{ id: string }> };
export const dynamicParams = false;
export async function generateStaticParams() {
  const memories = await getPublicMemories();
  return memories.length ? memories.map(({ segment }) => ({ id: segment })) : [{ id: "_empty" }];
}

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  const memory = (await getPublicMemories()).find(row => row.segment === id);
  return memory ? pageMeta(memorySeo(memory)) : { title: "Memory unavailable", robots: { index: false } };
}

export default async function Page({ params }: Props) {
  const { id } = await params;
  const memory = (await getPublicMemories()).find(row => row.segment === id);
  if (!memory) notFound();
  const summary = <section className="page-hero"><h1>{memory.name}</h1><p>{memory.detail}</p></section>;
  return <div className="wrap">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([
      { name: "Past meetups", path: "/past/" }, { name: memory.name, path: memory.path },
    ])) }} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd({ ...webPage({ name: memory.name, description: memorySeo(memory).description, path: memory.path }), primaryImageOfPage: { "@type": "ImageObject", contentUrl: memory.source, caption: memory.name } }) }} />
    <DiaryView planRef={memory.id} initialSummary={summary} />
    {memory.id === "x1132-delhi-20261213" && <section><h2>Jibhi, Shoja &amp; Raghupur Fort — December 2026</h2><p>A completed Minglos group getaway from Delhi to the mountains of Himachal Pradesh. The trip took in Jibhi, Shoja and Raghupur Fort. This is a past experience, not an upcoming departure. For new dates, check the current meetup calendar.</p></section>}
    <p><Link href={`/meetups/${memory.citySlug}/`}>Explore meetups in {memory.city}</Link></p>
  </div>;
}
