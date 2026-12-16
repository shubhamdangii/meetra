import Link from "next/link";
import { getPublicHosts, sectionMetadata } from "@/lib/content-seo.server";
import HostDirectory from "@/components/pages/HostDirectory";
import styles from "./directory.module.css";
export const metadata = sectionMetadata("hosts");
export default async function Page() {
  const hosts = await getPublicHosts();
  return <section className="wrap">
    <header className={styles.hero}><h1>Meet your Minglos hosts</h1><p>Find the people who bring Minglos meetups to life.</p></header>
    <HostDirectory initialHosts={hosts} />
    <p style={{marginBlock:"0 2rem"}}><Link className="btn btn-sun" href="/host/">Become an IRL creator →</Link></p>
  </section>;
}
