"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useAuth } from "../AuthProvider";
import { chatHref, type RoomSummary } from "./CommunityChatLink";
import styles from "./chat.module.css";

type Member = { user_id: string; display_name: string; avatar_url: string | null; is_host: boolean };
type Room = Omit<RoomSummary, "unread"> & { members: Member[] };
type Message = { id: number; sender_id: string | null; sender_name: string; sender_avatar: string | null; body: string; created_at: string };
const fields = "id,sender_id,sender_name,sender_avatar,body,created_at";
const date = (value: string) => new Date(value).toLocaleString("en-IN", {day:"numeric",month:"short",hour:"numeric",minute:"2-digit",timeZone:"Asia/Kolkata"});
const PAGE = 50;

export default function ChatPage() {
  const { client, session, me, ready, requireLogin } = useAuth();
  const ref = useSearchParams().get("id");
  if (!ready) return <div className="wrap" role="status">Loading chat…</div>;
  if (!session) return <div className="wrap"><section className={styles.shell}><h1>Community chat</h1><p>Sign in to see your event groups.</p><button className="btn btn-ink" onClick={() => requireLogin(ref ? chatHref(ref) : "/chat/")}>Sign in</button></section></div>;
  if (!client || !me) return <div className="wrap">Chat is unavailable. Please refresh.</div>;
  return <div className="wrap"><Link prefetch={false} href={ref ? "/chat/" : "/saved/"}>← {ref ? "All chats" : "Your plans"}</Link>
    {ref ? <RoomView key={session.user.id + ":" + ref} client={client} planRef={ref} uid={me.id} /> : <Inbox key={session.user.id} client={client} />}</div>;
}

function Inbox({ client }: { client: SupabaseClient }) {
  const [rooms, setRooms] = useState<RoomSummary[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    const load = async () => {
      const r = await client.rpc("community_rooms");
      if (active) { setError(!!r.error); setRooms(r.error ? null : r.data as RoomSummary[]); }
    };
    void load(); const timer = setInterval(load, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [client]);
  const active = rooms?.filter(r => r.can_send) ?? [];
  const archived = rooms?.filter(r => !r.can_send) ?? [];
  const roomLink = (r: RoomSummary) => <Link prefetch={false} key={r.plan_ref} href={chatHref(r.plan_ref)} className={styles.room}><b>{r.title}</b><span>{r.can_send ? "Active" : "Read-only"}{r.unread ? ` · ${r.unread} unread` : ""}</span></Link>;
  return <section className={styles.shell}><h1>Community chats</h1><p>Private groups for your confirmed events.</p>
    {error ? <p role="alert">Could not load your groups. Retrying…</p> : rooms === null ? <p role="status">Loading…</p> : !rooms.length ? <p>No groups yet. Your confirmed event groups will appear here.</p> : <>
      <h2 className={styles.groupHeading}>Active chats · {active.length}</h2>{active.length ? active.map(roomLink) : <p>No active chats.</p>}
      {archived.length > 0 && <details className={styles.archive} open={active.length===0}><summary>Archived chats · {archived.length}</summary>{archived.map(roomLink)}</details>}
    </>}
  </section>;
}

function RoomView({ client, planRef, uid }: { client: SupabaseClient; planRef: string; uid: string }) {
  const [room, setRoom] = useState<Room | null>(null);
  const [blocks,setBlocks]=useState<string[]>([]);
  const [blockBusy,setBlockBusy]=useState(false);
  useEffect(()=>{let live=true;client.rpc("my_community_blocks").then(({data,error})=>{if(live&&!error&&Array.isArray(data))setBlocks(data);});return()=>{live=false};},[client]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [state, setState] = useState<"loading" | "ok" | "denied" | "error">("loading");
  const [draft, setDraft] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [more, setMore] = useState(true);
  const [olderBusy, setOlderBusy] = useState(false);
  const [report, setReport] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const oldest = useRef<number | null>(null);
  const active = useRef(false);
  const running = useRef(false);
  const generation = useRef(0);
  const log = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLFormElement>(null);
  const prependAnchor = useRef<{ height: number; top: number } | null>(null);
  const scrollNext = useRef(true);
  const readId = useRef(0);
  const markRead = useCallback((id: number) => {
    if (id <= readId.current || document.hidden) return;
    readId.current = id;
    void client.rpc("community_mark_read", { p_ref: planRef, p_last_id: id }).then(({ error }) => { if (error && readId.current === id) readId.current = 0; });
  }, [client, planRef]);
  const refresh = useCallback(async () => {
    if (!active.current || running.current) return;
    running.current = true;
    const gen = ++generation.current;
    try {
      const meta = await client.rpc("community_room", { p_ref: planRef });
      if (!active.current || generation.current !== gen) return;
      if (meta.error || !meta.data) {
        setRoom(null); setMessages([]); oldest.current = null; setState(meta.error ? "error" : "denied"); return;
      }
      const rows: Message[] = [];
      // Re-fetch loaded history in pages so moderator hides and access changes are reflected.
      let cursor: number | undefined;
      const floor = oldest.current;
      do {
        let query = client.from("community_messages").select(fields).eq("plan_ref", planRef).order("id", { ascending: false }).limit(PAGE);
        if (cursor !== undefined) query = query.lt("id", cursor);
        if (floor !== null) query = query.gte("id", floor);
        const result = await query;
        if (!active.current || generation.current !== gen) return;
        if (result.error) { setRoom(null); setMessages([]); setState("error"); return; }
        const page = (result.data ?? []) as Message[];
        rows.push(...page);
        if (page.length < PAGE) break;
        cursor = page[page.length - 1].id;
        if (floor === null) break;
      } while (true);
      if (floor === null) { oldest.current = rows[rows.length - 1]?.id ?? null; setMore(rows.length === PAGE); }
      if (log.current) scrollNext.current = log.current.scrollHeight - log.current.scrollTop - log.current.clientHeight < 100;
      setRoom(meta.data as Room); setMessages(rows.reverse()); setState("ok"); setNow(Date.now());
      if (rows.length && !document.hidden && scrollNext.current) markRead(rows[rows.length - 1].id);
    } catch { if (active.current) { setRoom(null); setMessages([]); setState("error"); } }
    finally { running.current = false; }
  }, [client, planRef, markRead]);
  useEffect(() => {
    active.current = true; void refresh();
    const channel = client.channel("community:" + planRef).on("postgres_changes",
      { event: "INSERT", schema: "public", table: "community_messages", filter: "plan_ref=eq." + planRef }, () => { void refresh(); }).subscribe();
    const timer = setInterval(() => { setNow(Date.now()); void refresh(); }, 10000);
    const focus = () => { if (!document.hidden) void refresh(); };
    document.addEventListener("visibilitychange", focus);
    return () => { active.current = false; generation.current++; running.current = false; clearInterval(timer); document.removeEventListener("visibilitychange", focus); void client.removeChannel(channel); };
  }, [client, planRef, refresh]);
  // Keep the focused composer within the visual viewport when a phone keyboard opens.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const keepComposerVisible = () => {
      const form = composer.current;
      if (!form || !form.contains(document.activeElement)) return;
      const bottom = form.getBoundingClientRect().bottom;
      const visibleBottom = viewport.offsetTop + viewport.height - 12;
      if (bottom > visibleBottom) window.scrollBy({ top: bottom - visibleBottom, behavior: "instant" });
    };
    viewport.addEventListener("resize", keepComposerVisible);
    viewport.addEventListener("scroll", keepComposerVisible);
    return () => { viewport.removeEventListener("resize", keepComposerVisible); viewport.removeEventListener("scroll", keepComposerVisible); };
  }, []);
  useLayoutEffect(() => {
    const el = log.current;
    if (!el) return;
    if (prependAnchor.current) {
      const { height, top } = prependAnchor.current;
      el.scrollTop = top + el.scrollHeight - height;
      prependAnchor.current = null;
    } else if (scrollNext.current) el.scrollTop = el.scrollHeight;
  }, [messages]);
  const loadOlder = async () => {
    if (olderBusy || oldest.current === null || running.current) return;
    setOlderBusy(true); running.current = true;
    try {
      const { data, error } = await client.from("community_messages").select(fields).eq("plan_ref", planRef).lt("id", oldest.current).order("id", { ascending: false }).limit(PAGE);
      if (!active.current) return;
      if (error) { setNotice("Could not load earlier messages."); return; }
      const rows = (data ?? []) as Message[];
      if (rows.length) oldest.current = rows[rows.length - 1]!.id;
      scrollNext.current = false;
      if (log.current) prependAnchor.current = { height: log.current.scrollHeight, top: log.current.scrollTop };
      setMessages(prev => [...rows.reverse(), ...prev]); setMore(rows.length === PAGE);
    } catch { setNotice("Could not load earlier messages."); }
    finally { running.current = false; setOlderBusy(false); }
  };
  if (state === "loading") return <p role="status">Loading group…</p>;
  if (state !== "ok" || !room) return <section className={styles.shell}><h1>Community chat</h1><p role="alert">{state === "denied" ? "This group is only available to confirmed event members and its host." : "Could not load the chat."}</p><button className="btn btn-white" onClick={refresh}>Retry</button></section>;
  async function toggleBlock(id:string){
    if(blockBusy)return;setBlockBusy(true);setNotice("");
    try{const {data,error}=await client.rpc("set_community_block",{p_ref:planRef,p_member:id,p_block:!blocks.includes(id)});if(error)throw error;setBlocks(prev=>data===true?[...prev,id]:prev.filter(x=>x!==id));if(data===true)setMessages(prev=>prev.filter(m=>m.sender_id!==id));await refresh();setNotice(data===true?"Messages from this member are hidden for you.":"Member unblocked.");}
    catch{setNotice("Could not update blocking. Please retry.");}finally{setBlockBusy(false);}
  }
  const writable = room.can_send && now < Date.parse(room.closes_at);
  const send = async () => {
    if (busy || !writable || !draft.trim()) return;
    setBusy(true); setNotice("");
    try {
      const { error } = await client.rpc("community_send", { p_ref: planRef, p_body: draft });
      if (error) { setNotice(error.message); await refresh(); return; }
      setDraft("");
      if (log.current) log.current.scrollTop = log.current.scrollHeight;
      scrollNext.current = true; await refresh();
    } catch { setNotice("Could not confirm delivery. Check chat before retrying."); }
    finally { setBusy(false); }
  };
  const submitReport = async () => {
    if (report === null || !reason.trim() || reportBusy) return;
    setReportBusy(true);
    try {
      const { error } = await client.rpc("community_report", { p_message_id: report, p_reason: reason });
      if (error) setNotice(error.message); else { setReport(null); setReason(""); setNotice("Report sent to the moderation team."); }
    } catch { setNotice("Report failed. Please retry."); }
    finally { setReportBusy(false); }
  };
  return <section className={`${styles.shell} ${styles.roomShell}`}>
    <h1>{room.title}</h1><p><Link prefetch={false} href={"/event/?id=" + encodeURIComponent(planRef)}>Event details</Link> · {writable ? "Chat open until " + date(room.closes_at) : "Read-only · chat closed"}</p>
    <details><summary>{room.members.length} members</summary><ul className={styles.members}>{room.members.map(m => <li key={m.user_id}>{m.avatar_url && <img src={m.avatar_url} alt="" width={28} height={28} loading="lazy" referrerPolicy="no-referrer" />}{m.display_name}{m.is_host ? " · Host" : ""}{m.user_id!==uid&&<button className="linkish" disabled={blockBusy} onClick={()=>void toggleBlock(m.user_id)}>{blocks.includes(m.user_id)?"Unblock":"Block messages"}</button>}</li>)}</ul></details><p><Link prefetch={false} href="/safety/">Safety &amp; support</Link> · Blocking hides messages from that person for you; it does not remove them from the group.</p>
    <div className={styles.log} ref={log} role="log" aria-label="Event chat messages" onScroll={() => {
      const el = log.current;
      if (el) {
        scrollNext.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
        if (scrollNext.current && messages.length && !document.hidden) markRead(messages[messages.length - 1].id);
      }
    }}>
      {more && <button className="btn btn-white btn-sm" disabled={olderBusy} onClick={loadOlder}>{olderBusy ? "Loading…" : "Load earlier messages"}</button>}
      {!messages.length && <p>No messages yet. Say hello!</p>}
      {messages.filter(m=>!m.sender_id||!blocks.includes(m.sender_id)).map(m => <article className={styles.message} data-own={m.sender_id === uid} key={m.id}>
        <div className={styles.sender}>{m.sender_avatar && <img src={m.sender_avatar} alt="" width={24} height={24} loading="lazy" referrerPolicy="no-referrer" />}<b>{m.sender_id === uid ? "You" : m.sender_name}</b><time dateTime={m.created_at}>{date(m.created_at)}</time></div>
        <p>{m.body}</p>{m.sender_id !== uid && <details className={styles.messageActions}><summary aria-label="Message actions">⋯</summary><button className="linkish" onClick={() => { setReport(m.id); setReason(""); requestAnimationFrame(() => document.getElementById("chat-report")?.scrollIntoView({block:"nearest"})); }}>Report</button></details>}
      </article>)}
    </div>
    {writable ? <form ref={composer} className={styles.composer} onSubmit={e => { e.preventDefault(); void send(); }}><textarea aria-label="Message" placeholder="Write a message…" value={draft} maxLength={2000} onChange={e => setDraft(e.target.value)} rows={2} /><button className="btn btn-ink" disabled={busy || !draft.trim()}>{busy ? "Sending…" : "Send"}</button></form> : <p role="status">This chat is read-only. You can still read the full history.</p>}
    {report !== null && <form id="chat-report" className={styles.report} onSubmit={e => { e.preventDefault(); void submitReport(); }}><label>Why are you reporting this message?<textarea value={reason} onChange={e => setReason(e.target.value)} maxLength={500} required /></label><button className="btn btn-ink" disabled={reportBusy || !reason.trim()}>Submit report</button><button type="button" className="btn btn-white" onClick={() => setReport(null)}>Cancel</button></form>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
