const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
export function hostPromotionTemplate(name, mode) {
  const root=mode==="production"?"https://minglos.in":mode==="staging"?"https://shubhamdangii.github.io/meetra-staging":null;
  if(!root)return null;
  const display=String(name??"").replace(/\s+/g," ").trim().slice(0,60)||"Minglos member";
  const link=root+"/host/";
  return {
    subject:"Congratulations! You're a Minglos Host 🎉",
    body:`Hi ${display},\n\nCongratulations! The Minglos Team has made you a host. Welcome to the team! Your Host desk is ready — propose new experiences, manage your assigned events and bring people together.\n\nOpen your Host desk: ${link}\n\nSee you at the next meetup!\nThe Minglos Team`,
    htmlBody:`<div style="font-family:Arial,sans-serif;color:#28382c;max-width:560px;margin:auto;padding:24px"><h1 style="font-size:25px">Congratulations! You're a Minglos Host 🎉</h1><p>Hi ${escapeHtml(display)},</p><p>The Minglos Team has made you a host. Welcome to the team! Your Host desk is ready — propose new experiences, manage your assigned events and bring people together.</p><p><a href="${link}" style="display:inline-block;background:#394a32;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px">Open your Host desk</a></p><p>See you at the next meetup!<br>The Minglos Team</p></div>`
  };
}
