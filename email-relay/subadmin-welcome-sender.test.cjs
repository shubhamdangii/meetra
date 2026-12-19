const {test}=require('node:test');const assert=require('node:assert/strict');
const {processSubAdminWelcomeJobs_}=require('./subadmin-welcome-sender.js');
const template=()=>import('../supabase/functions/subadmin-welcome-email/template.js');
test('assignment mail uses verified city copy and trusted dashboard link',async()=>{
 const {subadminWelcomeTemplate}=await template();
 const m=subadminWelcomeTemplate('assigned','Ahmedabad','production');
 assert.match(m.subject,/Congratulations/);assert.match(m.body,/Sub Admin for Ahmedabad/);assert.match(m.body,/https:\/\/minglos.in\/admin\//);
 assert.match(m.htmlBody,/authenticator verification/);
});
test('unregistered invitation accurately requests activation and is escaped',async()=>{
 const {subadminWelcomeTemplate}=await template();
 const m=subadminWelcomeTemplate('invite','<script> & city\n','staging');
 assert.match(m.subject,/^\[STAGING\].*invited/);assert.match(m.body,/Sign up or sign in with this email address/);
 assert.match(m.body,/github.io\/meetra-staging\/login/);assert.ok(!m.htmlBody.includes('<script>'));
 assert.throws(()=>subadminWelcomeTemplate('wrong','City','production'));
 assert.throws(()=>subadminWelcomeTemplate('assigned','City','other'));
});
const job={id:'10',token:'synthetic',mail:{to:'fixture@example.invalid',subject:'Congratulations',body:'test',htmlBody:'test'}};
for(const [name,current,sendError,expected] of [['success',true,false,'accepted'],['removed',false,false,'skipped'],['provider uncertain',true,true,'ambiguous'],['queue recheck error','error',false,'unconfigured']]){
 test(name,()=>{const finishes=[];let sent=0;processSubAdminWelcomeJobs_(x=>{
  if(x.action==='claim')return {jobs:[job]}; if(x.action==='current'){if(current==='error')throw Error('test');return {current};}
  finishes.push(x);return {finished:true};
 },m=>{sent++;assert.equal(m.to,job.mail.to);if(sendError)throw Error('unknown');});
 assert.equal(sent,current===true?1:0);assert.equal(finishes[0].outcome,expected);assert.equal(finishes[0].token,job.token);
 });
}
