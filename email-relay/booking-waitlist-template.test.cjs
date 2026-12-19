const assert = require('node:assert/strict');
const { bookingWaitlistTemplate: template } = require('./booking-waitlist-template.js');
for (const kind of ['requested','waitlisted']) {
  const result = template({ kind, title: 'Chugli Club <script>evil</script>\nNew line' });
  assert.match(result.subject, kind === 'requested' ? /booking request received/i : /waitlist/i);
  if (kind === 'requested') assert.doesNotMatch(result.htmlBody, /ON THE WAITLIST/);
  else assert.match(result.htmlBody, /ON THE WAITLIST/);
  assert.match(result.body, /Spam, Junk or Promotions/);
  assert.match(result.body, /not confirmed yet/);
  assert.match(result.htmlBody, /Spam, Junk or Promotions/);
  assert.match(result.htmlBody, /&lt;script&gt;evil&lt;\/script&gt;/);
  assert.doesNotMatch(result.htmlBody, /<script>/);
  assert.match(result.htmlBody, /https:\/\/minglos\.in\/saved\//);
  assert.match(result.body, kind === 'requested' ? /Awaiting team approval/ : /Waiting for availability/);
  assert.match(result.body, /payment is requested only after approval/);
}
for (const kind of ['payment_pending','confirmed','declined','cancelled','unknown']) assert.equal(template({kind}), null);
assert.equal(template(null), null);
console.log('PASS pending and capacity waitlist email templates, HTML escaping, spam guidance and unchanged lifecycle fallback');
