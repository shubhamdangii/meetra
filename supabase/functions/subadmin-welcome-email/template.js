const escapeHTML = (value) => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
export function subadminWelcomeTemplate(kind, city, mode) {
  if (!["assigned","invite"].includes(kind) || !["production","staging"].includes(mode)) throw new Error("Invalid welcome template");
  const label = String(city ?? "").replace(/[\x00-\x1f\x7f]+/g," ").trim().slice(0,100) || "your city";
  const root=mode==="production"?"https://minglos.in":"https://shubhamdangii.github.io/meetra-staging";
  const link=root+(kind==="invite"?"/login/?next=%2Fadmin%2F":"/admin/");
  const subject=(mode==="staging"?"[STAGING] ":"")+(kind==="invite"?"You're invited to join the Minglos team!":"Congratulations! You're a Minglos Sub Admin 🎉");
  const headline=kind==="invite"?"Welcome to the Minglos Team!":"Congratulations! You’re a Minglos Sub Admin 🎉";
  const message=kind==="invite"?
    "The Minglos Team has invited you to become a Sub Admin for "+label+". Sign up or sign in with this email address to activate your city dashboard.":
    "The Minglos Team has made you a Sub Admin for "+label+". Welcome to the team! Your city dashboard is ready.";
  const security="For your security, sign in and complete admin authenticator verification before opening the dashboard. Never share your password or verification code.";
  const button=kind==="invite"?"Accept your invitation":"Open your Sub Admin dashboard";
  const body=[headline,message,security,button+": "+link,"See you inside!","The Minglos Team","Need help? support.minglos@gmail.com"].join("\n\n");
  const htmlBody='<div style="font-family:Arial,sans-serif;color:#20251b;max-width:560px;margin:24px auto;padding:24px;border:1px solid #e5e7df;border-radius:16px"><p style="font-weight:bold;font-size:22px;color:#394214">minglos.</p><h1 style="font-size:24px">'+escapeHTML(headline)+'</h1><p style="line-height:1.6">'+escapeHTML(message)+'</p><p style="line-height:1.6">'+escapeHTML(security)+'</p><p><a style="display:inline-block;background:#ddef76;color:#20251b;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:bold" href="'+link+'">'+escapeHTML(button)+'</a></p><p>See you inside!<br>The Minglos Team</p><p style="font-size:13px;color:#59604e">Need help? <a href="mailto:support.minglos@gmail.com">support.minglos@gmail.com</a></p></div>';
  return {subject,body,htmlBody};
}
