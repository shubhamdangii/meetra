"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { usePublicHosts } from "@/lib/publicData";
import { cityName } from "@/lib/events";
import { IS_STAGING } from "@/lib/config";
import { isSyntheticDirectoryHost, publicDirectoryBio } from "@/lib/hostDirectoryContent";
import styles from "@/app/hosts/directory.module.css";

type DirectoryHost = { id: number; name: string; city: string; path: string; about: string; source: string };
export default function HostDirectory({ initialHosts }: { initialHosts: DirectoryHost[] }) {
  const { data: profiles, loaded } = usePublicHosts("all", 100);
  // Do not accept text or a city change while the static page has not hydrated.
  const [interactive, setInteractive] = useState(false);
  useEffect(() => { setInteractive(true); }, []);
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const hosts = useMemo(() => {
    const rows = new Map(initialHosts.map(host => [host.id, host]));
    for (const host of profiles) if (!rows.has(host.id)) rows.set(host.id, {
      id:host.id, name:host.name, city:cityName(host.city_slug), path:`/host-profile/?id=${host.id}`, about:host.bio || "", source:host.photo_url || ""
    });
    return [...rows.values()].filter(host => !isSyntheticDirectoryHost(host.name, profiles.find(p => p.id === host.id)?.bio || host.about, IS_STAGING)).map(host => ({ ...host, about: publicDirectoryBio(host.about) })).sort((a,b) => a.city.localeCompare(b.city) || a.name.localeCompare(b.name));
  }, [initialHosts,profiles]);
  const cities = [...new Set(hosts.map(h => h.city))];
  const visible = hosts.filter(host => (!city || host.city === city) && `${host.name} ${host.city} ${host.about}`.toLowerCase().includes(query.trim().toLowerCase()));
  const reset = () => { setQuery(""); setCity(""); };
  return <>
    <div className={styles.filters}><label>Find a host<input type="search" disabled={!interactive} value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search by name or city" /></label><label>City<select disabled={!interactive} value={city} onChange={e=>setCity(e.target.value)}><option value="">All cities</option>{cities.map(c=><option key={c}>{c}</option>)}</select></label></div>
    <div className={styles.results}><p role="status">{!loaded && !hosts.length ? "Loading hosts…" : `${visible.length} host${visible.length === 1 ? "" : "s"}`}</p>
      {(query || city) && <button type="button" onClick={reset}>Clear filters</button>}
    </div>
    <div className={styles.grid}>{visible.map(host => {
      const profile = profiles.find(p => p.id === host.id);
      const photo = profile?.photo_url || (host.source.endsWith("/og.png") ? "" : host.source);
      const bio = publicDirectoryBio(profile?.bio || host.about);
      const rated = profile && profile.reviews > 0 && profile.avg_rating != null && Number.isFinite(Number(profile.avg_rating));
      return <article key={host.id} className={styles.card}><Link href={host.path} className={styles.link}>
        <span className={styles.avatar}>{host.name.slice(0,1).toUpperCase()}{photo && <img src={photo} alt="" loading="lazy" width={80} height={80} onError={e=>{e.currentTarget.hidden=true}} />}</span>
        <div className={styles.content}><h2>{host.name} <span className={styles.verified} aria-label="Verified host">✓</span></h2><p>{host.city}</p>
        {rated && profile ? <p>★ {Number(profile.avg_rating).toFixed(1)} · {profile.reviews} review{profile.reviews === 1 ? "" : "s"}</p> : profile && profile.events > 0 ? <p>{profile.events} meetup{profile.events === 1 ? "" : "s"} hosted</p> : null}
        {bio && <p className={styles.bio}>{bio}</p>}<span className={styles.cta}>View host profile →</span></div>
      </Link></article>;
    })}</div>
    {loaded && !visible.length && <p>No hosts match this search. Try another city or clear the search.</p>}
  </>;
}
