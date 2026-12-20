import "@/app/route-styles/host-profile.css";
import Link from "next/link";
import { notFound } from "next/navigation";
import HostProfilePage from "@/components/pages/HostProfilePage";
import { getPublicHosts, hostSeo } from "@/lib/content-seo.server";
import { breadcrumbs, jsonLd, pageMeta } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;
export async function generateStaticParams() {
  const hosts = await getPublicHosts();
  return hosts.length ? hosts.map(({ slug }) => ({ slug })) : [{ slug: "_empty" }];
}

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const host = (await getPublicHosts()).find(row => row.slug === slug);
  return host ? pageMeta(hostSeo(host)) : { title: "Host unavailable", robots: { index: false } };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const host = (await getPublicHosts()).find(row => row.slug === slug);
  if (!host) notFound();
  const summary = <section className="wrap page-hero"><nav className="mg-breadcrumb" aria-label="Breadcrumb"><Link href="/hosts/">Meet the hosts</Link> / <span aria-current="page">{host.name}</span></nav><h1>{host.name}</h1><p>Minglos meetup host in {host.city}</p>{host.about && <p>{host.about}</p>}</section>;
  return <>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs([
      { name: "Minglos hosts", path: "/hosts/" }, { name: host.name, path: host.path },
    ])) }} />
    <HostProfilePage hostId={host.id} initialSummary={summary} />
  </>;
}

