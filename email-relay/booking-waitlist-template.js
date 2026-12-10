// Drop-in template for the existing booking email relay. Preserve the
// claimant, dispatcher, finish_booking_email outcomes and all other templates.
function bookingWaitlistTemplate(job) {
  if (!job || !["requested", "waitlisted"].includes(job.kind)) return null;
  const title = String(job.title || "your meetup").replace(/[\r\n]+/g, " ").trim() || "your meetup";
  const full = job.kind === "waitlisted";
  const subject = full ? "You're on the waitlist | Minglos" : "You're on the waitlist — awaiting approval | Minglos";
  const intro = full
    ? "Your meetup is currently full or has other requests ahead of yours. If a seat becomes available, our team will review your request and email you the next steps."
    : "Our team is reviewing your request. Once approved, we'll email you the next steps.";
  const status = full ? "Waiting for availability" : "Awaiting team approval";
  const spam = "Please also check your Spam, Junk or Promotions folder if you don't see our emails in your inbox.";
  const url = "https://minglos.in/saved/";
  const body = [
    "Hey there!", "You're one step closer to finding your people! 💛",
    "We've received your request to join " + title + ".", intro,
    "Status: " + status + ". Your seat is not confirmed yet.",
    "For paid meetups, payment is requested only after approval.",
    spam, "Check your request status: " + url, "Team Minglos 💛"
  ].join("\n\n");
  const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
  const htmlBody = '<div style="background:#f2f5ea;padding:24px;font-family:Arial,sans-serif;color:#304404">' +
    '<div style="max-width:560px;margin:auto;background:white;border-radius:20px;padding:24px">' +
    '<h1 style="font-size:28px;margin:0 0 16px">minglos.</h1>' +
    '<span style="display:inline-block;background:#f3ff25;padding:8px 14px;border-radius:20px;font-weight:bold">ON THE WAITLIST</span>' +
    '<h2 style="font-size:24px">You’re one step closer to finding your people! 💛</h2>' +
    '<p>Hey there! We’ve received your request to join <strong>' + esc(title) + '</strong>.</p>' +
    '<p>' + esc(intro) + '</p>' +
    '<div style="background:#eef2e3;padding:16px;border-radius:12px"><strong>' + esc(status) +
    '</strong><p style="margin:8px 0 0">Your seat is not confirmed yet. For paid meetups, payment is requested only after approval.</p></div>' +
    '<p style="background:#fbffc2;padding:14px;border-radius:12px"><strong>Don’t miss our update!</strong><br>' + esc(spam) + '</p>' +
    '<a href="' + url + '" style="display:block;background:#304404;color:#fff;text-align:center;text-decoration:none;padding:14px;border-radius:12px;font-weight:bold">Check your request status</a>' +
    '<p>Team Minglos 💛</p></div></div>';
  return { subject, body, htmlBody };
}
if (typeof module !== "undefined" && module.exports) module.exports = { bookingWaitlistTemplate };
