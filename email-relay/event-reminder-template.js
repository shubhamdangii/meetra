const esc = value => String(value ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const clean = value => String(value ?? "").replace(/[\r\n]+/g," ").trim();
function renderMinglosMail({subject,status,title,message,facts=[],button,link,note="",tone="normal"}) {
  const colors={normal:["#edf3d8","#304404"],action:["#f1ff45","#304404"],review:["#fff4c9","#514515"],closed:["#f4e9ed","#754258"],important:["#f8e3ec","#8d2257"]};
  const [bg,ink]=colors[tone]??colors.normal;
  const rows=facts.filter(([,v])=>v!==null&&v!==undefined&&v!=="");
  const body=[title,message,...rows.map(([k,v])=>k+": "+v),button&&button+": "+link,note,"Come solo. Meet your people.","Team Minglos","Need help? Reply to this email. support.minglos@gmail.com"].filter(Boolean).join("\n\n");
  const details=rows.map(([k,v])=>'<tr><td style="padding:9px 0;font-size:13px;color:#68724d;vertical-align:top">'+esc(k)+'</td><td align="right" style="padding:9px 0 9px 12px;font-size:14px;font-weight:bold;color:#304404;vertical-align:top">'+esc(v)+'</td></tr>').join("");
  const htmlBody='<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f6ee;font-family:Arial,Helvetica,sans-serif;color:#304404"><tr><td align="center" style="padding:18px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:540px;background:white;border:1px solid #e0e4d3;border-radius:22px;overflow:hidden"><tr><td style="background:#304404;padding:20px 24px;color:#f0ff3f;font-weight:bold;font-size:29px;letter-spacing:-1.8px">minglos<span style="color:#ef3a87">.</span></td></tr><tr><td style="padding:26px 24px 24px"><span style="display:inline-block;padding:7px 10px;font-size:11px;letter-spacing:1px;font-weight:bold;border-radius:16px;background:'+bg+';color:'+ink+'">'+esc(status)+'</span><h1 style="font-size:30px;line-height:1.1;letter-spacing:-1.2px;color:#304404;margin:17px 0 13px;font-weight:bold">'+esc(title)+'</h1><p style="font-size:16px;line-height:1.55;color:#515a3c;margin:0 0 20px">'+esc(message)+'</p>'+(details?'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f6ee;border-radius:13px"><tr><td style="padding:9px 15px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0">'+details+'</table></td></tr></table>':'')+(button?'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:20px"><tr><td align="center" bgcolor="#efff37" style="border-radius:25px"><a href="'+esc(link)+'" style="display:block;text-decoration:none;font-size:15px;padding:14px 18px;font-weight:bold;color:#304404">'+esc(button)+' &#8594;</a></td></tr></table>':'')+(note?'<p style="font-size:13px;line-height:1.5;color:#68724d;margin:17px 0 0">'+esc(note)+'</p>':'')+'</td></tr><tr><td style="padding:19px 24px;background:#f9faf4;border-top:1px solid #e6e9dc"><p style="font-size:14px;font-weight:bold;margin:0 0 6px;color:#304404">Come solo. Meet your people.</p><p style="font-size:12px;color:#68724d;line-height:1.5;margin:0">Team Minglos · Need help? Reply to this email.<br>support.minglos@gmail.com</p></td></tr></table></td></tr></table>';
  return {subject:clean(subject),body,htmlBody};
}
// A separate scheduled reminder, never a booking confirmation or payment email.
function eventReminderTemplate(job) {
  if (!job || ![2, 24].includes(Number(job.lead_hours))) return null;
  const title = String(job.title || 'your meetup').replace(/[\r\n]+/g, ' ').trim();
  const date = new Date(job.starts_at);
  if (!title || !Number.isFinite(date.getTime())) return null;
  const stamp = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(date);
  const end = job.ends_at ? new Date(job.ends_at) : null;
  const timing = stamp + ' IST' + (end && Number.isFinite(end.getTime()) && end > date ? ' to ' + new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', hour12: true }).format(end) + ' IST' : '');
  const early = Number(job.lead_hours) === 24;
  const plans = 'https://minglos.in/saved/';
  const profile = 'https://minglos.in/profile/#phone-card';
  const maps = typeof job.maps_url === 'string' && /^https:\/\/(?:(?:www\.)?google\.[a-z.]{2,8}\/maps(?:[/?#]|$)|maps\.google\.[a-z.]{2,8}\/|maps\.app\.goo\.gl\/|goo\.gl\/maps\/)[^\s<>"']*$/i.test(job.maps_url) ? job.maps_url : '';
  const address = String(job.address || '').trim();
  const meeting = String(job.meeting_point || '').trim();
  const first = early ? 'Your meetup is tomorrow!' : 'Your meetup starts in about 2 hours!';
  const note = 'Please add your WhatsApp number for meetup updates.';
  const body = [ first, title, 'Your Plans & Passes: ' + plans, 'When: ' + timing,
    address && 'Where: ' + address, meeting && 'Meeting point: ' + meeting,
    maps ? 'Google Maps: ' + maps : 'Check Your Plans & Passes for the latest location details.',
    job.phone_missing && (note + '\n' + profile), 'Team Minglos' ].filter(Boolean).join('\n\n');
  const styled=renderMinglosMail({subject:(early?'Tomorrow: ':'Starting soon: ')+title+' | Minglos',status:early?'SEE YOU TOMORROW':'STARTING SOON',title:early?'Your plan is tomorrow.':'Your plan starts soon.',message:first+' Open your pass and check the latest location before leaving.',facts:[["Event",title],["When",timing],["Where",address],["Meeting point",meeting]],button:"View event & pass",link:plans,note:job.phone_missing?note+" Check your profile to update it.":"Exact time, location and entry instructions are on Your Plans."});
  return {...styled,body};
}
if (typeof module !== 'undefined' && module.exports) module.exports = { eventReminderTemplate };
