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
const run='Cashfree QA '+Date.now(), results=[], sessions={}, events={}, contexts=[];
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
 browser=await chromium.launch({headless:true});
 await login('member','qa-user4');
 await login('host','qa-host3');
 const {member:m,host}=sessions, p=m.page;
 p.on('console',msg=>{if(msg.text().includes('Content Security Policy')) console.log('CSP',msg.text().match(/https:\/\/[\w.-]+/g)?.slice(0,2))});
 p.on('response',async res=>{if(res.url()===url+'/functions/v1/cashfree-sandbox'&&res.request().method()==='POST'){
 const data=await res.json().catch(()=>({}));
 console.log('Cashfree response',res.status(),!!data.session,!!data.request?.paid_at,clean(data.error||''));
 }});
 step('synthetic event');
 e=await createEvent('sandbox','host3',72,50);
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
 step('checkout');
 await p.goto(base+'saved/');
 const card=p.locator('article').filter({hasText:run});
 await card.waitFor({timeout:24000});
 console.log('Booking UI', (await card.innerText()).slice(-270));
 await card.getByRole('button',{name:/Test Cashfree/}).click({timeout:7000});
 const ctx=m.ctx;
 let submitted=false;
 for(let i=0;i<36;i++){
  await p.waitForTimeout(2200);
  const state=(await q('select paid_at is not null as paid from public.plan_requests where id=$1',[r.id]))[0];
  if(state.paid)break;
  if(i%5===1)console.log('UI', (await p.locator('body').innerText()).split('\n').filter(x=>/unavailable|could not|sandbox|unconfirmed/i.test(x)).slice(-4).map(x=>x.slice(0,95)));
  for(const page of ctx.pages())for(const frame of page.frames()){
   const u=new URL(frame.url()||'about:blank');
   if(i===1)console.log('UI frame',u.hostname);
   if(!/^https:\/\/(sandbox|payments-test|test|payments-test-web|payments)\.cashfree\.com$/.test(u.origin))continue;
   if(i%4===1)console.log('Gateway',u.hostname,(await frame.locator('body').innerText({timeout:1500}).catch(()=>'')).replace(/\d{5,}|[\w-]{22,}/g,'...').slice(0,390));
   if(submitted)continue;
   const vpa=frame.locator('input[placeholder*="upi" i],input[placeholder*="vpa" i],input[placeholder*="@"]').first();
   if(await vpa.isVisible()){
    await vpa.fill('testsuccess@gocash',{timeout:2500});
    const pay=frame.getByRole('button',{name:/pay|verify|proceed/i}).last();
    if(await pay.isEnabled({timeout:2000})){await pay.click({timeout:4000});submitted=true;console.log('Sandbox UPI submitted')}
   }else{
    const upi=frame.getByText(/^(UPI|Enter UPI ID|UPI ID|Pay using UPI ID|Pay via UPI ID)$/i).last();
    if(await upi.isVisible())await upi.click({timeout:2200}).catch(()=>{});
   }
  }
 }
 step('server verification');
 const pay=await q("select amount,status,method,rzp_payment_id like 'pay_CFSTG%' as provider from public.payments where request_id=$1",[r.id]);
 console.log('Payment state',pay);
 assert.equal(pay.length,1);assert.equal(pay[0].status,'paid');assert.equal(Number(pay[0].amount),5000);assert.equal(pay[0].provider,true);
 assert.ok(await token());
 step('QR pass');
 await p.goto(base+'ticket/?id='+encodeURIComponent(e.plan_ref));
 await p.locator('.pass-qr .qr svg').waitFor({timeout:18000});
 await p.reload();await p.locator('.pass-qr .qr svg').waitFor({timeout:18000});
 console.log('PASS paid, door token and visible QR after reload');
} catch(err){console.log('FAIL',phase,clean(err.message).replace(/[\w-]{24,}/g,'...'));process.exitCode=1}
finally{
 if(!e)await q('rollback');if(e)await q("update public.custom_plans set is_active=false where id=$1 and title=$2",[e.id,run+' sandbox']);
 await browser?.close();await db.end();
}
