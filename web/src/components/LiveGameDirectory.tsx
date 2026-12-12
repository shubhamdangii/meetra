"use client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "./AuthProvider";

type Entry = { id:string; game:string; phase:string; people:number; my_status:string|null; approved_code:string|null };
type Control = { listed:boolean; requests:{id:string;name:string}[] };

export function LiveGameDirectory({ title }: {title:(id:string)=>string}) {
  const { session, client }=useAuth();
  return session && client ? <Directory key={session.user.id} sb={client} title={title} /> : null;
}
function Directory({sb,title}:{sb:SupabaseClient;title:(id:string)=>string}) {
  const [rooms,setRooms]=useState<Entry[]>();
  const [pending,setPending]=useState<string[]>([]);
  const [error,setError]=useState("");
  useEffect(()=>{
    let current=true, inFlight=false;
    const load=async()=>{
      if(inFlight||document.hidden)return;
      inFlight=true;
      try { const r=await sb.rpc("live_game_rooms"); if(current&&!r.error)setRooms(r.data ?? []); }
      finally { inFlight=false; }
    };
    void load();const timer=setInterval(load,5000);
    document.addEventListener("visibilitychange",load);
    return()=>{current=false;clearInterval(timer);document.removeEventListener("visibilitychange",load);};
  },[sb]);
  async function request(id:string) {
    if(pending.includes(id))return;
    setPending(p=>[...p,id]);setError("");
    const result=await sb.rpc("request_game_join",{p_id:id});
    if(result.error){setPending(p=>p.filter(x=>x!==id));setError(result.error.message);}
  }
  if(!rooms)return null;
  return <section className="panel og-panel" aria-label="Live games">
    <h2>Live games</h2>{!rooms.length&&<p>No hosts are listing a room right now.</p>}
    {rooms.map(room=><div className="mg-live-row" key={room.id}><div><b>{title(room.game)}</b><p>{room.people} joined · {room.phase==="lobby"?"Lobby open":"In progress"}</p></div>
      {room.approved_code&&(room.phase==="lobby"||room.my_status==="member")
        ? <Link className="btn btn-sun" href={room.my_status==="member"?`/play/?room=${room.approved_code}`:`/play/?invite=${room.approved_code}`}>Open room</Link>
        : room.my_status==="declined"?<small>Request declined</small>
        : room.my_status==="pending"||room.my_status==="approved"||pending.includes(room.id)
          ? <small>{room.my_status==="approved"?"Waiting for the lobby":"Request sent"}</small>
          : <button type="button" className="btn btn-white" onClick={()=>void request(room.id)}>Request to join</button>}
    </div>)}
    {error&&<p role="alert">{error}</p>}
  </section>;
}

export function GameDirectoryControls({sb,code,lobby}:{sb:SupabaseClient;code:string;lobby:boolean}) {
  const [control,setControl]=useState<Control>();
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);
  const sequence=useRef(0);
  const load=useCallback(async(args:Record<string,string|boolean>={})=>{
    const seq=++sequence.current;
    const r=await sb.rpc("game_host_directory",{p_code:code,...args});
    if(seq!==sequence.current)return;
    if(!r.error){setControl(r.data as Control);if(Object.keys(args).length)setError("");}
    else if(Object.keys(args).length)setError(r.error.message);
  },[sb,code]);
  useEffect(()=>{void load();const timer=setInterval(()=>{if(!document.hidden&&!busy)void load();},5000);return()=>clearInterval(timer);},[load,busy]);
  async function change(args:Record<string,string|boolean>) {
    setBusy(true);try{await load(args);}finally{setBusy(false);}
  }
  if(!control)return null;
  return <div className="og-row mg-host-directory">
    <button className="pill" disabled={busy} aria-pressed={control.listed} onClick={()=>void change({p_public:!control.listed})}>
      {control.listed?"Hide from Live Games":"List in Live Games"}
    </button>
    {control.requests.map(r=><div className="og-row" key={r.id}><b>{r.name}</b>
      <button className="pill" disabled={busy||!lobby} onClick={()=>void change({p_player:r.id,p_allow:true})}>Accept</button>
      <button className="pill" disabled={busy} onClick={()=>void change({p_player:r.id,p_allow:false})}>Decline</button>
    </div>)}
    {!!control.requests.length&&!lobby&&<small>Reopen the lobby to accept queued players.</small>}
    {error&&<p role="alert">{error}</p>}
  </div>;
}
