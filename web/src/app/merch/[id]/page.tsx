import { notFound } from "next/navigation";
import MerchPage from "@/components/pages/MerchPage";
import { MERCH, merchById } from "@/lib/merch";
import { merchSeo } from "@/lib/content-seo.server";
import { breadcrumbs, jsonLd, pageMeta } from "@/lib/seo";

type Props = { params: Promise<{ id: string }> };
export const dynamicParams = false;
export const generateStaticParams = () => MERCH.map(({ id }) => ({ id }));

export async function generateMetadata({ params }: Props) {
  const item = merchById((await params).id);
  return item ? pageMeta(merchSeo(item)) : { title: "Piece unavailable", robots: { index: false } };
}

export default async function Page({ params }: Props) {
  const item = merchById((await params).id);
  if (!item) notFound();
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([
      { name: "Minglos merch", path: "/merch/" }, { name: item.name, path: merchSeo(item).path },
    ])) }} />
    <MerchPage itemId={item.id} />
  </>;
}
