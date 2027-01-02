"use client";
// The gate is a convenience; database policies enforce MFA independently.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "../AuthProvider";
import { useApp } from "../AppProvider";
import { fmtDT } from "./shared";
import { CONFIG, IS_STAGING } from "@/lib/config";
import { canUseStagingQaAdmin } from "./staging-access";

type Status = { eligible:boolean; unlocked:boolean; enforced:boolean; expires_at:string|null; recent:boolean };
type Factor = { id:string; friendly_name?:string; status:string };
type Enrollment = { id:string; qr:string; secret:string };
type DeviceFlow = {operation:"add"|"remove"; target?:string; existing:string; pending?:{id:string;qr:string}};
type Active = { session_id:string; verified_at:string; current_session:boolean };
type History = { action:string; created_at:string };
const asOne = <T,>(data: unknown): T | null => (Array.isArray(data) ? data[0] : data) as T | null;

const ACTIVITY_PAGE_SIZE = 5;
const activityLabels: Record<string, {label:string; tone:string}> = {
  new_session: {label:"New admin session",tone:"positive"},
  verified: {label:"Authenticator verified",tone:"positive"},
  locked: {label:"Session locked",tone:"neutral"},
  revoked: {label:"Session revoked",tone:"attention"},
  authenticator_added: {label:"Authenticator added",tone:"positive"},
  authenticator_removed: {label:"Authenticator removed",tone:"attention"},
};

class VerificationFeedback extends Error {}

function SecurityActivity({history,loading,failed,onRetry}:{history:History[];loading:boolean;failed:boolean;onRetry:()=>void}) {
  const [page,setPage]=useState(0);
  const totalPages=Math.max(1,Math.ceil(history.length/ACTIVITY_PAGE_SIZE));
  const current=Math.min(page,totalPages-1);
  const start=current*ACTIVITY_PAGE_SIZE;
  useEffect(()=>{setPage(p=>Math.min(p,totalPages-1))},[totalPages]);
  return <section className="admin-security-panel admin-security-activity" aria-labelledby="security-activity-heading">
    <div className="admin-security-activity-head">
      <div><h3 id="security-activity-heading">Security activity</h3><p className="muted">Latest 30 events · India time</p></div>
      {!loading && !failed && <span className="admin-security-activity-count">{history.length} events</span>}
    </div>
    {loading ? <p className="admin-security-activity-empty" role="status">Loading activity…</p> :
      failed ? <div className="admin-security-activity-empty"><p role="alert">Could not load security activity.</p><button type="button" className="btn btn-white btn-sm" onClick={onRetry}>Retry activity</button></div> :
      !history.length ? <p className="admin-security-activity-empty">No security activity yet.</p> :
      <>
        <ol className="admin-security-activity-list" aria-label="Recent security events">
          {history.slice(start,start+ACTIVITY_PAGE_SIZE).map((event,i)=>{
            const item=activityLabels[event.action]??{label:event.action.replace(/_/g," "),tone:"neutral"};
            return <li className="admin-security-activity-row" key={event.created_at+event.action+(start+i)}>
              <span className={"admin-security-activity-dot "+item.tone} aria-hidden="true"/>
              <div><strong>{item.label}</strong><time dateTime={event.created_at}>{fmtDT(event.created_at)} · {new Date(event.created_at).toLocaleDateString("en-IN",{year:"numeric",timeZone:"Asia/Kolkata"})}</time></div>
            </li>;
          })}
        </ol>
        <div className="admin-security-activity-foot">
          <span role="status" aria-live="polite">Showing {start+1}–{Math.min(start+ACTIVITY_PAGE_SIZE,history.length)} of {history.length}</span>
          {totalPages>1 && <nav aria-label="Security activity pagination">
            <button type="button" disabled={current===0} onClick={()=>setPage(current-1)} aria-label="Previous activity page">‹ Prev</button>
            <button type="button" disabled={current===totalPages-1} onClick={()=>setPage(current+1)} aria-label="Next activity page">Next ›</button>
          </nav>}
        </div>
      </>}
  </section>;
}

const SESSION_PAGE_SIZE = 5;

function ActiveAdminSessions({sessions,loading,failed,busy,recent,onRetry,onRevoke}:{sessions:Active[];loading:boolean;failed:boolean;busy:boolean;recent:boolean;onRetry:()=>void;onRevoke:(session:Active)=>void}) {
  const [page,setPage]=useState(0);
  // The current session appears first; other sessions keep the server's newest-first order.
  const ordered=[...sessions].sort((a,b)=>Number(b.current_session)-Number(a.current_session));
  const totalPages=Math.max(1,Math.ceil(ordered.length/SESSION_PAGE_SIZE));
  const current=Math.min(page,totalPages-1);
  const start=current*SESSION_PAGE_SIZE;
  useEffect(()=>{setPage(p=>Math.min(p,totalPages-1))},[totalPages]);
  return <section className="admin-security-panel admin-security-activity admin-security-sessions" aria-labelledby="active-admin-sessions-heading">
    <div className="admin-security-activity-head">
      <div><h3 id="active-admin-sessions-heading">Active admin sessions</h3><p className="muted">Verified admin access · India time</p></div>
      {!loading && !failed && <span className="admin-security-activity-count">{sessions.length} {sessions.length===1?"session":"sessions"}</span>}
    </div>
    {loading ? <p className="admin-security-activity-empty" role="status">Loading sessions…</p> :
      failed ? <div className="admin-security-activity-empty"><p role="alert">Could not load active admin sessions.</p><button type="button" className="btn btn-white btn-sm" onClick={onRetry}>Retry sessions</button></div> :
      !ordered.length ? <p className="admin-security-activity-empty">No active sessions found.</p> :
      <>
        <ul className="admin-security-activity-list" aria-label="Active sessions">
          {ordered.slice(start,start+SESSION_PAGE_SIZE).map(s=><li className={"admin-security-activity-row admin-security-session-row"+(s.current_session?" is-current":"")} key={s.session_id}>
            <span className={"admin-security-activity-dot "+(s.current_session?"positive":"neutral")} aria-hidden="true"/>
            <div className="admin-security-session-info">
              <strong>{s.current_session?"This session":"Other session"}</strong>
              <time dateTime={s.verified_at}>Verified {fmtDT(s.verified_at)}</time>
              {s.current_session && <span className="admin-security-session-current">Current</span>}
            </div>
            <button type="button" className="admin-security-session-action" disabled={busy || (!s.current_session && !recent)} onClick={()=>onRevoke(s)}>{s.current_session?"Sign out":"Revoke"}</button>
          </li>)}
        </ul>
        {!recent && ordered.some(s=>!s.current_session) && <p className="admin-security-sessions-hint">Verify again to revoke another session.</p>}
        <div className="admin-security-activity-foot">
          <span role="status" aria-live="polite">Showing {start+1}–{Math.min(start+SESSION_PAGE_SIZE,ordered.length)} of {ordered.length}</span>
          {totalPages>1 && <nav aria-label="Active sessions pagination">
            <button type="button" disabled={current===0 || busy} onClick={()=>setPage(current-1)} aria-label="Previous sessions page">‹ Prev</button>
            <button type="button" disabled={current===totalPages-1 || busy} onClick={()=>setPage(current+1)} aria-label="Next sessions page">Next ›</button>
          </nav>}
        </div>
      </>}
  </section>;
}

export function AdminSecurityGate({children}:{children:ReactNode}) {
  const { client,session,team,ready,logout }=useAuth();
  const {toast}=useApp();
  const uid=session?.user.id;
  const hasTeam=!!team;
  let sid="";
  try { const raw=session?.access_token.split(".")[1]??""; sid=JSON.parse(atob(raw.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(raw.length/4)*4,"="))).session_id??""; } catch { /* Server validates all security claims. */ }
  const scope=uid?uid+":"+sid:null;
  const [status,setStatus]=useState<Status|null>(null);
  const [checkedFor,setCheckedFor]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [statusError,setStatusError]=useState("");
  const [open,setOpen]=useState(false);
  const [busy,setBusy]=useState(false);
  const [factors,setFactors]=useState<Factor[]>([]);
  const [factor,setFactor]=useState("");
  const [enrollment,setEnrollment]=useState<Enrollment|null>(null);
  const [code,setCode]=useState("");
  const [deviceFlow,setDeviceFlow]=useState<DeviceFlow|null>(null);
  const [deviceCode,setDeviceCode]=useState("");
  const [deviceNotice,setDeviceNotice]=useState("");
  const [sessions,setSessions]=useState<Active[]>([]);
  const [sessionsLoading,setSessionsLoading]=useState(true);
  const [sessionsFailed,setSessionsFailed]=useState(false);
  const [history,setHistory]=useState<History[]>([]);
  const [historyLoading,setHistoryLoading]=useState(true);
  const [historyFailed,setHistoryFailed]=useState(false);
  const dialogRef=useRef<HTMLElement>(null);
  const lock=useRef(false);
  const seq=useRef(0);
  const load=useCallback(async(force=false)=>{
    if(!client || !scope || !hasTeam || (lock.current && !force))return;
    const n=++seq.current;
    const r=await client.rpc("admin_security_status");
    if(n!==seq.current)return;
    if(r.error){setStatus(null);setStatusError("Could not verify admin security. Retry or contact the project owner.");}
    else {setStatus(asOne<Status>(r.data));setStatusError("");}
    setCheckedFor(scope);
    return r.error?null:asOne<Status>(r.data);
  },[client,scope,hasTeam]);
  useEffect(()=>{
    setStatus(null);setCheckedFor(null);setError("");setStatusError("");setCode("");setDeviceFlow(null);setDeviceCode("");setDeviceNotice("");setEnrollment(null);setFactors([]);setFactor("");setSessions([]);setSessionsLoading(true);setSessionsFailed(false);setHistory([]);setHistoryLoading(true);setHistoryFailed(false);setOpen(false);
    if(!client || !scope || !hasTeam)return;
    void load().catch(()=>setStatusError("Could not verify admin security."));
    const tick=setInterval(()=>void load().catch(()=>setStatus(null)),15000);
    const focus=()=>void load().catch(()=>setStatus(null));
    window.addEventListener("focus",focus);
    const request=()=>{setOpen(true);focus();};
    window.addEventListener("admin-security-verify",request);
    window.addEventListener("admin-security-recheck",focus);
    return()=>{++seq.current;clearInterval(tick);window.removeEventListener("focus",focus);window.removeEventListener("admin-security-verify",request);window.removeEventListener("admin-security-recheck",focus)};
  },[client,scope,hasTeam,load]);
  const valid=checkedFor===scope && !!status?.unlocked && !!status.expires_at && Date.parse(status.expires_at)>Date.now();
  useEffect(()=>{
    if(!valid || !status?.expires_at)return;
    const timer=setTimeout(()=>{setStatus(s=>s?{...s,unlocked:false}:null);setOpen(false);setDeviceFlow(null);setDeviceCode("")},Math.max(0,Date.parse(status.expires_at)-Date.now()+100));
    return()=>clearTimeout(timer);
  },[valid,status?.expires_at]);
  useEffect(()=>{
    if(!open || !valid)return;
    const prev=document.activeElement as HTMLElement|null;
    const panel=dialogRef.current;
    const frame=requestAnimationFrame(()=>panel?.querySelector<HTMLElement>("button")?.focus());
    const key=(e:KeyboardEvent)=>{
      if(e.key==="Escape" && !lock.current && !deviceFlow){setOpen(false);setCode("");setEnrollment(null);setDeviceFlow(null);setDeviceCode("");return}
      if(e.key!=="Tab" || !panel)return;
      const items=[...panel.querySelectorAll<HTMLElement>("button:not([disabled]),input:not([disabled]),select:not([disabled]),a[href],summary")].filter(x=>x.getClientRects().length);
      if(!items.length)return;
      const first=items[0],last=items[items.length-1];
      if(e.shiftKey && (document.activeElement===first || !panel.contains(document.activeElement))){e.preventDefault();last.focus()}
      else if(!e.shiftKey && (document.activeElement===last || !panel.contains(document.activeElement))){e.preventDefault();first.focus()}
    };
    document.addEventListener("keydown",key);
    return()=>{cancelAnimationFrame(frame);document.removeEventListener("keydown",key);if(prev?.isConnected)prev.focus()};
  },[open,valid,deviceFlow]);
  const factorsLoad=useCallback(async()=>{
    if(!client)return;
    const r=await client.auth.mfa.listFactors();
    if(r.error)throw r.error;
    const verified=r.data.totp.filter(f=>f.status==="verified");
    setFactors(verified);setFactor(old=>verified.some(f=>f.id===old)?old:verified[0]?.id??"");
  },[client]);
  useEffect(()=>{
    if(!hasTeam || !status?.eligible || (valid && !open))return;
    void factorsLoad().catch(()=>setError("Could not load authenticator factors. Retry."));
  },[hasTeam,status?.eligible,valid,open,factorsLoad]);
  const securityData=useCallback(async()=>{
    if(!client)return;
    setHistoryLoading(true);setHistoryFailed(false);setSessionsLoading(true);setSessionsFailed(false);
    try {
      const [s,h]=await Promise.all([client.rpc("admin_security_sessions"),client.rpc("admin_security_history")]);
      if(s.error){setSessions([]);setSessionsFailed(true)}
      else setSessions(s.data??[]);
      if(h.error){setHistory([]);setHistoryFailed(true)}
      else setHistory(h.data??[]);
    } catch {
      setHistory([]);setHistoryFailed(true);setSessions([]);setSessionsFailed(true);
    } finally {setHistoryLoading(false);setSessionsLoading(false)}
  },[client]);
  useEffect(()=>{if(valid && open)void securityData().catch(()=>setError("Could not load active admin sessions."))},[valid,open,securityData]);
  async function action(fn:()=>Promise<void>){
    if(lock.current)return;
    lock.current=true;++seq.current;setBusy(true);setError("");
    try{await fn()}catch(e){setError(e instanceof VerificationFeedback?e.message:"Verification could not be completed. Check the authenticator code or connection and try again.");}
    finally{lock.current=false;setBusy(false)}
  }
  async function enroll(){
    if(!client || enrollment || factors.length)return;
    await action(async()=>{
      // Remove only abandoned unverified TOTP enrollments for this signed-in account.
      const r=await client.auth.mfa.listFactors();if(r.error)throw r.error;
      if(r.data.totp.some(f=>f.status==="verified")){await factorsLoad();return}
      for(const f of r.data.all.filter(f=>f.factor_type==="totp" && f.status==="unverified")){
        const removed=await client.auth.mfa.unenroll({factorId:f.id});if(removed.error)throw removed.error;
      }
      const e=await client.auth.mfa.enroll({factorType:"totp",friendlyName:"Minglos admin"});
      if(e.error)throw e.error;
      setEnrollment({id:e.data.id,qr:e.data.totp.qr_code,secret:e.data.totp.secret});
      setFactor(e.data.id);
    });
  }
  // A successful GoTrue challenge can race the access token used by PostgREST.
  // Only refresh after a verified code; the DB must still authorize the same session.
  async function unlockVerifiedCode(){
    if(!client)throw new Error("Missing client");
    for(let attempt=0;attempt<2;attempt++){
      const grant=await client.rpc("admin_security_unlock");
      if(grant.error?.message.includes("Session revoked")){
        await load(true);
        throw new VerificationFeedback("This admin session was revoked. Sign in again.");
      }
      const retryable=(!grant.error && !grant.data) ||
        (grant.error?.code==="42501" && grant.error.message.includes("Fresh authenticator verification required"));
      if(!grant.error && grant.data){
        const verified=await load(true);
        if(verified?.eligible && verified.unlocked && verified.recent)return;
        // A replayed old timestamp might return true for an existing, non-recent grant.
      }else if(!retryable)throw new VerificationFeedback("Code accepted, but admin access could not be confirmed. Check your connection and try again.");
      if(attempt===0){
        const refreshed=await client.auth.refreshSession();
        if(refreshed.error || !refreshed.data.session)break;
      }
    }
    await load(true).catch(()=>setStatus(null));
    throw new VerificationFeedback("Code accepted, but fresh admin access could not be confirmed. Wait for a new code and try again.");
  }
  async function verify(){
    if(!client || !factor || deviceFlow || !/^\d{6}$/.test(code))return;
    await action(async()=>{
      const r=await client.auth.mfa.challengeAndVerify({factorId:factor,code});
      setCode("");
      if(r.error)throw r.error;
      // Once the factor is verified, never leave its enrollment secret in the UI.
      setEnrollment(null);
      await unlockVerifiedCode();
      setOpen(false);
      toast("Admin access verified");
      void factorsLoad().catch(()=>setError("Refresh to see your authenticator list."));
    });
  }
  async function beginDevice(operation:"add"|"remove",target?:string){
    if(!client || !valid || deviceFlow || busy || (operation==="add" ? factors.length!==1 : factors.length<2))return;
    const existing=factors.find(f=>f.id!==target)?.id;
    if(!existing)return;
    await action(async()=>{
      const r=await client.rpc("admin_mfa_begin",{p_operation:operation});
      if(r.error || !r.data)throw r.error??new Error("Denied");
      setDeviceCode("");setDeviceNotice("");setDeviceFlow({operation,target,existing});
    });
  }
  async function submitDevice(){
    if(!client || !valid || !deviceFlow || !/^\d{6}$/.test(deviceCode))return;
    const flow=deviceFlow;
    await action(async()=>{
      const currentCode=deviceCode;setDeviceCode("");
      if(flow.pending){
        const verified=await client.auth.mfa.challengeAndVerify({factorId:flow.pending.id,code:currentCode});
        if(verified.error)throw verified.error;
        setDeviceFlow(null);
        const grant=await client.rpc("admin_security_unlock");
        if(grant.error || !grant.data)throw grant.error??new Error("Denied");
        setDeviceNotice("Backup authenticator verified. Keep it on a separate trusted device.");
        await factorsLoad();await load(true);await securityData();
        return;
      }
      const verified=await client.auth.mfa.challengeAndVerify({factorId:flow.existing,code:currentCode});
      if(verified.error)throw verified.error;
      const grant=await client.rpc("admin_security_unlock");
      if(grant.error || !grant.data)throw grant.error??new Error("Denied");
      if(flow.operation==="remove"){
        if(!flow.target)throw new Error("Missing target");
        const allowed=await client.rpc("admin_mfa_authorize",{p_operation:"remove",p_factor_id:flow.target});
        if(allowed.error || !allowed.data)throw allowed.error??new Error("Denied");
        const removed=await client.auth.mfa.unenroll({factorId:flow.target});
        if(removed.error)throw removed.error;
        setDeviceFlow(null);setStatus(null);await logout();return;
      }
      // GoTrue only creates an unverified factor here. The database guard requires
      // a factor-specific, short-lived permission before this factor can be verified.
      const e=await client.auth.mfa.enroll({factorType:"totp",friendlyName:"Minglos backup "+Date.now()});
      if(e.error)throw e.error;
      const allowed=await client.rpc("admin_mfa_authorize",{p_operation:"add",p_factor_id:e.data.id});
      if(allowed.error || !allowed.data){
        await client.auth.mfa.unenroll({factorId:e.data.id});
        throw allowed.error??new Error("Denied");
      }
      setDeviceFlow({...flow,pending:{id:e.data.id,qr:e.data.totp.qr_code}});
      await load(true);
    });
  }
  async function cancelDevice(){
    const pending=deviceFlow?.pending?.id;
    setDeviceFlow(null);setDeviceCode("");
    if(client && pending)await action(async()=>{const r=await client.auth.mfa.unenroll({factorId:pending});if(r.error)throw r.error;});
  }
  async function revoke(s:Active){
    if(!client || !window.confirm(s.current_session?"End this admin session and sign out?":"Revoke this admin session?"))return;
    await action(async()=>{
      const r=await client.rpc("admin_security_revoke",{p_session_id:s.session_id});
      if(r.error)throw r.error;
      if(s.current_session){setStatus(null);await logout();return}
      await securityData();
    });
  }
  if(!ready)return <section data-page-pending="true" className="wrap admin-security-page"><p>Checking your admin access…</p></section>;
  if(!session || !team)return <>{children}</>;
  if(checkedFor!==scope || !status || !status.eligible)return <section data-page-pending={!statusError && !error && (checkedFor!==scope || !status) ? "true" : undefined} className="wrap admin-security-page"><h1>Admin security</h1><p role="alert">{statusError || error || (status && !status.eligible ? "Admin access is not available for this account." : "Checking your admin access…")}</p><button className="btn btn-white" onClick={()=>void load().catch(()=>setError("Could not verify admin access."))}>Retry</button><button className="btn btn-white" onClick={()=>void logout()}>Sign out</button></section>;
  // The server status and current team/session check above must succeed first.
  const stagingQaAccess=canUseStagingQaAdmin(IS_STAGING,CONFIG.supabaseUrl,session.user.email,status.eligible,status.enforced);
  if(!valid && stagingQaAccess && !open)return <>{children}</>;
  const verifyPanel=<section className="admin-security-panel">
    <h2>{valid?"Verify again":"Unlock admin access"}</h2>
    <p>{valid?"Recent verification is required for financial and team changes.":"Use the six-digit code from your authenticator app. Admin access expires after 30 minutes."}</p>
    {!factors.length && !enrollment && <button className="btn btn-ink" disabled={busy} onClick={enroll}>Set up authenticator</button>}
    {enrollment && <div className="admin-security-enrollment"><p>Scan this QR code in your authenticator app, or enter the setup key manually. Do not share the setup key.</p>
      {/* eslint-disable-next-line @next/next/no-img-element */}<img alt="Authenticator enrollment QR code" src={enrollment.qr} width={180} height={180}/>
      <details><summary>Manual setup key</summary><code>{enrollment.secret}</code></details></div>}
    {factors.length>1 && <label>Authenticator<select className="select" value={factor} onChange={e=>setFactor(e.target.value)}>{factors.map(f=><option key={f.id} value={f.id}>{f.friendly_name || "Authenticator"}</option>)}</select></label>}
    {!!factor && <form onSubmit={e=>{e.preventDefault();void verify()}}><label htmlFor="admin-auth-code">Authenticator code</label><input id="admin-auth-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,""))} placeholder="000000" required pattern="[0-9]{6}" disabled={busy}/><button className="btn btn-ink" disabled={busy || !!deviceFlow || code.length!==6}>{busy?"Verifying…":"Verify authenticator"}</button></form>}
    <button className="btn btn-white" disabled={busy || !!deviceFlow} onClick={()=>void factorsLoad().catch(()=>setError("Could not load factors."))}>Reload authenticators</button>
    <p className="muted">Lost your authenticator? Contact the project owner for identity-verified recovery. There is no bypass code.</p>
  </section>;
  if(!valid)return <section className="wrap admin-security-page"><h1>Admin security</h1>{!status.enforced && <p className="adm-note">Enrollment stage: database enforcement has not been activated yet.</p>}{error && <p role="alert">{error}</p>}{verifyPanel}{stagingQaAccess && <button className="btn btn-white" onClick={()=>{setOpen(false);setCode("");setEnrollment(null);setError("");}}>Back to testing</button>}<button className="btn btn-white" onClick={()=>void logout()}>Sign out</button></section>;
  return <>{children}
    {open && <div className="admin-security-backdrop"><section ref={dialogRef} role="dialog" aria-modal="true" aria-label="Admin security" className="admin-security-dialog"><div className="admin-security-heading"><h2>Admin security</h2><button className="btn btn-white btn-sm" disabled={busy || !!deviceFlow} onClick={()=>{setOpen(false);setEnrollment(null);setCode("");setDeviceFlow(null);setDeviceCode("")}}>Close</button></div>
      <p>{status.enforced?"Database enforcement active.":"Enrollment stage: database enforcement is not yet active."}</p><p>Verified until {fmtDT(status.expires_at!)}.</p>{error && <p role="alert">{error}</p>}{verifyPanel}
      <section className="admin-security-panel"><h3>Trusted authenticators</h3>
        <p className="muted">Keep a backup on a separate device. Adding or removing a device requires a new code from an existing authenticator.</p>
        {factors.map((f,i)=><div className="admin-security-session" key={f.id}><span>{f.friendly_name || "Authenticator "+(i+1)}<small>Verified</small></span>{factors.length>1 && !deviceFlow && <button className="btn btn-white btn-sm" disabled={busy} onClick={()=>void beginDevice("remove",f.id)}>Remove</button>}</div>)}
        {deviceNotice && <p role="status">{deviceNotice}</p>}
        {factors.length===1 && !deviceFlow && <button className="btn btn-ink" disabled={busy} onClick={()=>void beginDevice("add")}>Add backup authenticator</button>}
        {factors.length>=2 && !deviceFlow && <p className="muted">Both trusted authenticators are configured. Keep at least one verified device.</p>}
        {deviceFlow && <form onSubmit={e=>{e.preventDefault();void submitDevice()}}>
          {deviceFlow.pending ? <div className="admin-security-enrollment"><p>Scan this new QR code on your backup device. Do not share it. Verify within two minutes.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}<img alt="Backup authenticator QR code" src={deviceFlow.pending.qr} width={180} height={180}/></div> :
            <><p>{deviceFlow.operation==="remove"?"Verify with the device you intend to keep. You will be signed out after removal.":"Verify an existing authenticator before generating a new QR."}</p>
              <label>Existing authenticator<select className="select" value={deviceFlow.existing} disabled={busy} onChange={e=>{setDeviceFlow({...deviceFlow,existing:e.target.value});setDeviceCode("")}}>{factors.filter(f=>f.id!==deviceFlow.target).map(f=><option key={f.id} value={f.id}>{f.friendly_name||"Authenticator"}</option>)}</select></label></>}
          <label htmlFor="admin-device-code">{deviceFlow.pending?"Backup authenticator code":"Existing authenticator code"}</label>
          <input id="admin-device-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={deviceCode} onChange={e=>setDeviceCode(e.target.value.replace(/\D/g,""))} placeholder="000000" required pattern="[0-9]{6}" disabled={busy}/>
          <button className="btn btn-ink" disabled={busy || deviceCode.length!==6}>{busy?"Verifying…":deviceFlow.pending?"Verify backup authenticator":deviceFlow.operation==="remove"?"Verify and remove":"Verify existing authenticator"}</button>
          <button type="button" className="btn btn-white" disabled={busy} onClick={()=>void cancelDevice()}>Cancel</button>
        </form>}
      </section>
      <ActiveAdminSessions sessions={sessions} loading={sessionsLoading} failed={sessionsFailed} busy={busy} recent={status.recent} onRetry={()=>void securityData()} onRevoke={s=>void revoke(s)}/>
      <SecurityActivity history={history} loading={historyLoading} failed={historyFailed} onRetry={()=>void securityData()}/></section></div>}</>;
}
