// Transactional email footer. Select the card using the actual send time.
// The optional date supports previewing a specific seasonal window.
export function minglosSeasonalFooter(sentAt = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "numeric", day: "numeric"
  }).formatToParts(sentAt);
  const date = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
  let card;
  if (date.year === 2026 && date.month === 12 && date.day >= 20 && date.day <= 25) {
    card = {title:"Merry Christmas", wish:"Wishing you a lovely Christmas!", bg:"#23330e", ink:"#fff8ed", accent:"#ffd1df", icon:"🎄"};
  } else if (date.year === 2026 && date.month === 12 && date.day >= 26 && date.day <= 31) {
    card = {title:"See you in 2027", wish:"Wishing you a wonderful year ahead!", bg:"#e9f4bd", ink:"#23330e", accent:"#526729", icon:"✦"};
  } else if (date.year === 2027 && date.month === 1 && date.day <= 5) {
    card = {title:"Happy New Year", wish:"Wishing you a happy start to 2027!", bg:"#f1ffc9", ink:"#23330e", accent:"#526729", icon:"✷"};
  }
  if (!card) return {title:"Team Minglos", text:"Team Minglos\nhttps://minglos.in/", html:'<p style="margin:22px 0 0;color:#304404"><strong>Team Minglos</strong><br><a href="https://minglos.in/" style="color:#304404">minglos.in</a></p>'};
  const { title, wish, bg, ink, accent, icon } = card;
  const html = `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:24px;background-color:${bg};color:${ink};border-radius:16px;font-family:Arial,sans-serif"><tr>
<td style="padding:18px 14px 19px 18px"><div style="font-weight:bold;font-size:11px;letter-spacing:1.2px;color:${accent}">TEAM MINGLOS</div><div style="font-size:24px;font-weight:bold;line-height:1.15;margin-top:8px">${title}</div><div style="font-size:13px;line-height:1.4;margin-top:6px">${wish}</div><div style="margin-top:9px;font-size:12px;font-weight:bold"><a href="https://minglos.in/" style="color:${ink};text-decoration:underline">minglos.in</a></div></td>
<td width="52" align="center" valign="middle" aria-hidden="true" style="border-left:1px dashed ${accent};padding:8px;color:${accent};font-size:28px;line-height:1">${icon}</td></tr></table>`;
  return { title, text:`${title}\n${wish}\n\nTeam Minglos\nhttps://minglos.in/`, html };
}
