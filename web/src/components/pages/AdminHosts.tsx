"use client";
// Admin tab: the host waiting list. The database only answers for admins.
import { motion } from "framer-motion";
import { Fragment, useCallback, useEffect, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { ApproveHostDialog, type HostApp } from "../admin/ApproveHost";
import { ALL_CITIES, cityOpt } from "../admin/shared";
import { cityName } from "@/lib/events";

type H = { id: number; created_at: string; city_slug: string; plan_title: string | null; category: string | null; email?: string | null; pitch: string | null; experience: string | null;
  frequency: string | null; group_size: number | null; availability: string | null; status: string; team_note: string | null;
  display_name: string; full_name: string | null; avatar_url: string | null; phone: string | null; instagram_url: string | null; linkedin_url: string | null; profile_score: number;
  host_id: number | null; pending_req: string | null; plan_id: number | null; plan_event: string | null; new_event: HostApp["new_event"] };

// Older applications keep their notes and continue from the equivalent current stage.
function applicationStage(status: string) {
  if (status === "shortlisted" || status === "waitlisted") return "applied";
  if (status === "trial") return "call_scheduled";
  return status;
}
const NEXT: Record<string, [string, string][]> = {
  applied: [["call_scheduled", "Schedule call"], ["rejected", "Reject"]],
  call_scheduled: [["rejected", "Reject"]],
  rejected: [["applied", "Reopen"]],
};
const LABEL: Record<string, string> = {
  applied: "Applied", call_scheduled: "Call", approved: "Approved", rejected: "Rejected", withdrawn: "Withdrawn",
};

export function AdminHosts() {
  const auth = useAuth();
  const { toast, confirm } = useApp();
  // the admin chooses a city here; the public navbar city never limits this list (default: all cities)
  const [city, setCity] = useState("all");
  const isMain = !!auth.team?.is_super;
  const [approving, setApproving] = useState<H | null>(null);
  const approveHost = (r: H) => setApproving(r);
  const [rows, setRows] = useState<H[] | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    if (!auth.client) return;
    const { data, error } = await auth.client.rpc("admin_host_applications");
    if (error) return toast("Couldn't load: " + error.message);
    setRows(data as H[]);
  }, [auth.client, toast]);
  useEffect(() => { load(); }, [load]);

  const update = async (id: number, patch: Partial<H>) => {
    const current = rows?.find(row => row.id === id);
    if (!current) return;
    const { data, error } = await auth.client!.from("host_applications").update(patch).eq("id", id).eq("status", current.status).select("id");
    if (error) return toast("Couldn't update: " + error.message);
    if (!data?.length) { toast("This application changed. Check its current status."); await load(); return; }
    // the database tells the applicant about these (bell + phone alert), so say so
    const told = patch.status ? ["call_scheduled", "rejected"].includes(patch.status)
      : !!patch.team_note?.trim() && rows?.find((r) => r.id === id)?.status === "call_scheduled";
    const what = patch.status ? `Moved to ${LABEL[patch.status] ?? patch.status} ✓` : "Note saved ✓";
    toast(told ? `${what} The applicant got a notification` : what); load();
  };

  // open applications first, then the closed ones (live hosts, rejected, withdrawn) under their own heading
  const closedSt = ["rejected", "withdrawn", "approved"];
  const inCityRows = (rows ?? []).filter((r) => city === "all" || r.city_slug === city);
  const openList = inCityRows.filter((r) => !closedSt.includes(r.status));
  const closedList = inCityRows.filter((r) => closedSt.includes(r.status));
  const list = [...openList, ...closedList];
  const count = (s: string) => (rows ?? []).filter((r) => (city === "all" || r.city_slug === city) && applicationStage(r.status) === s).length;
  // main admin: every city; a city sub-admin: their own cities (the server only sends those rows anyway)
  const cityOptions = [...new Set([...(isMain ? ALL_CITIES : auth.team?.cities ?? []), ...(rows ?? []).map((r) => r.city_slug)])].sort((a, b) => cityName(a).localeCompare(cityName(b)));

  return (
    <motion.section key="h" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="kpis">
        {([["applied", "Applied"], ["call_scheduled", "Call"], ["approved", "Approved"]] as const).map(([s, l], i) => (
          <motion.div key={s} className="kpi" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}><b>{count(s)}</b><span>{l}</span></motion.div>
        ))}
      </div>
      <div className="toolbar2 apps-city">
        <label htmlFor="apps-city">City</label>
        <select id="apps-city" className="select" value={city} onChange={(e) => setCity(e.target.value)}><option value="all">All cities</option>{cityOptions.map((c) => <option key={c} value={c}>{cityOpt(c)}{(rows ?? []).some((r) => r.city_slug === c) ? ` (${(rows ?? []).filter((r) => r.city_slug === c).length})` : ""}</option>)}</select>
        {city !== "all" && <button type="button" className="btn btn-white btn-sm" onClick={() => setCity("all")}>Reset to all cities</button>}
      </div>
      <div className="toolbar2"><b>Open applications ({openList.length}{city !== "all" ? ` in ${cityName(city)}` : ", all cities"})</b><button className="btn btn-white btn-sm" onClick={load} aria-label="Refresh applications">↻</button></div>
      <p className="muted" style={{ fontSize: 13, marginBottom: 12 }}>Best profile score first, then who applied earlier. Add the call time to the applicant’s note and choose Schedule call. After you speak, one main admin can approve the application.</p>
      <div className="tbl-wrap"><table>
        <thead><tr><th>Applicant</th><th>Score</th><th>Contact</th><th>Plan</th><th>Details</th><th>Status</th><th>Note to applicant</th><th /></tr></thead>
        <tbody>
          {!list.length && <tr><td colSpan={8} className="muted">{rows ? "No host applications here yet." : "Loading…"}</td></tr>}
          {list.map((r, i) => (<Fragment key={r.id}>
            {i === openList.length && <tr className="sec-row"><td colSpan={8}><b>Live, rejected &amp; withdrawn</b> <button className="btn btn-white btn-sm" onClick={load} aria-label="Refresh">↻</button></td></tr>}
            <motion.tr layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <td><div className="who">{r.avatar_url ? <img src={r.avatar_url} alt="" /> : <span className="ph">{(r.display_name || "?")[0]}</span>}<div><b>{r.full_name || r.display_name}</b><br /><small className="muted">{cityName(r.city_slug)} · {new Date(r.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</small></div></div></td>
              <td><span className="score-pill">{r.profile_score}</span></td>
              <td style={{ whiteSpace: "nowrap" }}>{r.phone ? <a href={`https://wa.me/${r.phone.replace("+", "")}`} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }}>{r.phone}</a> : <span className="muted">no phone</span>}<br />
                {r.email && <><a href={`mailto:${r.email}`} style={{ textDecoration: "underline" }}>{r.email}</a><br /></>}{r.instagram_url && <a href={r.instagram_url} target="_blank" rel="noopener noreferrer">Instagram </a>}{r.linkedin_url && <a href={r.linkedin_url} target="_blank" rel="noopener noreferrer">LinkedIn</a>}</td>
              <td style={{ maxWidth: 260 }}>{r.plan_title ? <><b>{r.plan_title}</b><br /><small className="muted">{r.category} · {r.frequency ?? "?"} · {r.group_size ?? "?"} people</small></> : <span className="muted">No event yet (short application)</span>}{r.pitch && <p style={{ fontSize: 13, marginTop: 4 }}><b>Why:</b> {r.pitch}</p>}</td>
              <td style={{ maxWidth: 200, fontSize: 13 }}>{r.experience && <p><b>Before:</b> {r.experience}</p>}{r.availability && <p><b>Free:</b> {r.availability}</p>}</td>
              <td><span className={`st ${r.status === "approved" ? "approved" : r.status === "rejected" || r.status === "withdrawn" ? "declined" : "pending"}`}>{LABEL[applicationStage(r.status)]}</span></td>
              <td style={{ minWidth: 180 }}>
                <textarea className="note-in" rows={2} maxLength={1000} aria-label={`Note for ${r.display_name}`} value={notes[r.id] ?? r.team_note ?? ""} onChange={(e) => setNotes({ ...notes, [r.id]: e.target.value })} placeholder="e.g. Call Sat 4 pm" />
                {notes[r.id] !== undefined && notes[r.id] !== (r.team_note ?? "") && <button className="linkish" onClick={() => { update(r.id, { team_note: notes[r.id].trim() || null }); setNotes((n) => { const c = { ...n }; delete c[r.id]; return c; }); }}>Save note</button>}
              </td>
              <td><div className="acts">
                {r.host_id ? <a href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/host-profile/?id=${r.host_id}`} target="_blank" rel="noopener noreferrer">🎙️ Host ✓</a>
                  : r.pending_req ? <span className="muted" style={{ fontSize: 12 }}>⏳ {r.pending_req} waiting</span>
                  : isMain && (applicationStage(r.status) === "call_scheduled" || r.status === "approved") ? <button className="ok" onClick={() => approveHost(r)}>{r.status === "approved" ? "Create host profile" : "Approve as host 🎉"}</button>
                  : !isMain && applicationStage(r.status) === "call_scheduled" ? <span className="muted" style={{ fontSize: 12 }}>A main admin approves hosts</span> : null}
                {(NEXT[applicationStage(r.status)] ?? []).map(([s, l]) => <button key={s} onClick={() => update(r.id, s === "call_scheduled" && notes[r.id] !== undefined
                    ? { status: s, team_note: notes[r.id].trim() || null } : { status: s })}>{l}</button>)}
              </div></td>
            </motion.tr>
          </Fragment>))}
        </tbody>
      </table></div>
      <ApproveHostDialog app={approving} onClose={() => setApproving(null)} onSent={() => { setApproving(null); load(); }} />
    </motion.section>
  );
}
