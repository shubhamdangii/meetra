// Phase 2 commands. Intent parsing cannot grant permission; the database confirms all actions.
const REF = "[a-z0-9][a-z0-9-]{2,120}";
const UUID = "[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}";
const fields = {name:"display_name",profession:"occupation",bio:"bio",city:"city_slug"};
export function parseAction(text) {
  const s=String(text??"").trim();
  if(s.length>600) return null;
  let m=s.match(new RegExp("^BOOK ("+REF+") ([12])$","i"));
  if(m) return {kind:"book",ref:m[1].toLowerCase(),party:Number(m[2])};
  m=s.match(new RegExp("^CANCEL ("+REF+")$","i"));
  if(m) return {kind:"cancel",ref:m[1].toLowerCase()};
  m=s.match(new RegExp("^CONFIRM ("+UUID+")$","i"));
  if(m) return {kind:"confirm",token:m[1].toLowerCase()};
  m=s.match(/^SET (name|profession|bio|city) (.+)$/i);
  if(m && !/[\x00-\x1f\x7f]/.test(m[2])) {
    const field=fields[m[1].toLowerCase()], value=m[2].trim();
    const max={display_name:60,occupation:80,bio:500,city_slug:41}[field];
    if(!value||[...value].length>max) return null;
    return {kind:"profile",field,value:field==="city_slug"?value.toLowerCase():value};
  }
  return null;
}
export function actionReply(d) {
  const base="https://minglos.in";
  const link=base+"/event/?id="+encodeURIComponent(String(d?.ref??""));
  switch(d?.outcome) {
    case "preview": {
      const date=d.starts_at?new Date(d.starts_at).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",dateStyle:"medium",timeStyle:"short"}):"";
      const summary=d.kind==="profile"? "Update "+d.field+": "+d.value
        : (d.kind==="book"?"Request":"Cancel")+" "+d.party+" seat(s) for "+d.title+" ("+date+")";
      return summary+"\nNo change made yet. To confirm within 10 minutes, reply:\nCONFIRM "+d.token;
    }
    case "done":
      if(d.kind==="profile") return "✅ Profile updated. "+base+"/profile/";
      return (d.status==="cancelled"?"✅ Cancelled.":d.status==="waitlisted"?"You're on the waiting list.":d.status==="pending"?"Request received. Team approval is pending.":d.status==="approved"?"Seat confirmed.":"Status: "+String(d.status))+"\n"+base+"/saved/";
    case "website": return "This booking involves payment. Please use the secure website flow: "+link;
    case "unlinked": return "Verify your WhatsApp number on your Minglos profile first: "+base+"/profile/";
    case "expired": case "stale": return "That confirmation has expired or the details changed. Start the action again.";
    case "closed": return "This event is closed or unavailable.";
    case "exists": return "You already have a request. Reply BOOKINGS to check its status.";
    case "not_cancellable": return "No eligible booking to cancel. Check "+base+"/saved/";
    default: return "Unable to process that request. Reply HELP.";
  }
}
