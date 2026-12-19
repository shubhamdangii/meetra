"use client";
import { Pager,usePaged } from "./shared";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import type { City } from "@/lib/cities";
import { compressImage } from "@/lib/imageCompress";

type Draft = { slug: string; name: string; description: string; image_url: string; latitude: string; longitude: string; is_live: boolean };
const blank: Draft = { slug: "", name: "", description: "", image_url: "", latitude: "", longitude: "", is_live: false };
const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 41);

export function AdminCities() {
  const { cities, reloadCities, toast } = useApp();
  const { client } = useAuth();
  const [editSlug, setEditSlug] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>(blank);
  const [busy, setBusy] = useState(false);
  const [imageBusy, setImageBusy] = useState(false);
  const [error, setError] = useState("");
  // events and plans per city (from admin_city_usage): a city with any is only switched off, never deleted
  const [usage, setUsage] = useState<Record<string, { events: number; plans: number; team: number }>>({});
  const [sure, setSure] = useState<string | null>(null);
  const [usageErr, setUsageErr] = useState("");
  const loadUsage = async () => {
    if (!client) return;
    // events and plans per city, plus sub-admin links (those rows would be removed silently with the city)
    const [u, ca, inv] = await Promise.all([client.rpc("admin_city_usage"), client.from("city_admins").select("city_slug"), client.from("sub_admin_invites").select("city_slug")]);
    if (u.error) { setUsageErr(u.error.message); return; }
    const team = new Map<string, number>();
    for (const r of [...((ca.data ?? []) as { city_slug: string }[]), ...((inv.data ?? []) as { city_slug: string }[])]) team.set(r.city_slug, (team.get(r.city_slug) ?? 0) + 1);
    const teamKnown = !ca.error && !inv.error;
    setUsageErr("");
    setUsage(Object.fromEntries(((u.data ?? []) as { slug: string; events: number; plans: number }[]).map((r) => [r.slug, { events: Number(r.events), plans: Number(r.plans), team: teamKnown ? team.get(r.slug) ?? 0 : 1 }])));
  };
  useEffect(() => { loadUsage(); }, [client, cities.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  const remove = async (c: City) => {
    if (!client || busy) return;
    setBusy(true);
    const { error: err, count } = await client.from("cities").delete({ count: "exact" }).eq("slug", c.slug);
    if (err || !count) toast(err && /foreign key/i.test(err.message) ? `${c.name} has events or members, so it can only be deactivated` : `Could not delete ${c.name}${err ? ": " + err.message : ""}`);
    else { await reloadCities(); toast(`${c.name} deleted`); }
    setSure(null); setBusy(false);
  };
  const [query,setQuery]=useState("");
  const [statusF,setStatusF]=useState("all");
  const ordered = useMemo(() => [...cities].sort((a, b) => Number(b.is_live) - Number(a.is_live) || a.name.localeCompare(b.name)), [cities]);
  const cityPg=usePaged(ordered.filter(c=>(statusF==="all" || c.is_live === (statusF==="active")) && (c.name+" "+c.slug).toLowerCase().includes(query.trim().toLowerCase())),10,JSON.stringify([query,statusF]));
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((old) => ({ ...old, [key]: value }));
  const startEdit = (c?: City) => {
    setError(""); setEditSlug(c?.slug ?? null); setEditing(true);
    requestAnimationFrame(()=>document.querySelector(".city-admin-form")?.scrollIntoView({block:"start",behavior:"smooth"}));
    setDraft(c ? { slug: c.slug, name: c.name, description: c.description, image_url: c.image_url ?? "", latitude: c.latitude == null ? "" : String(c.latitude), longitude: c.longitude == null ? "" : String(c.longitude), is_live: c.is_live } : blank);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); if (!client || busy) return;
    const slug = editSlug ?? slugify(draft.slug || draft.name);
    if (!/^[a-z][a-z0-9-]{1,40}$/.test(slug)) return setError("Use a city slug with 2 to 41 lowercase letters, numbers or hyphens.");
    if (!draft.name.trim() || draft.name.trim().length > 60) return setError("Enter a city name of up to 60 characters.");
    if (draft.image_url.trim() && !/^https:\/\//i.test(draft.image_url.trim()) && !draft.image_url.trim().startsWith("/")) return setError("Use a secure image URL or a path from this website.");
    const lat = draft.latitude.trim() ? Number(draft.latitude) : null;
    const lng = draft.longitude.trim() ? Number(draft.longitude) : null;
    if ((lat == null) !== (lng == null) || (lat != null && (lat < -90 || lat > 90 || lng! < -180 || lng! > 180))) return setError("Enter both valid map coordinates, or leave both empty.");
    setBusy(true); setError("");
    const payload = { slug, name: draft.name.trim(), description: draft.description.trim(), image_url: draft.image_url.trim() || null, latitude: lat, longitude: lng, is_live: draft.is_live };
    const result = editSlug ? await client.from("cities").update(payload).eq("slug", editSlug) : await client.from("cities").insert(payload);
    if (result.error) { setError(/cities_name_unique|cities_pkey|duplicate key/.test(result.error.message) ? "A city with this name or slug already exists." : result.error.message); setBusy(false); return; }
    await reloadCities(); setBusy(false); setEditSlug(null); setEditing(false); setDraft(blank); toast(editSlug ? "City updated" : "City added");
  };
  const toggle = async (c: City) => {
    if (!client || busy) return;
    setBusy(true);
    const { error: err } = await client.from("cities").update({ is_live: !c.is_live }).eq("slug", c.slug);
    if (err) toast(`Could not update city: ${err.message}`);
    else { await reloadCities(); toast(`${c.name} ${c.is_live ? "paused" : "activated"}`); }
    setBusy(false);
  };
  const uploadImage = async (file?: File) => {
    if (!file || !client || imageBusy) return;
    setImageBusy(true); setError("");
    try {
      const small = await compressImage(file, "host");
      const slug = editSlug ?? (slugify(draft.slug || draft.name) || "new-city");
      const path = `cities/${slug}/${Date.now()}.${small.ext}`;
      const up = await client.storage.from("host-media").upload(path, small.blob, { contentType: small.type, cacheControl: "31536000", upsert: false });
      if (up.error) throw up.error;
      set("image_url", client.storage.from("host-media").getPublicUrl(path).data.publicUrl);
    } catch (e) { setError((e as { message?: string })?.message || "Could not upload the city image."); }
    setImageBusy(false);
  };

  return <section className="city-admin">
    <div className="city-admin-title"><div><span className="eyebrow">Locations</span><h2>Manage cities</h2><p className="muted">Active cities appear in the selector and can be used for new events. Inactive cities are hidden from the public selector.</p></div>
      <button type="button" className="btn btn-ink btn-sm" onClick={() => startEdit()}>＋ Add city</button></div>
    {editing ? <form className="city-admin-form" onSubmit={save}>
      <h3>{editSlug ? `Edit ${draft.name}` : "Add a city"}</h3>
      {!editSlug && <label className="field"><span>City name</span><input required maxLength={60} value={draft.name} onChange={(e) => { set("name", e.target.value); if (!draft.slug) set("slug", slugify(e.target.value)); }} placeholder="e.g. Udaipur" /></label>}
      {!editSlug && <label className="field"><span>City slug</span><input required maxLength={41} value={draft.slug} onChange={(e) => set("slug", slugify(e.target.value))} placeholder="udaipur" /></label>}
      {editSlug && <label className="field"><span>City name</span><input required maxLength={60} value={draft.name} onChange={(e) => set("name", e.target.value)} /></label>}
      <label className="field"><span>Short description</span><textarea maxLength={140} rows={2} value={draft.description} onChange={(e) => set("description", e.target.value)} placeholder="A quick line about the local Minglos scene" /></label>
      <div className="field"><span>City image</span><div className="city-image-edit">{draft.image_url ? <img src={draft.image_url} alt="City preview" /> : <span className="city-image-empty">Add a city photo</span>}<button type="button" className="btn btn-white btn-sm" disabled={imageBusy} onClick={() => document.getElementById("city-image-upload")?.click()}>{imageBusy ? "Uploading…" : draft.image_url ? "Replace image" : "Upload image"}</button><input id="city-image-upload" type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; uploadImage(file); }} /></div></div>
      <div className="city-admin-coords"><label className="field"><span>Latitude <small>optional</small></span><input inputMode="decimal" value={draft.latitude} onChange={(e) => set("latitude", e.target.value)} placeholder="23.0225" /></label><label className="field"><span>Longitude <small>optional</small></span><input inputMode="decimal" value={draft.longitude} onChange={(e) => set("longitude", e.target.value)} placeholder="72.5714" /></label></div>
      <label className="city-admin-active"><input type="checkbox" checked={draft.is_live} onChange={(e) => set("is_live", e.target.checked)} /> Active, show this city to users</label>
      {error && <p className="form-msg err" role="alert">{error}</p>}
      <div className="city-admin-actions"><button className="btn btn-white btn-sm" type="button" disabled={busy} onClick={() => { setEditing(false); setEditSlug(null); setDraft(blank); }}>Cancel</button><button className="btn btn-ink btn-sm" disabled={busy}>{busy ? "Saving…" : "Save city"}</button></div>
    </form> : null}
    {usageErr && <p className="form-msg err" role="alert">Could not load event counts: {usageErr}</p>}
    <div className="adm-bar"><input className="adm-search" aria-label="Search cities" placeholder="Search cities" value={query} onChange={e=>setQuery(e.target.value)}/><select className="select" aria-label="City status" value={statusF} onChange={e=>setStatusF(e.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select></div>
    <div className="city-admin-list">{cityPg.items.map((c) => <article className="city-admin-card" key={c.slug}>
      <div className="city-admin-thumb" style={c.image_url ? { backgroundImage: `url("${c.image_url.replace(/"/g, "")}")` } : undefined}><span>⌖</span></div>
      <div className="city-admin-info"><div><h3>{c.name}</h3>{c.is_new && <span className="city-new">New</span>}<span className={`city-admin-status ${c.is_live ? "live" : ""}`}>{c.is_live ? "Active" : "Inactive"}</span></div><p>{c.description || "No description added yet."}</p><small>/{c.slug} · {usage[c.slug] ? `${usage[c.slug].events} events, ${usage[c.slug].plans} plans` : "…"}{c.is_new && c.activated_at ? ` · live since ${new Date(c.activated_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}` : ""}</small></div>
      <div className="city-admin-buttons"><button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={() => startEdit(c)}>Edit</button><button type="button" className={`btn btn-sm ${c.is_live ? "btn-white" : "btn-ink"}`} disabled={busy} onClick={() => toggle(c)}>{c.is_live ? "Deactivate" : "Activate"}</button>
        <a className="btn btn-white btn-sm" href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/admin/?tab=events&city=${encodeURIComponent(c.slug)}`}>Manage events</a>
        {usage[c.slug] && usage[c.slug].events + usage[c.slug].plans + usage[c.slug].team === 0 && (sure === c.slug
          ? <><button type="button" className="btn btn-pink btn-sm" disabled={busy} onClick={() => remove(c)}>Yes, delete {c.name}</button><button type="button" className="btn btn-white btn-sm" onClick={() => setSure(null)}>Keep</button></>
          : <button type="button" className="btn btn-white btn-sm" disabled={busy} onClick={() => setSure(c.slug)}>Delete</button>)}</div>
    </article>)}{!cityPg.total && <p className="muted">{ordered.length ? "No matching cities." : "No cities loaded yet."}</p>}</div><Pager pg={cityPg}/>
  </section>;
}
