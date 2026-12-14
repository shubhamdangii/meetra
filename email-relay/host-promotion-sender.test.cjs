const {test}=require('node:test');
const assert=require('node:assert/strict');
const {processHostPromotionJobs_}=require('./host-promotion-sender.js');
test('congratulatory email escapes HTML and uses correct project link',async()=>{
  const {hostPromotionTemplate}=await import('../supabase/functions/host-promotion-email/template.js');
  const staging=hostPromotionTemplate('<img src=x onerror=bad>','staging');
  assert.match(staging.subject,/Congratulations/);assert.match(staging.body,/Minglos Team has made you a host/);
  assert.match(staging.htmlBody,/&lt;img/);assert.ok(!staging.htmlBody.includes('<img src=x'));
  assert.ok(staging.htmlBody.includes('https://shubhamdangii.github.io/meetra-staging/host/'));
  assert.ok(hostPromotionTemplate('Akash','production').body.includes('https://minglos.in/host/'));
  assert.equal(hostPromotionTemplate('Akash','other'),null);
});
test('relay sends only current claim and never retries ambiguous delivery',()=>{
  const jobs=[1,2,3,4].map(id=>({id,token:'token',mail:{to:'synthetic@example.invalid',id}}));
  const outcomes=[],sent=[];
  processHostPromotionJobs_(request=>{
    if(request.action==='claim')return {jobs};
    if(request.action==='current'){
      if(request.id===4)throw Error('offline');
      return {current:request.id!==2};
    }
    outcomes.push([request.id,request.outcome]);return {finished:true};
  },mail=>{sent.push(mail.id);if(mail.id===3)throw Error('uncertain network response');});
  assert.deepEqual(sent,[1,3]);assert.deepEqual(outcomes,[[1,'accepted'],[2,'skipped'],[3,'ambiguous'],[4,'unconfigured']]);
});
