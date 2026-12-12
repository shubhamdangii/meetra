// Separate reminder worker; existing booking sender stays unchanged.
function deliverMinglosEventReminders() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) return;
  try {
    if (MailApp.getRemainingDailyQuota() < 30) return;
    processEventReminderJobs_(callEventReminderService_, sendMinglosReminderMail_);
  } finally { lock.releaseLock(); }
}
function sendMinglosReminderMail_(mail) {
  MailApp.sendEmail({to:mail.to,subject:mail.subject,body:mail.body,htmlBody:mail.htmlBody,name:'Minglos Support',replyTo:'support.minglos@gmail.com'});
}
function testEventReminderRelay() {
  const jobs = callEventReminderService_({action:'claim'}).jobs;
  if (!Array.isArray(jobs) || jobs.length !== 0) throw new Error('Expected disabled reminder queue');
  console.log('Reminder connection OK; disabled queue returned zero jobs. No email sent.');
}
function processEventReminderJobs_(call, send) {
  const jobs = call({action:'claim'}).jobs;
  for (const {id, token, mail} of jobs) {
    let outcome = 'rejected';
    try {
      if (mail && call({action:'current', id, token, email:mail.to}).current === true) {
        outcome = 'ambiguous';
        send(mail);
        outcome = 'accepted';
      }
    } catch (_) { /* uncertain sends are never automatically retried */ }
    try { call({action:'finish', id, token, outcome}); }
    catch (_) { console.warn('Could not record event reminder outcome'); }
  }
}
function callEventReminderService_(request) {
  const properties = PropertiesService.getScriptProperties();
  const bookingUrl = properties.getProperty('BOOKING_EMAIL_URL');
  const secret = properties.getProperty('BOOKING_EMAIL_RELAY_SECRET');
  const anonKey = properties.getProperty('BOOKING_EMAIL_ANON_KEY');
  if (bookingUrl !== 'https://eqzwolwhecotwiphmjrd.supabase.co/functions/v1/booking-email' || !secret || !anonKey) throw new Error('Existing relay configuration incomplete');
  const response = UrlFetchApp.fetch(bookingUrl.replace(/booking-email$/, 'event-reminder-email'), {
    method:'post', contentType:'application/json',
    headers:{Authorization:'Bearer '+anonKey,apikey:anonKey,'x-booking-email-relay':secret},
    payload:JSON.stringify(request),muteHttpExceptions:true,followRedirects:false
  });
  if (response.getResponseCode() !== 200) throw new Error('Event reminder service returned '+response.getResponseCode());
  return JSON.parse(response.getContentText());
}
if (typeof module !== 'undefined' && module.exports) module.exports = {processEventReminderJobs_};
