"use client";
// Hosts, city-wise and event-wise. Adding, editing, deactivating or removing a host is applied at once (FYI to the other admin).
import { motion } from "framer-motion";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AdminHosts as HostApplications } from "../pages/AdminHosts";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import type { AdminEvent } from "./Events";
import { ApproveHostDialog, type HostApp } from "./ApproveHost";
import { compressImage } from "@/lib/imageCompress";
import { PhotoCropper } from "../PhotoCropper";
import { ALL_CITIES, CITIES, Chip, cityOpt, LoadError, Empty, Modal, Pager, usePaged, Stars, cityName, fmtDT, useAsk, useCall, useRpc } from "./shared";
import { CONFIG } from "@/lib/config";

export type HostRow = {
  id: number; name: string; city_slug: string; bio: string; photo_url: string | null; phone: string | null; email: string | null; instagram: string | null;
  status: string; total_events: number; active_events: number; upcoming_events: number; completed_events: number; bookings: number;
  avg_rating: number | null; reviews: number; cities: string[]; pending_req: string | null; created_at: string; gallery: string[];
};
export type HostFormValue = { name: string; city_slug: string; bio: string; photo_url: string; phone: string; email: string; instagram: string; gallery: string[] };
export const blankHost = (city = CONFIG.defaultCity): HostFormValue => ({ name: "", city_slug: city, bio: "", photo_url: "", phone: "", email: "", instagram: "", gallery: [] });
export const hostToForm = (h: Partial<HostRow> & Record<string, unknown>): HostFormValue => ({ name: String(h.name ?? ""), city_slug: String(h.city_slug ?? CONFIG.defaultCity), bio: String(h.bio ?? ""),
  photo_url: String(h.photo_url ?? ""), phone: String(h.phone ?? "").replace(/^\+91/, ""), email: String(h.email ?? ""), instagram: String(h.instagram ?? ""),
  gallery: Array.isArray(h.gallery) ? (h.gallery as string[]) : [] });
export const hostPayload = (f: HostFormValue) => ({ name: f.name.trim(), city_slug: f.city_slug, bio: f.bio.trim(), photo_url: f.photo_url.trim() || null,
  phone: f.phone.trim() ? "+91" + f.phone.trim().replace(/\D/g, "").slice(-10) : null, email: f.email.trim().toLowerCase() || null, instagram: f.instagram.trim().replace(/^@/, "") || null,
  gallery: f.gallery });

/** Upload one photo to the host-media bucket (main admins only) and return its public URL. */
async function uploadHostPhoto(client: SupabaseClient, file: File, kind: "host" | "gallery"): Promise<string> {
  const small = await compressImage(file, kind);   // resized + compressed in the browser first
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${small.ext}`;
  const up = await client.storage.from("host-media").upload(path, small.blob, { contentType: small.type, cacheControl: "31536000" });
  if (up.error) throw up.error;
  return client.storage.from("host-media").getPublicUrl(path).data.publicUrl;
}
export function validateHost(f: HostFormValue): string | null {
  if (f.name.trim().length < 2) return "Name needs at least 2 characters.";
  if (f.phone.trim() && !/^[6-9]\d{9}$/.test(f.phone.trim().replace(/\D/g, "").slice(-10))) return "Phone must be a 10-digit Indian mobile number.";
  if (f.email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(f.email.trim())) return "That email doesn't look right.";
  if (f.photo_url.trim() && !/^https:\/\//.test(f.photo_url.trim())) return "Photo link must start with https://";
  return null;
}

export function HostForm({ value, onChange }: { value: HostFormValue; onChange: (f: HostFormValue) => void }) {
  const auth = useAuth(); const { toast } = useApp();
  const [busy, setBusy] = useState<"photo" | "gallery" | null>(null);
  const [crop, setCrop] = useState<File | null>(null);
  const set = (k: keyof HostFormValue, v: string) => onChange({ ...value, [k]: v });
  async function pick(files: FileList | null, kind: "photo" | "gallery") {
    if (!files?.length || !auth.client) return;
    setBusy(kind);
    try {
      if (kind === "photo") onChange({ ...value, photo_url: await uploadHostPhoto(auth.client, files[0], "host") });
      else {
        const room = 12 - value.gallery.length; const urls: string[] = [];
        for (const f of Array.from(files).slice(0, room)) urls.push(await uploadHostPhoto(auth.client, f, "gallery"));
        onChange({ ...value, gallery: [...value.gallery, ...urls] });
        toast(files.length > room ? `Only 12 gallery photos allowed. Added ${urls.length}.` : `${urls.length} photo${urls.length > 1 ? "s" : ""} added ✓`);
      }
    } catch (e) { toast("⚠️ " + (e as Error).message); }
    setBusy(null);
  }
  return (
    <div className="adm-form admin-host-form">
      <div className="field"><label>Name *</label><input value={value.name} maxLength={60} onChange={(e) => set("name", e.target.value)} /></div>
      <div className="field"><label>City *</label><select value={value.city_slug} onChange={(e) => set("city_slug", e.target.value)}>{CITIES.map((c) => <option key={c} value={c}>{cityName(c)}</option>)}</select></div>
      <div className="field"><label>WhatsApp number</label><input inputMode="numeric" maxLength={10} placeholder="98xxxxxxxx" value={value.phone} onChange={(e) => set("phone", e.target.value.replace(/\D/g, ""))} /></div>
      <div className="field"><label>Email</label><input type="email" value={value.email} onChange={(e) => set("email", e.target.value)} /></div>
      <div className="field"><label>Instagram</label><input value={value.instagram} placeholder="@handle" onChange={(e) => set("instagram", e.target.value)} /></div>
      <div className="field"><label>Profile photo</label>
        <div className="hf-photo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {value.photo_url ? <img src={value.photo_url} alt="" /> : <span>{value.name[0] ?? "?"}</span>}
          <label className="btn btn-white btn-sm">{busy === "photo" ? "Uploading…" : value.photo_url ? "Change" : "Upload"}<input type="file" accept="image/*" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) setCrop(x); e.target.value = ""; }} /></label>
          <PhotoCropper file={crop} onCancel={() => setCrop(null)} onDone={(x) => { setCrop(null); const dt = new DataTransfer(); dt.items.add(x); pick(dt.files, "photo"); }} />
          {value.photo_url && <button type="button" className="linkish" onClick={() => set("photo_url", "")}>Remove</button>}
        </div></div>
      <div className="field span2"><label>Bio (shown on the site)</label><textarea rows={3} maxLength={400} value={value.bio} onChange={(e) => set("bio", e.target.value)} /></div>
      <div className="field span2"><label>Gallery ({value.gallery.length}/12) · shown on their public profile</label>
        <div className="hf-gallery">
          {value.gallery.map((u, i) => (
            <div key={u} className="g">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt={`Gallery photo ${i + 1}`} />
              <button type="button" aria-label="Remove photo" onClick={() => onChange({ ...value, gallery: value.gallery.filter((x) => x !== u) })}>✕</button>
            </div>
          ))}
          {value.gallery.length < 12 && <label className="g add" aria-label="Add gallery photos">{busy === "gallery" ? "…" : "＋"}<input type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => pick(e.target.files, "gallery")} /></label>}
        </div></div>
    </div>
  );
}

export function AdminHostsDesk({ goApprovals, applications = 0, showApplications = false }: { applications?: number; showApplications?: boolean; goApprovals: (req?: string) => void }) {
  const [sub, setSub] = useState<"hosts" | "apps">(showApplications ? "apps" : "hosts");
  return (
    <section className="admin-host-section">
      <div className="adm-seg admin-host-tabs" style={{ marginBottom: 14 }}>
        <button className={sub === "hosts" ? "on" : ""} onClick={() => setSub("hosts")}>🎙️ Hosts</button>
        <button className={sub === "apps" ? "on" : ""} onClick={() => setSub("apps")}>📝 Applications {applications > 0 && <b className="admin-v2-count" aria-label={applications + " new applications"}>{applications}</b>}</button>
      </div>
      {sub === "hosts" ? <HostsList goApprovals={goApprovals} /> : <HostApplications pendingOnly={showApplications} />}
    </section>
  );
}

function HostsList({ goApprovals }: { goApprovals: (req?: string) => void }) {
  const hs = useRpc<HostRow[]>("admin_hosts");
  const ev = useRpc<AdminEvent[]>("admin_events");
  const call = useCall(); const { ask, ui } = useAsk();
  const [city, setCity] = useState(""); const [event, setEvent] = useState(""); const [st, setSt] = useState("all"); const [qq, setQ] = useState("");
  const [form, setForm] = useState<{ h?: HostRow; f: ReturnType<typeof blankHost> } | null>(null); const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<HostRow | null>(null);
  const [order, setOrder] = useState("upcoming");
  // verified applicants whose host profile doesn't exist yet (approved before profiles were automatic)
  const apps = useRpc<(HostApp & { status: string; host_id: number | null; pending_req: string | null; avatar_url: string | null })[]>("admin_host_applications");
  const waiting = (apps.data ?? []).filter((a) => a.status === "approved" && !a.host_id);
  const [approving, setApproving] = useState<HostApp | null>(null);
  const makeProfile = (a: (typeof waiting)[number]) => setApproving(a);
  const evOfHost = useMemo(() => { const m = new Map<number, AdminEvent[]>(); (ev.data ?? []).forEach((e) => { if (e.host_id) m.set(e.host_id, [...(m.get(e.host_id) ?? []), e]); }); return m; }, [ev.data]);
  const list = useMemo(() => (hs.data ?? []).filter((h) => (!city || h.city_slug === city || h.cities.includes(city)) && (st === "all" || h.status === st)
    && (!event || (ev.data ?? []).find((e) => String(e.id) === event)?.host_id === h.id)
    && (!qq || [h.name, h.bio, h.email, ...(evOfHost.get(h.id) ?? []).map(e => e.title)].join(" ").toLowerCase().includes(qq.toLowerCase())))
    .sort((a,b) => order === "name" ? a.name.localeCompare(b.name) : order === "total" ? b.total_events - a.total_events || a.name.localeCompare(b.name) : b.upcoming_events - a.upcoming_events || a.name.localeCompare(b.name)), [hs.data, ev.data, city, st, event, qq, order, evOfHost]);
  const refresh = () => { hs.reload(); ev.reload(); };

  async function submit() {
    if (!form) return;
    const p = validateHost(form.f); if (p) return setErr(p);
    const payload = hostPayload(form.f) as Record<string, unknown>;
    let body = payload;
    if (form.h) {
      const before = hostPayload(hostToForm(form.h)) as Record<string, unknown>;
      body = Object.fromEntries(Object.entries(payload).filter(([k, v]) => JSON.stringify(v ?? null) !== JSON.stringify(before[k] ?? null)));
      if (!Object.keys(body).length) return setErr("Nothing changed yet.");
    }
    const note = await ask(form.h ? "Save host change" : "Add host", "Note (optional, for the Activity log)", { ok: "Save" }); if (note === null) return;
    const no = await call<string>("admin_submit_request", { p_entity: "host", p_action: form.h ? "update" : "create", p_target: form.h?.id ?? null, p_payload: body, p_note: note }, "Saved ✓ Live now");
    if (no) { setForm(null); refresh(); }
  }
  async function act(h: HostRow, action: "activate" | "deactivate" | "delete") {
    const label = { activate: "Activate", deactivate: "Deactivate", delete: "Remove" }[action];
    const note = await ask(`${label} ${h.name}?`, action === "delete" ? "Why remove? (kept in history, never erased)" : "Reason", { required: action !== "activate", ok: label });
    if (note === null) return;
    const no = await call<string>("admin_submit_request", { p_entity: "host", p_action: action, p_target: h.id, p_payload: {}, p_note: note }, `${label} done ✓`);
    if (no) refresh();
  }

  const pg = usePaged(list,10,JSON.stringify([city,event,st,qq,order]));
  const waitingPg = usePaged(waiting);
  return (
    <motion.div className="admin-v3-workspace hosts-desk" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="admin-workspace-intro"><h2>Host directory</h2><p>See who is hosting, their next events, and their workload.</p></div>
      <div className="admin-ops-overview" aria-label="Host overview">
        <button type="button" aria-pressed={st === "all"} className={st === "all" ? "selected" : ""} onClick={() => setSt("all")}><span>All hosts</span><strong>{hs.data?.length ?? "…"}</strong></button>
        <button type="button" aria-pressed={st === "active"} className={st === "active" ? "selected" : ""} onClick={() => setSt("active")}><span>Active hosts</span><strong>{hs.data ? hs.data.filter(h => h.status === "active").length : "…"}</strong></button>
        <button type="button" aria-pressed={st === "inactive"} className={st === "inactive" ? "selected" : ""} onClick={() => setSt("inactive")}><span>Inactive hosts</span><strong>{hs.data ? hs.data.filter(h => h.status === "inactive").length : "…"}</strong></button>
        <div><span>Upcoming events assigned</span><strong>{hs.data ? hs.data.reduce((n,h) => n + h.upcoming_events,0) : "…"}</strong></div>
      </div>
      <div className="adm-bar">
        <button className="btn btn-sun btn-sm" onClick={() => { setErr(null); setForm({ f: blankHost(city || CONFIG.defaultCity) }); }}>＋ Add host</button>
        <input className="adm-search" aria-label="Search hosts" placeholder="Search host or event…" value={qq} onChange={(e) => setQ(e.target.value)} />
        <select className="select" value={city} onChange={(e) => { setCity(e.target.value); setEvent(""); }} aria-label="City"><option value="">All cities</option>{ALL_CITIES.map((c) => <option key={c} value={c}>{cityOpt(c)}</option>)}</select>
        <select className="select" value={event} onChange={(e) => setEvent(e.target.value)} aria-label="Event"><option value="">All events</option>
          {(ev.data ?? []).filter((e) => e.host_id && (!city || e.city_slug === city)).map((e) => <option key={e.id} value={e.id}>{e.title} · {fmtDT(e.starts_at)}</option>)}</select>
        <select className="select" value={st} onChange={(e) => setSt(e.target.value)} aria-label="Status"><option value="all">Any status</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
        <select className="select" value={order} onChange={e => setOrder(e.target.value)} aria-label="Sort hosts"><option value="upcoming">Most upcoming first</option><option value="total">Most events first</option><option value="name">Name A–Z</option></select>
      </div>
      {ev.error && <LoadError label="host events" retry={ev.reload} />}
      {waiting.length > 0 && (
        <div className="hosts-waiting">
          <b>✅ Verified but no host profile yet ({waiting.length})</b>
          <p className="muted" style={{ fontSize: 13 }}>Approved as hosts, but their profile wasn&apos;t created. Create it so they show up here and get their Host desk.</p>
          {waitingPg.items.map((a) => (
            <div key={a.id} className="hw-row">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {a.avatar_url ? <img src={a.avatar_url} alt="" /> : <span className="ph">{(a.display_name || "?")[0]}</span>}
              <div className="grow"><b>{a.full_name || a.display_name}</b><small>{cityName(a.city_slug)}{a.plan_title ? ` · “${a.plan_title}”` : ""}</small></div>
              {a.pending_req ? <button className="adm-cta" onClick={() => goApprovals(a.pending_req!)}>⏳ {a.pending_req}</button>
                : <button className="adm-cta" onClick={() => makeProfile(a)}>Create profile</button>}
            </div>
          ))}<Pager pg={waitingPg}/>
        </div>
      )}
      {hs.error ? <LoadError label="hosts" retry={hs.reload} /> : !hs.data ? <div className="skeleton" style={{ minHeight: 160 }} /> : !list.length ? <Empty>{hs.data.length ? "No hosts match your filters." : <>No hosts yet. Tap <b>＋ Add host</b>.</>}</Empty> : (
        <div className="admin-host-grid">{pg.items.map(h => {
          const next = (evOfHost.get(h.id) ?? []).filter(e => e.status !== "cancelled" && e.display_status === "active" && new Date(e.ends_at).getTime() > Date.now()).sort((a,b) => a.starts_at.localeCompare(b.starts_at));
          return <article key={h.id} className="admin-host-card">
            <div className="admin-host-card-head"><div><h3>{h.name}</h3><small>{h.cities.length ? h.cities.map(cityName).join(", ") : cityName(h.city_slug)}</small></div><Chip s={h.status}/></div>
            <div className="admin-host-card-metrics"><span><b>{h.upcoming_events}</b>Upcoming</span><span><b>{h.completed_events}</b>Completed</span><span><b>{h.total_events}</b>Total events</span><span><b>{h.avg_rating == null ? "—" : "★ "+Number(h.avg_rating).toFixed(1)}</b>{h.reviews} reviews</span></div>
            <div className="admin-host-next"><b>Next events</b>{!ev.data ? <small>Loading events…</small> : next.length ? <ul>{next.slice(0,3).map(e => <li key={e.id}><span>{e.title}</span><small>{fmtDT(e.starts_at)} · {cityName(e.city_slug)} · {e.confirmed}/{e.seats} booked</small></li>)}</ul> : <small>No upcoming live events assigned.</small>}{next.length > 3 && <small>+ {next.length - 3} more upcoming</small>}</div>
            <button type="button" className="btn btn-white btn-sm admin-host-open" onClick={() => setView(h)}>View all events &amp; manage host →</button>
          </article>;
        })}</div>
      )}
      <Pager pg={pg}/>
      <Modal open={!!form} onClose={() => setForm(null)} wide title={form?.h ? `Request edit: ${form.h.name}` : "Add a host"}>
        {form && <>
          <p className="adm-note">{form.h ? "Saving changes the host right away." : "The host is added right away."}</p>
          <HostForm value={form.f} onChange={(f) => setForm({ ...form, f })} />
          {err && <p className="form-msg err" role="alert">{err}</p>}
          <div className="adm-row-end"><button className="btn btn-white btn-sm" onClick={() => setForm(null)}>Close</button><button className="btn btn-ink btn-sm" onClick={submit}>Save</button></div>
        </>}
      </Modal>
      <Modal drawer open={!!view} onClose={() => setView(null)} wide title={view ? `${view.name} · ${cityName(view.city_slug)}` : ""}>{view && <div className="v3-detail admin-host-detail">
        <div className="acts" style={{ marginBottom: 12 }}>
          <Link href={`/host-profile/?id=${view.id}`}>Public profile ↗</Link>
          {view.pending_req ? <button onClick={() => { setView(null); goApprovals(view.pending_req!); }}>⏳ {view.pending_req} pending →</button> : <>
            <button onClick={() => { const h = view; setView(null); setErr(null); setForm({ h, f: hostToForm(h) }); }}>Request edit</button>
            {view.status === "active" ? <button onClick={() => { const h = view; setView(null); act(h, "deactivate"); }}>Deactivate</button> : <button onClick={() => { const h = view; setView(null); act(h, "activate"); }}>Activate</button>}
            <button onClick={() => { const h = view; setView(null); act(h, "delete"); }}>Remove</button></>}
        </div>
        <HostProfile key={view.id} h={view} /></div>}</Modal>
      <ApproveHostDialog app={approving} onClose={() => setApproving(null)} onSent={() => { setApproving(null); apps.reload(); refresh(); }} />
      {ui}
    </motion.div>
  );
}

type Detail = { events: { id: number; title: string; city: string; starts_at: string; status: string; seats: number; booked: number; attended: number; avg_rating: number | null; reviews: number }[];
  reviews: { id: number; rating: number; comment: string; by: string; event: string | null; at: string; hidden: boolean }[]; history: { at: string; who: string; what: string }[] };

function HostProfile({ h }: { h: HostRow }) {
  const d = useRpc<Detail>("admin_host_detail", { p_id: h.id });
  const call = useCall();
  const [tab, setTab] = useState<"events" | "reviews" | "history">("events");
  const [eventQuery, setEventQuery] = useState("");
  const [eventStatus, setEventStatus] = useState("all");
  const hostEvents = (d.data?.events ?? []).filter(e => (!eventQuery || `${e.title} ${cityName(e.city)}`.toLowerCase().includes(eventQuery.trim().toLowerCase())) && (eventStatus === "all" || (eventStatus === "upcoming" ? e.status !== "cancelled" && new Date(e.starts_at).getTime() >= Date.now() : eventStatus === "cancelled" ? e.status === "cancelled" : e.status === "completed"))).sort((a,b) => eventStatus === "upcoming" ? a.starts_at.localeCompare(b.starts_at) : b.starts_at.localeCompare(a.starts_at));
  const eventPg=usePaged(hostEvents, 10, JSON.stringify([eventQuery,eventStatus]));
  const reviewPg=usePaged(d.data?.reviews ?? []);
  const historyPg=usePaged(d.data?.history ?? []);
  return (
    <div className="admin-host-profile">
      <div className="adm-stats big v3-host-stats">
        <span><b>{h.total_events}</b>total events</span><span><b>{h.active_events}</b>live now</span><span><b>{h.upcoming_events}</b>upcoming</span>
        <span><b>{h.completed_events}</b>completed</span><span><b>{h.bookings}</b>bookings</span><span><b>{h.cities.length}</b>{h.cities.map(cityName).join(", ")}</span></div>
      <div style={{ margin: "10px 0 14px" }}><Stars v={h.avg_rating} n={h.reviews} /></div>
      {h.bio && <p className="muted" style={{ marginBottom: 10 }}>{h.bio}</p>}
      <p style={{ fontSize: 14, marginBottom: 12 }}>{h.phone && <a href={`https://wa.me/${h.phone.replace("+", "")}`} target="_blank" rel="noopener noreferrer">📱 {h.phone}</a>} {h.email && <span> · ✉️ {h.email}</span>} {h.instagram && <span> · 📸 @{h.instagram}</span>}</p>
      <div className="adm-seg"><button className={tab === "events" ? "on" : ""} onClick={() => setTab("events")}>Event-wise</button>
        <button className={tab === "reviews" ? "on" : ""} onClick={() => setTab("reviews")}>Reviews</button><button className={tab === "history" ? "on" : ""} onClick={() => setTab("history")}>History</button></div>
      {tab === "events" && <div className="adm-bar admin-host-event-filters"><input className="adm-search" aria-label="Search this host's events" placeholder="Search all assigned events…" value={eventQuery} onChange={e => setEventQuery(e.target.value)}/><select className="select" aria-label="Host event status" value={eventStatus} onChange={e => setEventStatus(e.target.value)}><option value="all">All events</option><option value="upcoming">Upcoming</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select><small>{d.data ? `${hostEvents.length} matching events` : ""}</small></div>}
      {d.error ? <LoadError label="host details" retry={d.reload} /> : !d.data ? <div className="skeleton" style={{ minHeight: 100 }} /> : tab === "events" ? (
        hostEvents.length ? <div className="tbl-wrap"><table className="adm-tbl"><thead><tr><th>Event</th><th>When</th><th>Status</th><th>Booked</th><th>Came</th><th>Rating</th></tr></thead>
          <tbody>{eventPg.items.map((e) => <tr key={e.id}><td data-label="Event"><b>{e.title}</b><br /><small className="muted">{cityName(e.city)}</small></td><td data-label="When">{fmtDT(e.starts_at)}</td><td data-label="Status"><Chip s={e.status} /></td>
            <td className="num" data-label="Booked">{e.booked}/{e.seats}</td><td className="num" data-label="Came">{e.attended}</td><td data-label="Rating"><Stars v={e.avg_rating} n={e.reviews} /></td></tr>)}</tbody></table></div> : <Empty>{d.data.events.length ? "No events match these filters." : "No events with this host yet."}</Empty>
      ) : tab === "reviews" ? (
        d.data.reviews.length ? <ul className="adm-reviews">{reviewPg.items.map((r) => (
          <li key={r.id} className={r.hidden ? "hidden" : ""}><Stars v={r.rating} /><p>{r.comment || <i className="muted">No comment</i>}</p>
            <small className="muted">{r.by} · {r.event ?? "–"} · {fmtDT(r.at)}{r.hidden ? " · hidden from site" : ""}</small>
            <button className="linkish" onClick={async () => { if (await call("admin_hide_review", { p_id: r.id, p_hide: !r.hidden }, r.hidden ? "Shown again" : "Hidden from the site")) d.reload(); }}>{r.hidden ? "Show on site" : "Hide from site"}</button></li>
        ))}</ul> : <Empty>No reviews yet. Only guests who were checked in can review.</Empty>
      ) : (
        d.data.history.length ? <ol className="adm-timeline">{historyPg.items.map((x, i) => <li key={i}><span className="dot" /><div><b>{x.what}</b><small>{fmtDT(x.at)} · {x.who}</small></div></li>)}</ol> : <Empty>No history yet.</Empty>
      )}
      <Pager pg={tab==="events" ? eventPg : tab==="reviews" ? reviewPg : historyPg}/>
    </div>
  );
}

