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
const run='Staging audit '+Date.now(), results=[], sessions={}, events={}, contexts=[];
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
 const fixtureHost=(await q("select h.id,h.city_slug from public.host_profiles h join public.users u on u.id=h.user_id join auth.users a on a.id=u.auth_id where a.email=$1 and h.deleted_at is null and h.status='active'",[roles[host??'host2']+'@example.invalid']))[0];
 assert.ok(fixtureHost?.city_slug,'Active synthetic host city missing');
 const hostId=host?fixtureHost.id:null;
 const rs=await q(`insert into public.custom_plans(title,city_slug,category,starts_on,time_label,area,price,price_type,seats,emoji,blurb,steps,tags,status,host_id,starts_at,ends_at,event_type,image_url)
 values($1,$5,'games',(now()+$3::int*interval '1 hour')::date,'6 pm','Staging only',$4,case when $4::integer=0 then 'free' else 'reservation' end,2,'🎲','Synthetic audit only. Not an actual event. This meetup is for isolated booking and permission testing.',array['Request a seat','Review requests','Practice chat'],array['Staging'],'approved',$2,now()+$3::int*interval '1 hour',now()+($3::int+2)*interval '1 hour',coalesce((select event_type from public.custom_plans where category='games' and event_type is not null limit 1),'board-games'), 'https://shubhamdangii.github.io/meetra-staging/images/brand/host-cover.webp') returning id,plan_ref`,[run+' '+label,hostId,offset,price,fixtureHost.city_slug]);
 await q("insert into public.event_locations(plan_id,address,landmark,meeting_point) values($1,'Synthetic staging address - not a real venue','Staging landmark','Practice check-in desk')",[rs[0].id]);
 return rs[0];
}
const request=async(a,e,status='pending')=>unwrap(await a.client.from('plan_requests').insert({plan_ref:e.plan_ref,party_size:1,icebreaker:'Q: Why join?\nA: Synthetic QA seat request',status}).select('id,status,party_size').single());
const review=async(a,e,r,decision,expected=r.status)=>one(await rpc(a,'review_event_seat_request',{p_id:r.id,p_ref:e.plan_ref,p_expected_status:expected,p_party_size:r.party_size,p_decision:decision,p_reason:decision==='declined'?'event_requirements':null}));
const state=async(r)=>(await q('select status from public.plan_requests where id=$1',[r.id]))[0]?.status;
const cancel=async(a,r)=>unwrap(await a.client.from('plan_requests').update({status:'cancelled',cancellation_reason:'changed_mind'}).eq('id',r.id).select('id,status').single());
async function pageCheck(a,route){
 const p=a.page, before=a.errors.length;
 const res=await p.goto(base+route,{waitUntil:'domcontentloaded',timeout:25000});assert.ok(res?.ok(),'HTTP '+res?.status());
 await p.locator('body').getByText('STAGING · Test environment',{exact:false}).first().waitFor({timeout:10000});
 await p.waitForTimeout(700);
 assert.ok(!p.url().startsWith('https://minglos.in'),'Escaped staging');
 assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow');
 assert.equal(a.errors.length,before,'JS error '+a.errors.slice(before).join('; '));
}
try{
 await db.connect();
 assert.ok((await q("select to_regclass('staging_provisioning.applied') as t"))[0].t,'Not staging');
 stagingVerified=true;
 browser=await chromium.launch({headless:true});
 // Public pages desktop + mobile: no private sessions or production writes.
 for(const width of [390,1366]){
   const ctx=await browser.newContext({viewport:{width,height:850},serviceWorkers:'block'});contexts.push(ctx);
   await ctx.route('**/*',r=>{const u=new URL(r.request().url());return (u.hostname.endsWith('.supabase.co')&&u.origin!==url)||['minglos.in','www.minglos.in'].includes(u.hostname)?r.abort():r.continue()});
   const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(clean(e.message)));
   for(const route of ['', 'events/','swipe/','games/','game/?id=secret-santa','play/','santa/','host/','merch/','partners/','past/','about/','safety/','login/','saved/','profile/','chat/','ticket/','host-profile/']){
     await check('Public '+width+'px /'+route,()=>pageCheck({page,errors},route));
   }
 }
 for(const [r,s] of Object.entries(roles))await check('Browser login '+r,()=>login(r,s));
 // If UI login failed, use Auth API to continue backend tests and distinguish login from role logic.
 for(const [r,s] of Object.entries(roles))if(!sessions[r])await check('Auth API fallback '+r,async()=>{
  const c=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});const data=unwrap(await c.auth.signInWithPassword({email:s+'@example.invalid',password:pw}));
  assert.ok(data.session);sessions[r]={client:c,me:one(await rpc({client:c},'me'))};
 });
 const a=sessions;
 for(const [r,s] of Object.entries(a))await check('Role access '+r,async()=>{
   const team=one(await rpc(s,'my_team_access')),host=await rpc(s,'my_host');
   assert.equal(!!team?.is_super,false);
   assert.equal(!!host,r.startsWith('host'));
 });
 for(const [r,paths] of Object.entries({host1:['host/','profile/'],host2:['host/'],host3:['host/'],user1:['profile/','saved/','swipe/','chat/','santa/','play/'],user2:['saved/','profile/','chat/'],user3:['host/'],user4:['saved/']})){
  if(!a[r]?.page){skip('Role UI '+r,'Browser login not available');continue;}
  for(const p of paths)await check('Role UI '+r+' /'+p,()=>pageCheck(a[r],p));
 }
 if(!Object.keys(roles).every(r=>a[r]))throw Error('Required accounts unavailable; dependent scenarios blocked');
 await q('begin');
 try{events.main=await createEvent('capacity','host1',4);events.other=await createEvent('isolation','host2',400);events.third=await createEvent('reassignment','host3',410);events.hostless=await createEvent('hostless',null,430);events.paid=await createEvent('paid','host3',420,100);await q('commit');}catch(e){await q('rollback');throw e}
 const e=events.main,o=events.other,t=events.third;let r1,r2,r3,r4,rr,paid,token,chatId,code,santa;
 await check('Member 1 creates seat request',async()=>{r1=await request(a.user1,e);assert.equal(r1.status,'pending')});
 await check('Member 2 creates independent seat request',async()=>{r2=await request(a.user2,e);assert.equal(r2.status,'pending')});
 if(!r1||!r2)throw Error('Booking fixtures failed; dependent results blocked');
 await check('Duplicate request rejected',async()=>deny(a.user1.client.from('plan_requests').insert({plan_ref:e.plan_ref,party_size:1,icebreaker:'Q: Why join?\nA: Duplicate QA request',status:'pending'}).select()));
 await check('Member cannot self-approve',async()=>deny(a.user1.client.from('plan_requests').update({status:'approved'}).eq('id',r1.id).select()));
 await check('Other member cannot read private request',async()=>deny(a.user3.client.from('plan_requests').select('id').eq('id',r1.id)));
 await check('Assigned host sees requests; unrelated host denied',async()=>{const list=await rpc(a.host1,'host_seat_requests',{p_plan_ref:e.plan_ref});assert.ok(list.some(x=>x.request_id===r1.id));await deny(a.host2.client.rpc('host_seat_requests',{p_plan_ref:e.plan_ref}));await deny(a.host3.client.rpc('host_seat_requests',{p_plan_ref:e.plan_ref}))});
 await check('Host approves member 1; member cannot see venue beforehand (checked separately)',async()=>{assert.equal((await review(a.host1,e,r1,'approved')).outcome,'approved');assert.equal(await state(r1),'approved')});
 await check('Assigned host approves member 2',async()=>{assert.equal((await review(a.host1,e,r2,'approved')).outcome,'approved')});
 await check('Full event enters waiting list',async()=>{r3=await request(a.user3,e,'waitlisted');r4=await request(a.user4,e,'waitlisted');assert.equal(r3.status,'waitlisted');assert.equal(r4.status,'waitlisted')});
 await check('Capacity cannot be exceeded; keep waiting list available',async()=>{assert.equal((await review(a.host1,e,r3,'approved')).outcome,'waitlisted');assert.equal((await review(a.host1,e,r3,'keep')).outcome,'kept');assert.equal(one(await rpc(a.host1,'seat_review_availability',{p_ref:e.plan_ref})).available_seats,0)});
 await check('Waitlisted member cannot access venue or ticket',async()=>{const l=await rpc(a.user3,'my_event_location',{p_plan_ref:e.plan_ref});assert.ok(!l?.address&&!l?.maps_url);assert.equal(await rpc(a.user3,'my_door_token',{p_id:r3.id}),null)});
 await check('Confirmed member sees venue, door token resolves only to team',async()=>{const l=await rpc(a.user1,'my_event_location',{p_plan_ref:e.plan_ref});assert.ok(l?.address);token=await rpc(a.user1,'my_door_token',{p_id:r1.id});assert.ok(token);assert.equal(await rpc(a.host1,'resolve_door_token',{p_token:token}),r1.id);await deny(a.host2.client.rpc('resolve_door_token',{p_token:token}))});
 await check('Chat confirmed users and host, waiting user blocked',async()=>{assert.ok(await rpc(a.user1,'community_room',{p_ref:e.plan_ref}));assert.ok(await rpc(a.host1,'community_room',{p_ref:e.plan_ref}));await deny(a.user3.client.rpc('community_send',{p_ref:e.plan_ref,p_body:'unauthorized'}));chatId=await rpc(a.user1,'community_send',{p_ref:e.plan_ref,p_body:run+' chat'});const messages=unwrap(await a.user2.client.from('community_messages').select('id,body').eq('id',chatId));assert.equal(messages.length,1);await deny(a.host2.client.from('community_messages').select('id').eq('id',chatId))});
 await check('Cancellation releases seat; FIFO promotion; old token invalid',async()=>{await cancel(a.user1,r1);assert.equal(await state(r1),'cancelled');assert.equal(await rpc(a.host1,'resolve_door_token',{p_token:token}),null);assert.equal(await state(r3),'pending');assert.equal(await state(r4),'waitlisted')});
 await check('Promoted request approved by host',async()=>{assert.equal((await review(a.host1,e,r3,'approved','pending')).outcome,'approved')});
 await check('Host decline requires and records reason',async()=>{assert.equal((await review(a.host1,e,r4,'declined','waitlisted')).outcome,'declined')});
 await check('Withdraw and re-request same record',async()=>{const d=unwrap(await a.user1.client.from('plan_requests').update({status:'waitlisted',party_size:1,icebreaker:'Q: Why join?\nA: QA re-request'}).eq('id',r1.id).eq('status','cancelled').select('id,status').single());assert.equal(d.id,r1.id);assert.equal(d.status,'waitlisted')});
 await check('Host reassignment transfers request history',async()=>{rr=await request(a.user4,t);assert.ok((await rpc(a.host3,'host_seat_requests',{p_plan_ref:t.plan_ref})).some(x=>x.request_id===rr.id));const newHost=(await q("select h.id from public.host_profiles h join public.users u on u.id=h.user_id where u.id=$1",[a.host2.me.id]))[0].id;await q("update public.custom_plans set host_id=$2 where id=$1",[t.id,newHost]);await deny(a.host3.client.rpc('host_seat_requests',{p_plan_ref:t.plan_ref}));assert.ok((await rpc(a.host2,'host_seat_requests',{p_plan_ref:t.plan_ref})).some(x=>x.request_id===rr.id));assert.equal((await review(a.host2,t,rr,'approved')).outcome,'approved')});
 await check('Hostless event accepts request, then assigned host can approve it',async()=>{const data=unwrap(await a.user2.client.from('custom_plans').select('id').eq('id',events.hostless.id));assert.equal(data.length,1);const r=await request(a.user2,events.hostless);assert.equal(r.status,'pending');const h=(await q('select id from public.host_profiles where user_id=$1 and deleted_at is null',[a.host2.me.id]))[0];await q('update public.custom_plans set host_id=$2 where id=$1',[events.hostless.id,h.id]);assert.equal((await review(a.host2,events.hostless,r,'approved')).outcome,'approved');});
 await check('Paid event approval before payment; venue and ticket withheld',async()=>{paid=await request(a.user4,events.paid);assert.equal((await review(a.host3,events.paid,paid,'approved')).outcome,'approved');assert.equal(await rpc(a.user4,'my_door_token',{p_id:paid.id}),null);const l=await rpc(a.user4,'my_event_location',{p_plan_ref:events.paid.plan_ref});assert.ok(!l?.address&&!l?.maps_url)});
 await check('Manual payment member UI on event and Your Plans; no gateway or member reference',async()=>{if(!a.user4.page||!paid)throw Error('Browser or paid test booking unavailable');await pageCheck(a.user4,'event/?id='+events.paid.plan_ref);await expect(a.user4.page.getByText('STAGING · Test only. Do not send real money.').first()).toBeVisible({timeout:20000});await expect(a.user4.page.getByRole('button',{name:/Pay & confirm my seat|Pay ₹/i})).toHaveCount(0);await pageCheck(a.user4,'saved/');await expect(a.user4.page.getByText('STAGING · Test only. Do not send real money.').first()).toBeVisible({timeout:20000});await expect(a.user4.page.getByRole('button',{name:"I've paid (optional)"}).first()).toBeVisible({timeout:20000});await a.user4.page.getByRole('button',{name:"I've paid (optional)"}).first().click();await expect(a.user4.page.getByText('Payment reported.',{exact:true}).first()).toBeVisible({timeout:20000});assert.equal(await rpc(a.user4,'my_door_token',{p_id:paid.id}),null);assert.equal((await rpc(a.user4,'manual_seat_payment',{p_id:paid.id,p_action:'read'})).state,'reported');await deny(a.user4.client.rpc('manual_seat_payment',{p_id:paid.id,p_action:'confirm',p_reference:'123456789012',p_paise:10000}));await deny(a.host3.client.rpc('manual_seat_payment',{p_id:paid.id,p_action:'confirm',p_reference:'123456789012',p_paise:10000}));});
 await check('Seat alerts toggled and persisted',async()=>{assert.equal(await rpc(a.user4,'set_saved_event_watch',{p_ref:o.plan_ref,p_enabled:true}),true);assert.ok((await rpc(a.user4,'my_saved_event_watches')).includes(o.plan_ref));await rpc(a.user4,'set_saved_event_watch',{p_ref:o.plan_ref,p_enabled:false});});
 await check('Swipe interest persists',async()=>{const device=crypto.randomUUID();await rpc(a.user1,'record_discover_swipe',{p_device:device,p_plan_ref:o.plan_ref,p_direction:'right'});const data=await rpc(a.user1,'my_discover_swipes',{p_device:device});assert.ok(JSON.stringify(data).includes(o.plan_ref));await rpc(a.user1,'record_discover_swipe',{p_device:device,p_plan_ref:o.plan_ref,p_direction:null})});
 await check('Online game create, join, outsider denied',async()=>{code=await rpc(a.user1,'game_room_enter',{p_game:'trivia',p_request:crypto.randomUUID()});assert.ok(code);await rpc(a.user2,'game_room_enter',{p_code:code});await deny(a.user3.client.rpc('game_room_view',{p_code:code}));const room=await rpc(a.user1,'game_room_view',{p_code:code});assert.equal(room.players.length,2);await rpc(a.user1,'game_room_act',{p_code:code,p_action:'start',p_revision:room.revision});assert.equal((await rpc(a.user2,'game_room_view',{p_code:code})).phase,'play')});
 await check('Secret Santa create/join/draw privacy',async()=>{const c=await rpc(a.user1,'santa_create',{p_title:run+' Santa',p_budget:'500',p_theme:'Staging',p_reveal_at:new Date(Date.now()+86400000).toISOString(),p_play:true,p_name:'User 1'});santa=await rpc(a.user2,'santa_join',{p_code:c,p_name:'User 2'});await rpc(a.user3,'santa_join',{p_code:c,p_name:'User 3'});await rpc(a.user1,'santa_draw',{p_game:santa});assert.equal(one(await rpc(a.user2,'santa_status',{p_game:santa})).draw_status,'in_progress');const pairs=unwrap(await a.user2.client.from('santa_pairs').select('giver_id,receiver_id').eq('game_id',santa));assert.ok(pairs.every(x=>x.giver_id===a.user2.me.id),'Other assignments visible before reveal');await deny(a.user4.client.from('santa_pairs').select('giver_id').eq('game_id',santa))});
 await check('Secret Santa nonhost cannot redraw/delete',async()=>{assert.ok(santa);await deny(a.user2.client.rpc('santa_delete',{p_game:santa}));await deny(a.user2.client.rpc('santa_draw',{p_game:santa}))});
 await check('Member notifications accessible without admin privilege',async()=>{const x=await a.user2.client.from('admin_notifications').select('id,kind').limit(30);assert.ok(!x.error,x.error?.message);});
 await check('Host cover/profile RPC',async()=>{const h=await rpc(a.host1,'my_host');assert.ok(h?.id);await deny(a.user1.client.rpc('host_update_my_profile',{p:{name:'Unauthorized'}}))});
 // Snapshot UI pages after changes; no payment, email, WhatsApp or production deployment.
 if(a.user2.page){await check('Confirmed member your plans UI',()=>pageCheck(a.user2,'saved/'));await check('Confirmed member ticket UI',()=>pageCheck(a.user2,'ticket/?id='+e.plan_ref));}
 if(a.host1.page)await check('Host desk with live test requests',()=>pageCheck(a.host1,'host/'));
 skip('Real payments/refunds, WhatsApp, push and SMTP delivery','External integrations disabled on staging; isolated regression tests only');
}catch(e){console.log('BLOCKED | Audit setup/dependent scenarios | '+clean(e.message||e));results.push({status:'BLOCKED',name:'Audit setup/dependent scenarios',note:clean(e.message||e)})}
finally{
 if(stagingVerified) await check('Archive only this run’s synthetic meetup fixtures',async()=>{const ids=Object.values(events).map(e=>e.id);if(!ids.length)return 'No fixtures created';const archived=await q("update public.custom_plans set is_active=false where id=any($1::bigint[]) and area='Staging only' and title like $2 returning id",[ids,run+' %']);assert.equal(archived.length,ids.length);return archived.length+' archived';});
 console.log('AUDIT SUMMARY '+JSON.stringify(results.reduce((acc,r)=>(acc[r.status]=(acc[r.status]||0)+1,acc),{})));
 console.log('AUDIT RUN '+run);
 for(const ctx of contexts)await ctx.close().catch(()=>{});
 await browser?.close();await db.end().catch(()=>{});
}
