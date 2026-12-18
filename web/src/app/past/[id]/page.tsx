import { notFound } from "next/navigation";
import Link from "next/link";
import { DiaryView } from "@/components/Diary";
import { getPublicMemories, memorySeo } from "@/lib/content-seo.server";
import { breadcrumbs, jsonLd, pageMeta } from "@/lib/seo";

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
    <DiaryView planRef={memory.id} initialSummary={summary} />
    <p><Link href={`/meetups/${memory.citySlug}/`}>Explore meetups in {memory.city}</Link></p>
  </div>;
}
