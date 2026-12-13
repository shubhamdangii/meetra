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
  const note = 'Please add your WhatsApp number to your Minglos profile for future meetup updates.';
  const body = [ 'Hey! 💚 Team Minglos here.', first, title, 'Your Plans & Passes: ' + plans, 'When: ' + timing,
    address && 'Where: ' + address, meeting && 'Meeting point: ' + meeting,
    maps ? 'Google Maps: ' + maps : 'Check Your Plans & Passes for the latest location details.',
    job.phone_missing && (note + '\n' + profile), 'See you there! ✨', 'Team Minglos' ].filter(Boolean).join('\n\n');
  const esc = x => String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const htmlBody = '<div style="font-family:Arial,sans-serif;background:#f2f5ea;padding:20px;color:#304404"><div style="max-width:560px;margin:auto;background:white;padding:24px;border-radius:20px">' +
    '<h1 style="font-size:26px">minglos.</h1><h2>' + esc(first) + '</h2><h3>' + esc(title) + '</h3>' +
    '<p><a href="'+plans+'" style="display:inline-block;background:#d7ff34;color:#304404;padding:12px 20px;border-radius:12px;font-weight:bold;text-decoration:none">Your Plans &amp; Passes</a></p>' +
    '<p><strong>When:</strong> ' + esc(timing) + '</p>' + (address ? '<p><strong>Where:</strong> '+esc(address)+'</p>' : '') + (meeting ? '<p><strong>Meeting point:</strong> '+esc(meeting)+'</p>' : '') +
    (maps ? '<p><a href="'+esc(maps)+'">Open Google Maps</a></p>' : '<p>Check Your Plans &amp; Passes for the latest location details.</p>') +
    (job.phone_missing ? '<p style="background:#eff5d9;padding:12px;border-radius:10px">'+esc(note)+' <a href="'+profile+'">Add number</a></p>' : '') + '<p>See you there! ✨<br>Team Minglos</p></div></div>';
  return { subject: (early ? 'Tomorrow: ' : 'Starting soon: ') + title + ' | Minglos', body, htmlBody };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { eventReminderTemplate };
