// Staging test-run diagnostics only. Never log auth bodies, headers, URLs,
// storage contents, form values, tokens, passwords, or arbitrary error strings.
const CODES = new Set([
  'invalid_credentials','email_not_confirmed','user_banned','user_not_found',
  'email_provider_disabled','signup_disabled','captcha_failed','over_request_rate_limit',
  'over_email_send_rate_limit','unexpected_failure','bad_json','validation_failed',
  'weak_password','session_not_found','request_timeout','provider_disabled',
  'invalid_jwt','no_authorization','bad_jwt','mfa_verification_failed',
]);
export function authErrorCode(body) {
  const code=body?.error_code ?? body?.code;
  return CODES.has(code) ? code : 'unclassified';
}
export function formCategory(text) {
  if(!text)return 'none';
  if(/wrong email or password|invalid login credentials/i.test(text))return 'invalid_credentials';
  if(/confirm your email/i.test(text))return 'email_not_confirmed';
  if(/network problem|failed to fetch|networkerror/i.test(text))return 'network_error';
  if(/password must be at least/i.test(text))return 'password_length';
  if(/enter a valid email/i.test(text))return 'invalid_email';
  if(/rate.limit|too many requests/i.test(text))return 'rate_limit';
  if(/captcha/i.test(text))return 'captcha';
  return 'unclassified';
}
function networkCategory(message) {
  if(/ERR_ABORTED/i.test(message))return 'aborted';
  if(/ERR_(NAME_NOT_RESOLVED|DNS)/i.test(message))return 'dns';
  if(/ERR_(CERT|SSL)/i.test(message))return 'tls';
  if(/ERR_(CONNECTION|INTERNET_DISCONNECTED)/i.test(message))return 'connection';
  if(/ERR_TIMED_OUT/i.test(message))return 'timeout';
  if(/ERR_(BLOCKED|FAILED)/i.test(message))return 'blocked_or_failed';
  return 'other';
}
export function attachLoginDiagnostics(page, origin, storageKey) {
  const data={tokenRequests:0,tokenResponses:[],tokenFailures:[],pageErrors:0};
  const pending=[];
  const isPasswordToken=request=>{
    try {
      const url=new URL(request.url());
      return url.origin===origin&&url.pathname==='/auth/v1/token'&&
        url.searchParams.get('grant_type')==='password'&&request.method()==='POST';
    } catch { return false; }
  };
  page.on('request',r=>{if(isPasswordToken(r))data.tokenRequests++;});
  page.on('requestfailed',r=>{
    if(isPasswordToken(r))data.tokenFailures.push(networkCategory(r.failure()?.errorText||''));
  });
  page.on('response',r=>{
    if(!isPasswordToken(r.request()))return;
    const entry={status:r.status()};
    data.tokenResponses.push(entry);
    // Successful token responses contain sensitive session data. Never read them.
    if(entry.status>=400){
      pending.push(r.json().then(body=>{entry.code=authErrorCode(body);},()=>{entry.code='unreadable';}));
    }
  });
  page.on('pageerror',()=>{data.pageErrors++;});
  return async function report(phase) {
    let timer;
    await Promise.race([Promise.allSettled(pending),new Promise(resolve=>{timer=setTimeout(resolve,1000);})]);
    clearTimeout(timer);
    let state;
    try {
      state=await page.evaluate(k=>{
        let session='absent';
        try {
          const raw=localStorage.getItem(k);
          if(raw!==null)session=JSON.parse(raw)?.access_token?'present':'no_token';
        } catch { session='unreadable'; }
        const form=document.querySelector('form.email-box');
        return {
          session, page:location.pathname.includes('/login')?'login':'other',
          formPresent:!!form, emailFilled:!!form?.querySelector('#em')?.value,
          passwordFilled:!!form?.querySelector('#pw')?.value,
          submitDisabled:!!form?.querySelector('button[type="submit"]')?.disabled,
          // Only sent to local audit helper for classification, never logged.
          message:form?.querySelector('.form-msg')?.textContent || ''
        };
      },storageKey);
      const {message,...safe}=state;
      state={...safe,formMessage:formCategory(message)};
    } catch { state={pageState:'unavailable'}; }
    return JSON.stringify({phase,...data,...state});
  };
}
