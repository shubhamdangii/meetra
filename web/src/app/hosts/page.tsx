import Link from "next/link";
import { getPublicHosts, sectionMetadata } from "@/lib/content-seo.server";

export const metadata = sectionMetadata("hosts");

export default async function Page() {
  const hosts = await getPublicHosts();
  const groups = new Map<string, typeof hosts>();
  for (const host of hosts) {
    const entries = groups.get(host.city) ?? [];
    entries.push(host);
    groups.set(host.city, entries);
  }
  return <div className="wrap">
    <section className="page-hero"><h1>Meet your Minglos hosts</h1><p>Find the people who bring Minglos meetups to life.</p></section>
    {[...groups].map(([city, entries]) => <section className="sec" key={city}>
      <h2>{city}</h2>
      <ul>{entries.map(host => <li key={host.id}><Link href={host.path}>{host.name}</Link></li>)}</ul>
    </section>)}
    <p><Link href="/host/">Become an IRL creator</Link></p>
  </div>;
}
