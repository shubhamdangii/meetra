const assert = require('node:assert/strict');
const {processEventReminderJobs_} = require('./event-reminder-sender.js');
const jobs = [1,2,3,4].map(id=>({id,token:'token',mail:id===4?null:{to:'test@example.test'}}));
const sent=[], finished=[];
processEventReminderJobs_(r=>{
  if(r.action==='claim') return {jobs};
  if(r.action==='current') return {current:r.id!==2};
  if(r.action==='finish') finished.push([r.id,r.outcome]);
},mail=>{sent.push(mail); if(sent.length===2) throw new Error('uncertain');});
assert.equal(sent.length,2);
assert.deepEqual(finished,[[1,'accepted'],[2,'rejected'],[3,'ambiguous'],[4,'rejected']]);
console.log('PASS event reminder sender: stale skip, accepted, ambiguous, invalid mail');
