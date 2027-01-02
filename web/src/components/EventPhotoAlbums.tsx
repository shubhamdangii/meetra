"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import { Modal } from "./admin/shared";
import { eventPhotoPath, normalizeDriveFolder, validPhotoRef, type AlbumAccess, type AlbumListItem, type PublishResult } from "@/lib/event-photo-albums";
import styles from "./EventPhotoAlbums.module.css";

function useAlbumAccess(planRef: string, enabled = true) {
  const auth = useAuth();
  const account = auth.session?.user.id;
  const client = auth.client;
  const key = (account ?? "") + ":" + planRef;
  const seq = useRef(0);
  const [result,setResult] = useState<{key:string; data:AlbumAccess|null; error:boolean}>();
  const refresh = useCallback(async () => {
    const generation = ++seq.current;
    if (!enabled || !client || !account || !validPhotoRef(planRef)) return null;
    try {
      const {data,error} = await client.rpc("get_event_photo_album",{p_ref:planRef});
      if (generation !== seq.current) return null;
      if (error || !data) { setResult({key,data:null,error:true}); return null; }
      const value = data as AlbumAccess;
      setResult({key,data:value,error:false});
      return value;
    } catch {
      if (generation === seq.current) setResult({key,data:null,error:true});
      return null;
    }
  },[account,client,enabled,key,planRef]);
  useEffect(() => {
    void refresh();
    const update = () => { if (!document.hidden) void refresh(); };
    window.addEventListener("focus",update);
    document.addEventListener("visibilitychange",update);
    return () => { ++seq.current; window.removeEventListener("focus",update); document.removeEventListener("visibilitychange",update); };
  },[refresh]);
  return {auth,refresh,data:enabled && result?.key === key ? result.data : null,error:enabled && result?.key === key && result.error,loading:enabled && result?.key !== key};
}

export function EventPhotoAlbumButton({planRef}:{planRef:string}) {
  const auth = useAuth();
  const [open,setOpen] = useState(false);
  const closeEditor = useCallback(() => setOpen(false), []);
  return <>
    <button type="button" className="btn btn-white btn-sm" onClick={() => setOpen(true)}>📸 Share event photos</button>
    {open && <AlbumEditor key={(auth.session?.user.id ?? "")+":"+planRef} planRef={planRef} close={closeEditor} />}
  </>;
}

function AlbumEditor({planRef,close}:{planRef:string;close:()=>void}) {
  const {auth,data,error,loading,refresh} = useAlbumAccess(planRef);
  const [value,setValue] = useState<string|null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [failed,setFailed] = useState(false);
  const [confirmAction,setConfirmAction] = useState<"publish"|"remove"|null>(null);
  const input = value ?? data?.album?.drive_url ?? "";
  const folder = normalizeDriveFolder(input);
  const current = data?.album?.drive_url ?? null;
  async function save(remove:boolean) {
    if (!auth.client || !data?.can_manage || busy || (!remove && !folder)) return;
    setBusy(true); setMessage(""); setFailed(false); setConfirmAction(null);
    try {
      const {data:response,error:err} = await auth.client.rpc("publish_event_photo_album",{
        p_ref:planRef,p_drive_url:remove?null:folder,p_expected_revision:data.revision??0
      });
      if (err || !response) {
        setFailed(true); setMessage("Could not save. Your album may have changed or your access may have been removed. Refresh and try again.");
        await refresh(); return;
      }
      const r = response as PublishResult;
      setValue(null);
      setMessage(!r.changed?"No change; no duplicate notifications sent.":remove?"Album unpublished.":"Album shared with "+r.notified+" eligible member(s).");
      await refresh();
    } catch { setMessage("Could not save. Please try again."); setFailed(true); }
    finally {setBusy(false);}
  }
  const dismiss = useCallback(() => { if (!busy) close(); }, [busy, close]);
  return <Modal open onClose={dismiss} title="Share event photos">
    {loading ? <p>Checking event permissions…</p> : error ? <div role="alert">Could not load event photos. <button className="btn btn-white btn-sm" onClick={() => void refresh()}>Retry</button></div> :
      !data?.can_manage ? <p>Only this event’s assigned host or an authorised admin can share photos.</p> :
      <div className={styles.editor}>
        <p><strong>{data.title}</strong> · {data.recipient_count ?? 0} eligible members</p>
        <p>Upload photos to a Google Drive folder and paste its folder link below. Only eligible event members can open the private Minglos album. Set Drive sharing permissions separately; do not use public sharing for private photos.</p>
        <label htmlFor="event-photo-folder">Google Drive folder link</label>
        <input id="event-photo-folder" type="url" autoComplete="off" placeholder="https://drive.google.com/drive/folders/…" value={input} disabled={busy} onChange={e=>{setValue(e.target.value);setConfirmAction(null);setMessage("");}} />
        {input && !folder && <p className={styles.error} role="alert">Enter a valid HTTPS Google Drive folder link.</p>}
        {current && <p>Album already published. Replacing the folder notifies eligible members again. Removing it stops access through Minglos.</p>}
        {confirmAction ? <div className={styles.panel} role="group" aria-label="Confirm album change">
          <p>{confirmAction==="remove"?"Unpublish this album? Existing notifications will no longer open it.":"Publish the folder and notify eligible event members now?"}</p>
          <div className={styles.actions}><button className="btn btn-ink btn-sm" disabled={busy} onClick={()=>void save(confirmAction==="remove")}>Confirm {confirmAction==="remove"?"remove":"publish"}</button><button className="btn btn-white btn-sm" onClick={()=>setConfirmAction(null)}>Cancel</button></div>
        </div> : <div className={styles.actions}>
          <button className="btn btn-sun" disabled={busy || !folder || folder===current} onClick={()=>setConfirmAction("publish")}>{busy?"Saving…":current?"Replace and notify":"Publish and notify"}</button>
          {current && <button className="btn btn-white btn-sm" disabled={busy} onClick={()=>setConfirmAction("remove")}>Unpublish</button>}
        </div>}
        {message && <p role={failed?"alert":"status"} className={failed?styles.error:undefined}>{message}</p>}
      </div>}
  </Modal>;
}

export function EventPhotoAlbumLink({planRef}:{planRef:string}) {
  const {data} = useAlbumAccess(planRef);
  return data?.album && (data.eligible || data.can_manage) ? <Link className="btn btn-white btn-sm" href={eventPhotoPath(planRef)}>📸 View event photos</Link> : null;
}

export function MyEventPhotoAlbums() {
  const auth = useAuth();
  const account = auth.session?.user.id;
  const client = auth.client;
  const [snapshot,setSnapshot] = useState<{account:string; rows:AlbumListItem[]}>();
  useEffect(()=>{
    if (!account || !client) return;
    let active = true; let latest=0;
    const update=async()=>{
      const seq=++latest;
      try {
        const {data,error}=await client.rpc("my_event_photo_albums");
        if(active && seq===latest) setSnapshot({account,rows:error?[]:(data??[]) as AlbumListItem[]});
      } catch { if(active && seq===latest) setSnapshot({account,rows:[]}); }
    };
    void update();
    const refresh=()=>{if(!document.hidden) void update();};
    const timer=window.setInterval(refresh,30000);
    window.addEventListener("focus",refresh);
    return ()=>{active=false;clearInterval(timer);window.removeEventListener("focus",refresh);};
  },[account,client]);
  if (!account || snapshot?.account!==account || !snapshot.rows.length) return null;
  return <section className={styles.panel} aria-label="Your private event photos"><h2>📸 Your event photos</h2>
    <div className={styles.list}>{snapshot.rows.map(row=><Link key={row.plan_ref} className={styles.item} href={eventPhotoPath(row.plan_ref)}><span><strong>{row.title}</strong><small>Private event album</small></span><span>View photos →</span></Link>)}</div>
  </section>;
}

export function EventPhotoAlbumViewer({planRef}:{planRef:string}) {
  const {auth,data,error,loading,refresh} = useAlbumAccess(planRef);
  const [busy,setBusy] = useState(false);
  const [failed,setFailed] = useState(false);
  async function openDrive() {
    setBusy(true);setFailed(false);
    try {
      const latest=await refresh();
      const url=latest?.album && (latest.eligible || latest.can_manage) ? normalizeDriveFolder(latest.album.drive_url):null;
      if (url) window.location.assign(url);
      else setFailed(true);
    } catch {setFailed(true);}
    finally {setBusy(false);}
  }
  return <section className={styles.page} data-ui-polish="album">
    <Link href="/saved/" className="btn btn-white btn-sm">‹ Your plans</Link>
    <div className={styles.panel}>
      <h1>Event photos</h1>
      {!validPhotoRef(planRef)?<p>This album link is invalid.</p>:
      !auth.ready?<p>Checking your account…</p>:
      !auth.session?<><p>Log in with the Minglos account that booked this event to access private photos.</p><button className="btn btn-sun" onClick={()=>auth.requireLogin(eventPhotoPath(planRef))}>Log in</button></>:
      loading?<p>Checking your booking…</p>:
      error?<p role="alert">Could not load this album. <button className="btn btn-white btn-sm" onClick={()=>void refresh()}>Retry</button></p>:
      !data?.album || !(data.eligible || data.can_manage)?<p>This album is unavailable for your account.</p>:
      <><h2>{data.title}</h2><p>Your private event album is ready. Photos open in Google Drive, which may require access with your Google account.</p>
        <button className="btn btn-sun" onClick={()=>void openDrive()} disabled={busy}>{busy?"Checking access…":"Open Google Drive"}</button>
        {failed && <p role="alert" className={styles.error}>Access could not be verified. Please try again.</p>}
      </>}
    </div>
  </section>;
}
