"use client";
import { useRef, useState } from "react";
import { useAuth } from "../AuthProvider";
import { useApp } from "../AppProvider";
import { compressImage, MAX_ORIGINAL_MB } from "@/lib/imageCompress";
import { useRpc } from "./shared";

type Preview = { id: number; url: string };
export default function EventPreviewPhotos({ planRef, planId }: { planRef: string; planId: number }) {
  const { client } = useAuth();
  const { toast } = useApp();
  const photos = useRpc<Preview[]>("event_preview_photos", { p_ref: planRef });
  const input = useRef<HTMLInputElement>(null);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function upload(files: FileList | null) {
    if (!client || !files?.length || lock.current || !photos.data) return;
    lock.current = true; setBusy(true); setError("");
    try {
      const room = Math.max(0, 8 - photos.data.length);
      if (files.length > room) throw new Error(`You can add ${room} more preview photos.`);
      for (const file of Array.from(files)) {
        const img = await compressImage(file, "event");
        const path = `previews/${planId}/${Date.now()}-${crypto.randomUUID()}.${img.ext}`;
        const saved = await client.storage.from("event-media").upload(path, img.blob, {contentType:img.type,cacheControl:"31536000"});
        if (saved.error) throw new Error(saved.error.message);
        const url = client.storage.from("event-media").getPublicUrl(path).data.publicUrl;
        const result = await client.rpc("add_event_preview_photo", {p_ref:planRef,p_url:url});
        if (result.error) throw new Error(result.error.message);
      }
      toast("Preview photos saved");
    } catch (e) {setError((e as Error).message);}
    finally {lock.current=false;setBusy(false);if(input.current)input.current.value="";void photos.reload();}
  }
  async function remove(id:number) {
    if (!client || lock.current) return;
    lock.current=true;setBusy(true);setError("");
    try {
      const r=await client.rpc("remove_event_preview_photo",{p_ref:planRef,p_id:id});
      if(r.error) throw new Error(r.error.message);
      if(!r.data) throw new Error("Photo not found.");
    } catch(e) {setError((e as Error).message);}
    finally {lock.current=false;setBusy(false);void photos.reload();}
  }
  return <section className="adm-note" aria-label="Event preview photos">
    <b>Event preview photos ({photos.data?.length ?? 0}/8)</b>
    <p className="muted">Optional promotional pictures for this event only. They will not appear as actual meetup memories.</p>
    {photos.error && <p role="alert">Preview photos could not load. <button type="button" onClick={()=>void photos.reload()}>Retry</button></p>}
    <div className="img-grid">{photos.data?.map(p=><div key={p.id} style={{minWidth:0}}><img src={p.url} alt="Event preview" width={112} height={84} loading="lazy" style={{objectFit:"cover",maxWidth:"100%",borderRadius:8}}/><button type="button" disabled={busy} onClick={()=>void remove(p.id)}>Remove preview</button></div>)}</div>
    <input ref={input} type="file" multiple hidden accept="image/jpeg,image/png,image/webp" onChange={e=>void upload(e.target.files)} aria-label="Upload preview photos"/>
    <button type="button" className="btn btn-white btn-sm" disabled={busy||!client||!photos.data||photos.data.length>=8} onClick={()=>input.current?.click()}>{busy?"Processing…":"Add preview photos"}</button>
    <small className="muted">Automatically compressed. JPG, PNG or WebP up to {MAX_ORIGINAL_MB} MB each.</small>
    {error&&<p role="alert">{error}</p>}
  </section>
}
