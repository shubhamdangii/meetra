"use client";
// Admin tab: the host waiting list. The database only answers for admins.
import { motion } from "framer-motion";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../AppProvider";
import { useAuth } from "../AuthProvider";
import { ApproveHostDialog, type HostApp } from "../admin/ApproveHost";
import { ALL_CITIES, cityOpt, Modal, Pager, usePaged, Empty } from "../admin/shared";
import { cityName } from "@/lib/events";
import { hostApplicationCityScope, visibleApplicationFacts, type ApplicationFact } from "@/lib/city-admin-presentation";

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

export function useApplicationCount(enabled: boolean) {
  const { client, session } = useAuth();
  const uid = session?.user.id;
  const [count, setCount] = useState(0);
  useEffect(() => {
    setCount(0);
    if (!enabled || !uid || !client) return;
    let version = 0;
    const refresh = async () => {
      if (document.hidden) return;
      const current = ++version;
      try {
        const { data, error } = await client.rpc("admin_host_applications").select("status");
        if (current === version && !error && Array.isArray(data))
          setCount(data.filter((row: {status:string}) => applicationStage(row.status) === "applied").length);
      } catch { /* Keep the last known count until the next refresh. */ }
    };
    void refresh();
    const timer = window.setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("host-applications-changed", refresh);
    return () => {
      ++version;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("host-applications-changed", refresh);
    };
  }, [enabled, uid, client]);
  return count;
}

const callSuggestions = [
              ["Today", "Hi! The Minglos team will call you today about your host application. Please let us know if you need a different day."],
              ["Tomorrow", "Hi! We’ll call you tomorrow about hosting with Minglos. What time works best for you?"],
              ["Ask availability", "Hi! When would you be free for a quick call about your host application? Please share two time slots in IST."],
              ["Reschedule", "Could we reschedule your host call? Please share a convenient day and time in IST."]
            ];

export function AdminHosts({ pendingOnly = false }: { pendingOnly?: boolean } = {}) {
  const auth = useAuth();
  const { toast, confirm } = useApp();
  // the admin chooses a city here; the public navbar city never limits this list (default: all cities)
  const [city, setCity] = useState("all");
  const isMain = !!auth.team?.is_super;
  const [approving, setApproving] = useState<H | null>(null);
  const approveHost = (r: H) => setApproving(r);
  const [rows, setRows] = useState<H[] | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});

  const request = useRef(0);
  const load = useCallback(async () => {
    if (!auth.client) return;
    const version = ++request.current;
    const { data, error } = await auth.client.rpc("admin_host_applications");
    if (request.current !== version) return;
    if (error) return toast("Couldn't load: " + error.message);
    setRows(data as H[]);
  }, [auth.client, toast]);
  useEffect(() => {
    void load();
    const refresh = () => { if (!document.hidden && !updating.current) void load(); };
    const timer = window.setInterval(refresh,30000);
    document.addEventListener("visibilitychange",refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange",refresh); };
  }, [load]);

  const updating=useRef(false);
  const [updatingUi,setUpdatingUi]=useState(false);
  const update = async (id: number, patch: Partial<H>) => {
    const current = rows?.find(row => row.id === id);
    if (!current || updating.current) return false;
    updating.current=true;setUpdatingUi(true);
    try {
    const { data, error } = await auth.client!.from("host_applications").update(patch).eq("id", id).eq("status", current.status).select("id");
    if (error) {toast("Couldn't update: " + error.message);return false;}
    if (!data?.length) { toast("This application changed. Check its current status."); await load(); return false; }
    // the database tells the applicant about these (bell + phone alert), so say so
    const told = patch.status ? ["call_scheduled", "rejected"].includes(patch.status)
      : !!patch.team_note?.trim() && rows?.find((r) => r.id === id)?.status === "call_scheduled";
    const what = patch.status ? `Moved to ${LABEL[patch.status] ?? patch.status} ✓` : "Note saved ✓";
    toast(told ? `${what} The applicant got a notification` : what); await load(); window.dispatchEvent(new Event("host-applications-changed")); return true;
    } catch {toast("Could not update application.");return false;} finally {updating.current=false;setUpdatingUi(false);}
  };

  // open applications first, then the closed ones (live hosts, rejected, withdrawn) under their own heading
  const closedSt = ["rejected", "withdrawn", "approved"];
  const scope = hostApplicationCityScope(isMain, auth.team?.cities ?? [],
    isMain ? [...ALL_CITIES, ...(rows ?? []).map((r) => r.city_slug)] : [], city);
  const cityOptions = scope.options.sort((a, b) => cityName(a).localeCompare(cityName(b)));
  const inCityRows = (rows ?? []).filter((r) => scope.matches(r.city_slug));
  const cityLabel = scope.effectiveCity !== "all" ? ` in ${cityName(scope.effectiveCity)}` : isMain ? ", all cities" : ", assigned cities";
  const openList = inCityRows.filter((r) => !closedSt.includes(r.status));
  const closedList = inCityRows.filter((r) => closedSt.includes(r.status));
  const [query,setQuery]=useState("");
  const [stage,setStage]=useState(pendingOnly ? "applied" : "open");
  const [selected,setSelected]=useState<number|null>(null);
  const list = [...openList, ...closedList].filter(r=>(!pendingOnly || stage!=="applied" || !r.pending_req) && (stage==="all" || (stage==="open" ? !closedSt.includes(r.status) : applicationStage(r.status)===stage)) && [r.full_name,r.display_name,r.plan_title,r.email].some(v=>v?.toLowerCase().includes(query.trim().toLowerCase())));
  const pg=usePaged(list,10,JSON.stringify([scope.effectiveCity,cityOptions,stage,query]));
  const r=inCityRows.find(r=>r.id===selected);
  const count = (s: string) => inCityRows.filter((r) => applicationStage(r.status) === s).length;
  const facts: ApplicationFact[] = r ? [["Applied",new Date(r.created_at).toLocaleDateString("en-IN")],["Plan",r.plan_title],["Category",r.category],["Frequency",r.frequency],["Group size",r.group_size],["Why host?",r.pitch],["Experience",r.experience],["Availability",r.availability]] : [];

  return (
    <motion.section className="admin-v3-workspace admin-host-applications" key="h" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <div className="kpis">
        {([["applied", "Applied"], ["call_scheduled", "Call"], ["approved", "Approved"]] as const).map(([s, l], i) => (
          <motion.div key={s} className="kpi" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}><b>{count(s)}</b><span>{l}</span></motion.div>
        ))}
      </div>
      {scope.showSelector && <div className="toolbar2 apps-city">
        <label htmlFor="apps-city">City</label>
        <select id="apps-city" className="select" value={scope.effectiveCity} onChange={(e) => setCity(e.target.value)}><option value="all">{isMain ? "All cities" : "Assigned cities"}</option>{cityOptions.map((c) => <option key={c} value={c}>{cityOpt(c)}{(rows ?? []).some((r) => r.city_slug === c) ? ` (${(rows ?? []).filter((r) => r.city_slug === c).length})` : ""}</option>)}</select>
        {scope.effectiveCity !== "all" && <button type="button" className="btn btn-white btn-sm" onClick={() => setCity("all")}>{isMain ? "Reset to all cities" : "Reset to assigned cities"}</button>}
      </div>}
      <div className="toolbar2"><b>Matching applications ({list.length}{cityLabel})</b><button className="btn btn-white btn-sm" onClick={load} aria-label="Refresh applications">↻</button></div>
      <p className="muted" style={{ fontSize: 13, marginBottom: 12 }}>Best profile score first, then who applied earlier. Add the call time to the applicant’s note and choose Schedule call. After you speak, one main admin can approve the application.</p>
      <div className="adm-bar"><input className="adm-search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search applications" aria-label="Search applications"/><select className="select" aria-label="Application status" value={stage} onChange={e=>setStage(e.target.value)}><option value="open">Open applications</option><option value="all">All stages</option>{Object.entries(LABEL).map(([k,l])=><option key={k} value={k}>{l}</option>)}</select></div>
      {!rows ? <div className="skeleton" style={{minHeight:100}}/> : !list.length ? <Empty>No matching host applications.</Empty> : <div className="v3-list"><div className="v3-list-header"><span>Applicant / city</span><span>Score</span><span>Stage</span><span>Details</span></div>{pg.items.map(r=><button className="v3-list-row" key={r.id} onClick={()=>setSelected(r.id)}><span className="v3-primary"><b>{r.full_name || r.display_name}</b><small>{cityName(r.city_slug)}{r.plan_title ? ` · ${r.plan_title}` : isMain ? " · No event yet" : ""}</small></span><span><b>{r.profile_score}</b> score</span><span className={`st ${r.status === "approved" ? "approved" : r.status === "rejected" || r.status === "withdrawn" ? "declined" : "pending"}`}>{LABEL[applicationStage(r.status)]}</span><span className="v3-review">Review ›</span></button>)}</div>}
      <Pager pg={pg}/>
      <Modal drawer open={!!r && !approving} onClose={()=>setSelected(null)} title="Review application">{r && <div className="v3-detail admin-host-detail admin-host-application-detail"><h3>{r.full_name || r.display_name}</h3><p>{cityName(r.city_slug)} · {LABEL[applicationStage(r.status)]} · Score {r.profile_score}</p>
        <div className="acts">{r.phone && <a href={`https://wa.me/${r.phone.replace("+","")}`} target="_blank" rel="noopener noreferrer">{r.phone}</a>}{r.email && <a href={`mailto:${r.email}`}>{r.email}</a>}{r.instagram_url && <a href={r.instagram_url} target="_blank" rel="noopener noreferrer">Instagram</a>}{r.linkedin_url && <a href={r.linkedin_url} target="_blank" rel="noopener noreferrer">LinkedIn</a>}</div>
        <dl className="v3-facts">{visibleApplicationFacts(facts,isMain).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value ?? "–"}</dd></div>)}</dl>
        <div className="field"><label>Note to applicant</label><textarea className="note-in" rows={3} maxLength={1000} aria-label={`Note for ${r.display_name}`} value={notes[r.id] ?? r.team_note ?? ""} onChange={e=>setNotes({...notes,[r.id]:e.target.value})} placeholder="e.g. Call Sat 4 pm"/>
          {["applied","call_scheduled"].includes(applicationStage(r.status)) && <div role="group" aria-label="Call note suggestions" style={{display:"flex",flexWrap:"wrap",gap:6}}>
            {callSuggestions.map(([label,message]) => <button type="button" className="btn btn-white btn-sm" key={label} disabled={updatingUi}
              onClick={() => setNotes(prev => {
                const note = prev[r.id] ?? r.team_note ?? "";
                const custom = note.trim().split("\n").filter(line => !callSuggestions.some(([,text]) => text === line)).join("\n");
                const next = custom ? custom + "\n" + message : message;
                if (next.length > 1000 || note.endsWith(message)) return prev;
                return {...prev,[r.id]: next};
              })}>{label}</button>)}
          </div>}
        </div>
        {notes[r.id] !== undefined && notes[r.id] !== (r.team_note ?? "") && <button className="btn btn-white" disabled={updatingUi} onClick={async()=>{if(await update(r.id,{team_note:notes[r.id].trim() || null}))setNotes(n=>{const c={...n};delete c[r.id];return c})}}>Save note</button>}
        <div className="acts">{r.host_id ? <a href={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/host-profile/?id=${r.host_id}`} target="_blank" rel="noopener noreferrer">Host profile</a> : r.pending_req ? <span className="muted">{r.pending_req} waiting</span> : isMain && (applicationStage(r.status)==="call_scheduled" || r.status==="approved") ? <button className="ok" onClick={()=>approveHost(r)}>{r.status==="approved" ? "Create host profile" : "Approve as host 🎉"}</button> : !isMain && applicationStage(r.status)==="call_scheduled" ? <span className="muted">A main admin approves hosts</span> : null}
        {(NEXT[applicationStage(r.status)] ?? []).map(([s,l])=><button key={s} disabled={updatingUi} onClick={()=>update(r.id,s==="call_scheduled" && notes[r.id]!==undefined ? {status:s,team_note:notes[r.id].trim() || null} : {status:s})}>{l}</button>)}</div></div>}</Modal>
      <ApproveHostDialog app={approving} onClose={() => setApproving(null)} onSent={() => { setApproving(null); load(); window.dispatchEvent(new Event("host-applications-changed")); }} />
    </motion.section>
  );
}
