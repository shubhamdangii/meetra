// Renders a standalone host-removal email. Pass christmas: true for the seasonal sign-off.
// Supply a reason only after verifying it. This template does not send email.
export function hostAccessRemovedTemplate({ name = "", reason = "", christmas = false } = {}) {
  const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
  const firstName = String(name).trim();
  const greeting = firstName ? `Hi ${firstName},` : "Hi there,";
  const removal = "We’ve removed your host access for now.";
  const detail = String(reason).trim();
  const message = detail ? `${detail} ${detail.endsWith(",") ? removal[0].toLowerCase() + removal.slice(1) : removal}` : removal;
  const prompt = "Want to host again?";
  const reply = "Just reply to this email. We’d love to hear from you.";
  const wish = christmas ? "Wishing you a lovely Christmas! 🎄" : "";
  const subject = "Your Minglos host access";
  const body = [greeting, message, `${prompt} ${reply}`, wish, "Warmly,\nTeam Minglos"].filter(Boolean).join("\n\n");
  const htmlBody = '<div style="background:#f2f5ea;padding:24px;font-family:Arial,sans-serif;color:#304404">' +
    '<div style="max-width:560px;box-sizing:border-box;margin:auto;background:#fff;border-radius:20px;padding:24px;font-size:16px;line-height:1.55">' +
    '<h1 style="font-size:28px;line-height:1.2;margin:0 0 16px">minglos.</h1>' +
    '<span style="display:inline-block;background:#f3ff25;padding:8px 14px;border-radius:20px;font-size:12px;font-weight:bold">HOST ACCESS UPDATED</span>' +
    `<p>${esc(greeting)}</p><p>${esc(message)}</p>` +
    `<div style="background:#eef2e3;padding:16px;border-radius:12px"><strong>${prompt}</strong><p style="margin:4px 0 0">${reply}</p></div>` +
    (wish ? `<p style="margin:14px 0 0">${esc(wish)}</p>` : "") +
    '<p style="margin:20px 0 0">Warmly,<br><strong>Team Minglos</strong></p></div></div>';
  return { subject, body, htmlBody };
}
