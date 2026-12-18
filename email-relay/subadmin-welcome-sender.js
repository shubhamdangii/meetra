// Add this as a separate file to the existing authorized Minglos Apps Script relay.
// Install only ONE 1-minute trigger for deliverMinglosSubAdminWelcomes.
// No change to the existing booking, host-promotion or event-reminder mail triggers.
function deliverMinglosSubAdminWelcomes() {
  const lock=LockService.getScriptLock();
  if(!lock.tryLock(0))return;
  try {
    if(MailApp.getRemainingDailyQuota()<5)return;
    processSubAdminWelcomeJobs_(callSubAdminWelcomeService_,mail=>MailApp.sendEmail({
      to:mail.to,subject:mail.subject,body:mail.body,htmlBody:mail.htmlBody,
      name:'Minglos Team',replyTo:'support.minglos@gmail.com'
    }));
  } finally {lock.releaseLock();}
}
function processSubAdminWelcomeJobs_(call,send) {
  const jobs=call({action:'claim'}).jobs;
  if(!Array.isArray(jobs))throw new Error('Invalid Sub Admin welcome jobs');
  for(const {id,token,mail} of jobs){
    let outcome='skipped';
    try{
      if(mail&&call({action:'current',id,token,email:mail.to}).current===true){
        // If mail submission may have happened, do not risk a duplicate.
        outcome='ambiguous';send(mail);outcome='accepted';
      }
    }catch(_){if(outcome!=='ambiguous')outcome='unconfigured';}
    try{call({action:'finish',id,token,outcome});}catch(_){console.warn('Sub Admin welcome finish failed');}
  }
}
function callSubAdminWelcomeService_(body) {
  const p=PropertiesService.getScriptProperties();
  const url=p.getProperty('BOOKING_EMAIL_URL');
  const secret=p.getProperty('BOOKING_EMAIL_RELAY_SECRET');
  const key=p.getProperty('BOOKING_EMAIL_ANON_KEY');
  if(!/^https:\/\/(eqzwolwhecotwiphmjrd|xzpujadspyhrtassekkd)\.supabase\.co\/functions\/v1\/booking-email$/.test(url||'')||!secret||!key)throw new Error('Existing relay configuration incomplete');
  const response=UrlFetchApp.fetch(url.replace(/booking-email$/,'subadmin-welcome-email'),{
    method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+key,apikey:key,'x-booking-email-relay':secret},
    payload:JSON.stringify(body),muteHttpExceptions:true,followRedirects:false
  });
  if(response.getResponseCode()!==200)throw new Error('Sub Admin welcome service returned '+response.getResponseCode());
  return JSON.parse(response.getContentText());
}
if(typeof module!=='undefined'&&module.exports) module.exports={processSubAdminWelcomeJobs_};
