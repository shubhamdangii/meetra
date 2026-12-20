// Dedicated user and host staging audit. All mutations are scoped to synthetic accounts
// and per-run practice events. Never use a production URL or key.
import { chromium, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const ref='xzpujadspyhrtassekkd', url='https://'+ref+'.supabase.co', base='https://shubhamdangii.github.io/meetra-staging/';
const key=process.env.STAGING_SUPABASE_ANON_KEY, pw=process.env.STAGING_QA_PASSWORD;
if(process.env.STAGING_SUPABASE_URL!==url||!key?.startsWith('sb_publishable_')||!pw||!process.env.STAGING_DB_PASSWORD)throw Error('Staging configuration required');
const run='Merchant QR '+Date.now(), results=[], sessions={}, events={}, contexts=[];
const db=new pg.Client({host:'aws-1-ap-northeast-1.pooler.supabase.com',port:5432,user:'postgres.'+ref,database:'postgres',password:process.env.STAGING_DB_PASSWORD,ssl:{rejectUnauthorized:true}});
const q=async(s,p=[])=>(await db.query(s,p)).rows;
const clean=s=>String(s).replaceAll(pw,'[redacted]').replace(/eyJ[A-Za-z0-9_.-]+/g,'[token]').replace(/\s+/g,' ').slice(0,240);
const check=async(name,fn)=>{try{const note=await fn();results.push({status:'PASS',name,note:note||''});console.log('PASS | '+name+(note?' | '+note:''));}catch(e){const note=clean(e.message||e);results.push({status:'FAIL',name,note});console.log('FAIL | '+name+' | '+note);}};
const skip=(name,note)=>{results.push({status:'BLOCKED',name,note});console.log('BLOCKED | '+name+' | '+note);};
const unwrap=({data,error})=>{if(error)throw Error((error.code||'')+' '+error.message);return data;};
const rpc=async(a,n,p={})=>unwrap(await a.client.rpc(n,p));
const deny=async(p)=>{const r=await p;assert.ok(r.error||r.data==null||(Array.isArray(r.data)&&r.data.length===0),'Unauthorized data/action was allowed');};
const one=x=>Array.isArray(x)?x[0]:x;
const roles={host1:'qa-host',host2:'qa-host2',host3:'qa-host3',user1:'qa-user',user2:'qa-user2',user3:'qa-user3',user4:'qa-user4'};
let browser,stagingVerified=false;
async function login(role,slug){
 const email=slug+'@example.invalid';
 const ctx=await browser.newContext({viewport:{width:1366,height:850},serviceWorkers:'block'});contexts.push(ctx);
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if((u.hostname.endsWith('.supabase.co')&&u.origin!==url)||['minglos.in','www.minglos.in'].includes(u.hostname))return r.abort();return r.continue();});
 const page=await ctx.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(clean(e.message)));
 await page.goto(base+'login/',{waitUntil:'domcontentloaded'});
 await page.locator('#em').fill(email);await page.locator('#pw').fill(pw);
 await page.getByRole('button',{name:/^Log in/}).last().click();
 await page.waitForFunction(k=>{try{return !!JSON.parse(localStorage.getItem(k)||'null')?.access_token}catch{return false}},'sb-'+ref+'-auth-token',{timeout:25000});
 const session=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),'sb-'+ref+'-auth-token');
 assert.equal(session.user.email,email);
 const client=createClient(url,key,{global:{headers:{Authorization:'Bearer '+session.access_token}},auth:{persistSession:false,autoRefreshToken:false}});
 const me=one(await rpc({client},'me'));
 assert.ok(me?.id,'Profile RPC did not return member');
 sessions[role]={client,page,ctx,me,errors};
}
async function createEvent(label,host,offset,price=0){
 const hostId=host?(await q("select h.id from public.host_profiles h join public.users u on u.id=h.user_id join auth.users a on a.id=u.auth_id where a.email=$1",[roles[host]+'@example.invalid']))[0].id:null;
 const busyHost=hostId ?? (await q("select h.id from public.host_profiles h join public.users u on u.id=h.user_id join auth.users a on a.id=u.auth_id where a.email='qa-host2@example.invalid' and h.city_slug='ahmedabad' and h.status='active'"))[0].id;
 const available=await q(`select n from generate_series($1::int,$1::int+168,4) n where not exists (
 select from public.custom_plans where host_id=$2
 and starts_at<now()+(n+3)*interval '1 hour' and ends_at>now()+(n-1)*interval '1 hour') order by n limit 1`,[offset,busyHost]);
 assert.ok(available.length,'No open QA host slot');
 offset=available[0].n;
 await q("begin");
 const rs=await q(`insert into public.custom_plans(title,city_slug,category,starts_on,time_label,area,price,price_type,seats,emoji,blurb,steps,tags,status,is_active,host_id,starts_at,ends_at,event_type,image_url)
 values($1,'ahmedabad','games',(now()+$3::int*interval '1 hour')::date,'6 pm','Staging only',$4,case when $4::integer=0 then 'free' else 'reservation' end,2,'🎲','Synthetic audit only. Not an actual event. This meetup is for isolated booking and permission testing.',array['Request a seat','Review requests','Practice chat'],array['Staging'],'approved',false,$2,now()+$3::int*interval '1 hour',now()+($3::int+2)*interval '1 hour',coalesce((select event_type from public.custom_plans where category='games' and event_type is not null limit 1),'board-games'), 'https://shubhamdangii.github.io/meetra-staging/images/brand/host-cover.webp') returning id,plan_ref`,[run+' '+label,hostId,offset,price]);
 await q("insert into public.event_locations(plan_id,address,landmark,meeting_point) values($1,'Synthetic staging address - not a real venue','Staging landmark','Practice check-in desk')",[rs[0].id]);
 await q("update public.custom_plans set is_active=true where id=$1",[rs[0].id]);
 await q("commit");
 return rs[0];
}
const request=async(a,e,status='pending')=>unwrap(await a.client.from('plan_requests').insert({plan_ref:e.plan_ref,party_size:1,icebreaker:'Q: Why join?\nA: Synthetic QA seat request',status}).select('id,status,party_size').single());
const review=async(a,e,r,decision,expected=r.status)=>one(await rpc(a,'review_event_seat_request',{p_id:r.id,p_ref:e.plan_ref,p_expected_status:expected,p_party_size:r.party_size,p_decision:decision,p_reason:decision==='declined'?'event_requirements':null}));

let phase='setup',e;
const step=s=>{phase=s;console.log('STEP',s)};
try {
 await db.connect();
 if(process.argv.includes('--install')){
  const {readFileSync}=await import('node:fs');
  const sql=readFileSync('supabase/tests/staging-merchant-qr.sql','utf8');
  await q('begin');await q(sql);await q('rollback');
  await q('begin');await q(sql);await q('commit');
  console.log('PASS staging schema rollback and install');await db.end();process.exit(0);
 }
 browser=await chromium.launch({headless:true});
 await login('member','qa-user4');
 await login('host','qa-host3');
 const {member:m,host}=sessions, p=m.page;
 step('synthetic event');
 e=await createEvent('sandbox','host3',120,50);
 step('booking');
 const r=await request(m,e);
 assert.equal(r.status,'pending');
 console.log('Booking',r.id,'pending');
 const token=()=>rpc(m,'my_door_token',{p_id:r.id});
 assert.ok(!await token());
 step('host review');
 assert.equal((await review(host,e,r,'approved')).outcome,'approved');
 assert.ok(!await token());
 console.log('PASS approved, pass locked');

 step('UPI QR');
 await p.setViewportSize({width:390,height:844});
 await p.goto(base+'saved/');
 const card=p.locator('article').filter({hasText:run});
 const image=card.getByAltText('PhonePe UPI payment QR');
 await image.waitFor({timeout:18000});
 const read=await rpc(m,'stg_upi',{p_id:r.id,p_action:'read'});
 assert.ok(read.uri?.startsWith('upi://pay?'));
 assert.ok((await host.client.rpc('stg_upi',{p_action:'read',p_id:r.id})).error);
 const {default:QRCode}=await import('qrcode');
 const expected=QRCode.create(read.uri,{errorCorrectionLevel:'M'}).modules;
 const matches=await image.evaluate(async(img,{bits,n})=>{
   await img.decode();
   const cv=document.createElement('canvas');cv.width=cv.height=img.naturalWidth;
   const ctx=cv.getContext('2d');ctx.drawImage(img,0,0);
   const unit=cv.width/(n+8);
   return bits.every((bit,i)=>Number(ctx.getImageData(Math.floor((i%n+4.5)*unit),Math.floor((Math.floor(i/n)+4.5)*unit),1,1).data[0]<128)===bit);
 },{bits:Array.from(expected.data),n:expected.size});
 assert.ok(matches,'QR pixels do not match staging config');
 console.log('PASS mobile PhonePe QR matches private config and other user denied');
 assert.ok((await card.innerText()).includes('₹50'));
 const utr=String(Date.now()).slice(-12);
 const submit=card.getByRole('button',{name:'Submit UTR'});
 await card.getByPlaceholder('12 digits').fill('123');
 assert.ok(await submit.isDisabled());
 await card.getByPlaceholder('12 digits').fill(utr);
 await submit.click();
 await card.getByText(/Awaiting admin verification/).waitFor({timeout:8000});
 assert.ok(!await token());
 console.log('PASS QR amount, short UTR blocked, pending verification, pass locked');
 const act=(a,action,value=utr)=>a.client.rpc('stg_upi',{p_action:action,p_id:r.id,p_utr:value,p_paise:5000});
 assert.ok(!(await rpc(m,'stg_upi',{p_id:r.id,p_action:'read'})).uri);
 assert.ok((await act(m,'confirm')).error);
 assert.ok((await act(host,'review')).error);
 assert.ok((await act(m,'submit')).error);
 console.log('PASS member self-confirm, host read and duplicate submission blocked');
 step('test admin');
 await login('reviewer','qa-admin1');
 const admin=sessions.reviewer;
 assert.ok((await act(admin,'confirm','000000000000')).error);
 const check=unwrap(await act(admin,'review'));
 assert.equal(check.utr,utr);assert.equal(check.paise,5000);
 unwrap(await act(admin,'confirm'));
 assert.ok((await act(admin,'confirm')).error);
 assert.ok(await token());
 console.log('PASS admin UTR match and single credit');
 step('QR pass');
 await p.goto(base+'ticket/?id='+encodeURIComponent(e.plan_ref));
 await p.locator('.pass-qr .qr svg').waitFor({timeout:18000});
 await p.reload();await p.locator('.pass-qr .qr svg').waitFor({timeout:18000});
 console.log('PASS paid, door token and visible QR after reload');
 step('assign after host account requests a seat');
 const late=await createEvent('late assignment',null,96);
 try {
  await login('requestingHost','qa-host');
  const seat=await request(sessions.requestingHost,late);
  assert.equal(seat.status,'pending');
  const check=()=>rpc(admin,'stg_host_check',{p_ref:late.plan_ref});
  assert.equal((await check()).assigned,false);
  assert.ok((await host.client.rpc('stg_host_check')).error);
  const target=(await q("select h.id from public.host_profiles h join public.users u on u.id=h.user_id join auth.users a on a.id=u.auth_id where a.email='qa-host2@example.invalid' and h.city_slug='ahmedabad' and h.status='active'"))[0];
  assert.ok(target && (await rpc(admin,'stg_host_check')).includes(Number(target.id)));
  await rpc(admin,'admin_submit_request',{p_entity:'event',p_action:'update',p_target:late.id,p_payload:{host_id:Number(target.id)},p_note:'Assign staging QA host'});
  const after=await check();
  assert.equal(after.assigned,true);assert.equal(after.ready,true,after.reason);
  assert.equal((await review(admin,late,seat,'approved')).outcome,'approved');
  console.log('PASS hostless event, host account request, admin assignment and admin approval');
 } finally {await q("update public.custom_plans set is_active=false where id=$1 and title=$2",[late.id,run+' late assignment']);}
} catch(err){console.log('FAIL',phase,clean(err.message).replace(/[\w-]{24,}/g,'...'));process.exitCode=1}
finally{
 if(!e)await q('rollback');if(e)await q("update public.custom_plans set is_active=false where id=$1 and title=$2",[e.id,run+' sandbox']);
 await browser?.close();await db.end();
}
