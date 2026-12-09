"use client";
import { useRef, useState } from "react";
import { Empty, LoadError, Modal, cityName, fmtDate, useCall, useRpc } from "./shared";
import "./users.css";

type Row = {
  auth_id: string; user_id: string | null; name: string; email: string | null;
  email_verified: boolean; city_slug: string | null; profile_score: number | null;
  created_at: string; last_sign_in_at: string | null; banned: boolean;
  host_id: number | null; host_status: string | null; main_admin: boolean;
  admin_cities: string[]; restore_host_id: number | null;
};
type Directory = { total: number; rows: Row[] };
const size = 20;
const roles = [["all","All roles"],["user","Normal users"],["host","Hosts"],["sub_admin","Sub-admins"],["main_admin","Main admins"],["no_profile","No member profile"],["restore","Host reapproval needed"]];
function Roles({ row }: { row: Row }) {
  return <span className="user-role-list">
    {row.main_admin && <span className="user-role">Main admin</span>}
    {row.admin_cities.length > 0 && <span className="user-role">Sub-admin</span>}
    {row.host_id !== null && <span className="user-role">{row.host_status === "active" ? "Host" : "Inactive host"}</span>}
    {!row.main_admin && !row.admin_cities.length && row.host_id === null && <span className="user-role">{row.user_id ? "User" : "No profile"}</span>}
    {row.restore_host_id !== null && <span className="user-role attention">Host reapproval needed</span>}
    {row.banned && <span className="user-role attention">Banned</span>}
  </span>;
}
export function AdminUsers({ openHosts, openTeam }: { openHosts: () => void; openTeam: () => void }) {
  const [input,setInput] = useState("");
  const [search,setSearch] = useState("");
  const [role,setRole] = useState("all");
  const [page,setPage] = useState(0);
  const [selected,setSelected] = useState<Row|null>(null);
  const [reason,setReason] = useState("");
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const lock = useRef(false);
  const list = useRpc<Directory>("admin_user_directory",{p_search:search,p_role:role,p_offset:page*size,p_limit:size});
  const call = useCall();
  function select(row: Row) { setSelected(row);setReason("");setMessage(""); }
  function close() { if(!lock.current) setSelected(null); }
  async function restore() {
    if (!selected?.user_id || selected.restore_host_id === null || lock.current || reason.trim().length<3) return;
    lock.current=true;setBusy(true);setMessage("");
    try {
      const ok=await call<boolean>("admin_restore_host",{p_host_id:selected.restore_host_id,p_user_id:selected.user_id,p_note:reason.trim()},"Host access restored");
      if(ok===true) { setSelected(null);setPage(0);setRole("all");list.reload(); }
      else { setMessage("Restoration could not be confirmed. Close and refresh the directory before retrying."); }
    } finally { lock.current=false;setBusy(false); }
  }
  const total=list.data?.total??0;
  return <section className="admin-user-directory admin-v3-workspace">
    <div className="user-directory-intro">
      <h2>Registered accounts</h2>
      <p className="muted">View login accounts, member profiles and assigned roles across all cities. Host access is restored only after admin review.</p>
    </div>
    <form className="adm-bar user-directory-filters" onSubmit={e=>{e.preventDefault();setSearch(input.trim());setPage(0);setSelected(null);}}>
      <input className="adm-search" aria-label="Search users" placeholder="Name, email or account ID" value={input} maxLength={200} onChange={e=>setInput(e.target.value)}/>
      <button type="submit" className="btn btn-ink btn-sm">Search</button>
      <select className="select" aria-label="Filter by role" value={role} onChange={e=>{setRole(e.target.value);setPage(0);setSelected(null);}}>{roles.map(([v,label])=><option key={v} value={v}>{label}</option>)}</select>
      <button className="btn btn-white btn-sm" type="button" disabled={list.loading} onClick={()=>list.reload()}>Refresh</button>
    </form>
    {list.error ? <LoadError label="registered accounts" retry={list.reload}/> : list.loading ? <p role="status" className="user-directory-status">Loading accounts…</p> : list.data && <>
      <p className="user-directory-status" role="status">{total ? `Showing ${page*size+1}-${Math.min((page+1)*size,total)} of ${total} accounts` : "0 matching accounts"}</p>
      {!list.data.rows.length?<Empty>No accounts on this page. Try a different filter or go back.</Empty>:
        <div className="user-directory-table tbl-wrap"><table><thead><tr><th>Account</th><th>City</th><th>Roles</th><th>Joined</th><th>Details</th></tr></thead><tbody>
          {list.data.rows.map(row=><tr key={row.auth_id}>
            <td><div className="user-directory-identity"><b>{row.name}</b><small>{row.email||"No email"}</small><small>{row.email_verified?"Email verified":"Email not verified"}</small></div></td>
            <td>{cityName(row.city_slug)||"Not set"}</td><td><Roles row={row}/></td><td>{fmtDate(row.created_at)}</td>
            <td><button type="button" className="btn btn-white btn-sm" aria-label={`View ${row.name}`} onClick={()=>select(row)}>View</button></td>
          </tr>)}
        </tbody></table></div>}
      <div className="user-directory-pager"><button className="btn btn-white btn-sm" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page+1} of {Math.max(1,Math.ceil(total/size))}</span><button className="btn btn-white btn-sm" disabled={(page+1)*size>=total} onClick={()=>setPage(p=>p+1)}>Next</button></div>
    </>}
    <Modal drawer open={!!selected} onClose={close} title={selected?.name||"Account details"}>
      {selected && <div className="user-directory-detail">
        <Roles row={selected}/>
        <dl><dt>Email</dt><dd>{selected.email||"Not available"}</dd><dt>Email verification</dt><dd>{selected.email_verified?"Verified":"Not verified"}</dd><dt>City</dt><dd>{cityName(selected.city_slug)||"Not set"}</dd><dt>Profile completion</dt><dd>{selected.profile_score===null?"No member profile":selected.profile_score+"/100"}</dd><dt>Joined</dt><dd>{fmtDate(selected.created_at)}</dd><dt>Last sign-in</dt><dd>{selected.last_sign_in_at?fmtDate(selected.last_sign_in_at):"Not available"}</dd><dt>Account ID</dt><dd className="user-directory-id">{selected.auth_id}</dd>{selected.admin_cities.length>0&&<><dt>Admin cities</dt><dd>{selected.admin_cities.map(cityName).join(", ")}</dd></>}</dl>
        {selected.restore_host_id!==null&&<div className="user-restore-panel">
          <h3>Restore previous host access</h3><p>This account matches a revoked host by verified email. Confirm the person's identity and eligibility first. Previous completed events and reviews stay linked; upcoming plans are not automatically reassigned.</p>
          <label htmlFor="host-restore-reason">Reason for reapproval</label><textarea id="host-restore-reason" value={reason} onChange={e=>setReason(e.target.value)} maxLength={500} rows={3} disabled={busy||!!message}/>
          <button className="btn btn-ink btn-sm" disabled={busy||!!message||reason.trim().length<3} onClick={restore}>{busy?"Restoring…":"Approve and restore host"}</button>
          {message&&<p role="alert" className="form-msg err">{message}</p>}
        </div>}
        <div className="user-directory-actions"><button className="btn btn-white btn-sm" disabled={busy} onClick={openHosts}>Manage hosts</button><button className="btn btn-white btn-sm" disabled={busy} onClick={openTeam}>Manage team</button></div>
      </div>}
    </Modal>
  </section>;
}
