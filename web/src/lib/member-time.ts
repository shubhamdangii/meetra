export function untilStart(start:number, now:number) {
  const ms = start-now;
  if (!Number.isFinite(ms) || ms<=0) return "";
  if (ms<60000) return "Starts in under a minute";
  const m=Math.floor(ms/60000), h=Math.floor(m/60);
  return "Starts in "+(h>=24 ? Math.floor(h/24)+"d "+h%24+"h" : h ? h+"h "+m%60+"m" : m+"m");
}
export function notePeriod(timestamp:string, now:number) {
  const day=(ms:number)=>Math.floor((ms+19800000)/86400000);
  const age=day(now)-day(Date.parse(timestamp));
  return age===0 ? "Today" : age===1 ? "Yesterday" : "Earlier";
}
