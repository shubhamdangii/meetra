// Isolated staging audit. Only a per-run synthetic city admin signs in; no main-admin account.
import { chromium, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';
const ref='xzpujadspyhrtassekkd', url=`https://${ref}.supabase.co`, base='http://localhost:3100/meetra-staging/';
const key=process.env.STAGING_SUPABASE_ANON_KEY, dbPassword=process.env.STAGING_DB_PASSWORD;
if(process.env.STAGING_SUPABASE_URL!==url||!key||!dbPassword) throw Error('Exact isolated staging configuration required');
const tag='City desk audit '+Date.now(), email=`qa-subadmin-run-${crypto.randomUUID()}@example.invalid`, password=crypto.randomBytes(32).toString('base64url');
const db=new pg.Client({host:'aws-1-ap-northeast-1.pooler.supabase.com',port:5432,user:'postgres.'+ref,database:'postgres',password:dbPassword,ssl:{rejectUnauthorized:true},connectionTimeoutMillis:20000});
const q=async(s,p=[]) => (await db.query(s,p)).rows;
const result=[], errors=[]; let browser, page, ctx, actor, client, stageVerified=false, inTx=false, authId, claims;
const redact=e=>String(e?.message||e).replaceAll(password,'[redacted]').replaceAll(dbPassword,'[redacted]').replaceAll(key,'[redacted]').replace(/eyJ[A-Za-z0-9_.-]+/g,'[token]').replace(/\s+/g,' ').slice(0,260);
async function check(name,fn){try{const note=await fn();result.push(['PASS',name]);console.log('PASS | '+name+(note?' | '+note:''));return true}catch(e){result.push(['FAIL',name]);console.log('FAIL | '+name+' | '+redact(e));return false}}
function blocked(name,note){result.push(['BLOCKED',name]);console.log('BLOCKED | '+name+' | '+note)}
function totp(secret){const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='';for(const c of secret.toUpperCase().replace(/=|\s/g,'')){const i=alphabet.indexOf(c);if(i<0)throw Error('Invalid synthetic authenticator seed');bits+=i.toString(2).padStart(5,'0')}const bytes=Buffer.from((bits.match(/.{8}/g)||[]).map(b=>parseInt(b,2)));const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));const h=crypto.createHmac('sha1',bytes).update(counter).digest();return String((h.readUInt32BE(h[h.length-1]&15)&0x7fffffff)%1000000).padStart(6,'0')}
const one=v=>Array.isArray(v)?v[0]:v;
const unwrap=r=>{if(r.error)throw Error((r.error.code||'')+' '+r.error.message);return r.data};
const rpc=async(fn,args={})=>unwrap(await client.rpc(fn,args));
const session=async()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)||'null'),'sb-'+ref+'-auth-token');
async function setupActor(){authId=crypto.randomUUID();await q('begin');try{
 await q(`insert into auth.users(instance_id,id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at,confirmation_token,recovery_token,email_change,email_change_token_new) values('00000000-0000-0000-0000-000000000000',$1,'authenticated','authenticated',$2,extensions.crypt($3,extensions.gen_salt('bf')),now(),'{"provider":"email","providers":["email"]}',$4,now(),now(),'','','','')`,[authId,email,password,JSON.stringify({full_name:tag})]);
 await q(`insert into auth.identities(id,user_id,identity_data,provider,provider_id,last_sign_in_at,created_at,updated_at) values(gen_random_uuid(),$1,$2,'email',$3,now(),now(),now())`,[authId,JSON.stringify({sub:authId,email,email_verified:true}),authId]);
 actor=(await q('select id from public.users where auth_id=$1',[authId]))[0].id;
 await q("update public.users set city_slug='ahmedabad',occupation='Synthetic test account' where id=$1",[actor]);
 await q("update public.user_private set full_name=$2,date_of_birth='1995-01-01',gender='prefer_not_to_say',accepted_rules_at=now() where user_id=$1",[actor,tag]);
 await q("insert into public.city_admins(user_id,city_slug) values($1,'ahmedabad')",[actor]);
 await q('commit');
 }catch(e){await q('rollback');throw e}}
async function refreshClient(){const s=await session();assert.equal(s.user.email,email);claims=JSON.parse(Buffer.from(s.access_token.split('.')[1],'base64url'));client=createClient(url,key,{global:{headers:{Authorization:'Bearer '+s.access_token}},auth:{persistSession:false,autoRefreshToken:false}});return s}
async function go(path){const r=await page.goto(base+path,{waitUntil:'domcontentloaded',timeout:30000});assert.ok(r?.ok());await expect(page.getByText('STAGING · Test environment',{exact:false}).first()).toBeVisible({timeout:15000})}
const desk=()=>page.locator('.admin-v2-pagehead');
async function signedIn(){await expect(desk()).toBeVisible({timeout:25000});await expect(desk()).toContainText('Ahmedabad');assert.ok(!(await page.locator('.admin-v2-role').innerText()).includes('Main admin'))}
const denied=async(fn,p={})=>{const r=await client.rpc(fn,p);assert.ok(r.error||r.data===null||(Array.isArray(r.data)&&r.data.length===0),'Forbidden RPC disclosed data or succeeded')};
async function checkWidth(width){await page.setViewportSize({width,height:850});await go('admin/?tab=hosts');await signedIn();await expect(page.getByRole('heading',{name:'Host applications',exact:true})).toBeVisible();await expect(page.locator('#apps-city')).toHaveCount(0);await page.getByRole('textbox',{name:'Search applications'}).fill(tag);await expect(page.locator('.v3-list-row')).toHaveCount(1,{timeout:15000});const summary=page.locator('.admin-v3-workspace > .toolbar2 > b');const label=(await page.locator('.admin-v2-description').innerText()).trim();console.log('INFO | City matching summary: '+await summary.innerText());await expect(summary).toHaveText('Matching applications (1 in '+label+')');await page.locator('.v3-list-row').click();const modal=page.getByRole('dialog',{name:'Review application'});await expect(modal).toBeVisible();await expect(modal.locator('.v3-facts dt')).toHaveText(['Applied']);await expect(modal.getByRole('button',{name:'Schedule call'})).toBeVisible();await expect(modal.getByRole('button',{name:'Reject',exact:true})).toBeVisible();await expect(modal.getByRole('button',{name:/Approve as host/})).toHaveCount(0);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow');await modal.getByRole('button',{name:'Close',exact:true}).click();await expect(modal).toHaveCount(0);}
try{
 await db.connect();assert.ok((await q("select to_regclass('staging_provisioning.applied') marker"))[0].marker,'Not the isolated staging database');stageVerified=true;await setupActor();
 // Synthetic applicant belongs to the same ephemeral test identity. No existing account or data modified.
 await q("insert into public.host_applications(user_id,city_slug,status) values($1,'ahmedabad','applied')",[actor]);
 await q("insert into public.host_applications(user_id,city_slug,status,plan_title,category,experience) values($1,'ahmedabad','rejected','Legacy meetup','games','Synthetic legacy experience')",[actor]);
 browser=await chromium.launch();ctx=await browser.newContext({viewport:{width:1366,height:850},serviceWorkers:'block'});await ctx.route('**/*',r=>{const u=new URL(r.request().url());return (u.hostname.endsWith('.supabase.co')&&u.origin!==url)||['minglos.in','www.minglos.in','api.razorpay.com','checkout.razorpay.com','wa.me','api.whatsapp.com'].includes(u.hostname)?r.abort():r.continue()});page=await ctx.newPage();page.on('pageerror',e=>errors.push(redact(e)));
 if(!await check('Synthetic Sub Admin browser login and city role',async()=>{await go('login/?next=%2Fadmin%2F');await page.locator('#em').fill(email);await page.locator('#pw').fill(password);await page.getByRole('button',{name:/^Log in/}).last().click();await expect.poll(async()=>!!(await session())?.access_token,{timeout:25000}).toBe(true);await refreshClient();const r=one(await rpc('my_team_access'));assert.equal(r.is_super,false);assert.deepEqual(r.cities,['ahmedabad']);}))throw Error('Login failed');
 await go('admin/');
 if(!await check('MFA enrollment and UI gate',async()=>{await expect(page.getByRole('heading',{name:'Admin security',exact:true})).toBeVisible({timeout:15000});await expect(desk()).toHaveCount(0);await page.getByRole('button',{name:'Set up authenticator'}).click();await expect(page.locator('.admin-security-enrollment code')).toHaveCount(1,{timeout:15000});const secret=await page.locator('.admin-security-enrollment code').textContent();if(Date.now()%30000>25000)await page.waitForTimeout(5200);await page.locator('#admin-auth-code').fill(totp(secret));await page.getByRole('button',{name:'Verify authenticator',exact:true}).click();await signedIn();await refreshClient();assert.equal(claims.aal,'aal2');assert.equal(one(await rpc('admin_security_status')).unlocked,true)}))throw Error('MFA verification failed');
 await check('Actual authenticated Overview RPC and single-city scoping',async()=>{
   const data=await rpc('city_admin_operations',{p_city:null});assert.ok(data.host_applications>=1);assert.ok(data.upcoming.every(e=>e.city_slug==='ahmedabad'));assert.ok(data.activity.every(e=>e.city_slug==='ahmedabad'));
   await denied('city_admin_operations',{p_city:'jaipur'});
 });
 for(const width of [320,390,820,1366])await check('Overview responsive layout, task links and read-only event list at '+width+'px',async()=>{
   await page.setViewportSize({width,height:850});await go('admin/');await signedIn();await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible();
   await expect(page.getByRole('heading',{name:'Live & upcoming events'})).toBeVisible({timeout:15000});
   await expect(page.getByRole('heading',{name:'Recent city activity'})).toBeVisible();
   await expect(page.getByRole('heading',{name:'Escalate to Main Admin'})).toBeVisible();
   await expect(page.getByRole('button',{name:'Send escalation'})).toBeDisabled();
   await expect(page.locator('.admin-v2-nav').getByRole('button',{name:/^Host applications, [1-9]/})).toBeVisible();
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow');
   for(const [button,title] of [['Seat requests to review','Seat requests'],['Host applications to review','Host applications'],['Check-ins due today','Door check-in']]){
     await page.getByRole('button',{name:new RegExp(button)}).click();await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
     await page.getByRole('button',{name:'Overview',exact:true}).click();await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Live & upcoming events'})).toBeVisible();
   }
 });
 await check('Escalation UI validation and acknowledgement (mock transport; real DB delivery tested separately)',async()=>{
   await go('admin/');await signedIn();await expect(page.getByRole('heading',{name:'Escalate to Main Admin'})).toBeVisible();
   const send=page.getByRole('button',{name:'Send escalation'});const summary=page.getByRole('textbox',{name:'Issue summary'});
   await summary.fill('short');await expect(send).toBeDisabled();
   await page.route('**/rest/v1/rpc/city_admin_escalate',async route=>{const body=route.request().postDataJSON();assert.equal(body.p_city,'ahmedabad');assert.equal(body.p_category,'event');assert.ok(body.p_message.includes(tag));await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({id:12345,duplicate:false})})});
   await page.getByLabel('Issue category').selectOption('event');await summary.fill(tag+' synthetic escalation UI');await expect(send).toBeEnabled();await send.click();
   await expect(page.getByRole('status').filter({hasText:'Sent to Main Admin · #12345'})).toBeVisible();await expect(summary).toHaveValue('');
   await page.unroute('**/rest/v1/rpc/city_admin_escalate');
 });
 await check('Privileged deep links cannot open Main Admin pages',async()=>{
   for(const tab of ['payments','users','team','events','cities','approvals','activity']){await go('admin/?tab='+tab);await signedIn();await expect(page.getByRole('heading',{name:'Overview',exact:true})).toBeVisible()}
 });
 for(const width of [390,820,1366])await check('Single city, short application fields and permission controls at '+width+'px',()=>checkWidth(width));
 await check('Legacy provided fields retained on closed host applications',async()=>{await page.getByRole('combobox',{name:'Application status'}).selectOption('all');await expect(page.locator('.v3-list-row')).toHaveCount(2,{timeout:10000});await page.locator('.v3-list-row').filter({hasText:'Legacy meetup'}).click();const modal=page.getByRole('dialog',{name:'Review application'});await expect(modal.locator('.v3-facts dt')).toHaveText(['Applied','Plan','Category','Experience']);await expect(modal.getByText('Synthetic legacy experience',{exact:true})).toBeVisible();await modal.getByRole('button',{name:'Close',exact:true}).click();await expect(modal).toHaveCount(0)});
 for(const width of [390,820,1366])await check('Ideas filter behavior and independent search at '+width+'px',async()=>{await page.setViewportSize({width,height:850});await go('admin/?tab=interest');await signedIn();await expect(page.getByRole('heading',{name:'Interest',exact:true})).toBeVisible();const eventSearch=page.getByPlaceholder('Plan or area…');await eventSearch.fill('event filter');await page.getByLabel('When',{exact:true}).selectOption('past',{timeout:10000});await expect(page.getByLabel('Sort by',{exact:true})).toBeVisible();await page.getByRole('button',{name:'Ideas from Discover',exact:true}).click();await expect(page.getByLabel('When',{exact:true})).toHaveCount(0);await expect(page.getByLabel('Sort by',{exact:true})).toHaveCount(0);await expect(page.getByText('Only plans with swipes or requests',{exact:true})).toHaveCount(0);await expect(page.locator('.v3-metrics')).toHaveCount(0);await expect(page.getByRole('combobox',{name:'Show ideas'})).toBeVisible();const ideas=page.getByPlaceholder('Search ideas…');await expect(ideas).toHaveValue('');await ideas.fill('synthetic search');await page.getByRole('button',{name:'Event demand',exact:true}).click();await expect(eventSearch).toHaveValue('event filter');await expect(page.getByLabel('When',{exact:true})).toHaveValue('past');await page.getByRole('button',{name:'Ideas from Discover',exact:true}).click();await expect(ideas).toHaveValue('synthetic search');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'Horizontal overflow')});
 await check('Multi-city selector shows and filters assigned cities only',async()=>{const other=(await q("select slug,name from public.cities where slug <> 'ahmedabad' and is_live order by slug limit 1"))[0];assert.ok(other,'No second active staging city');await q("insert into public.city_admins(user_id,city_slug) values($1,$2)",[actor,other.slug]);await go('admin/?tab=hosts');await signedIn();await expect(page.locator('#apps-city')).toBeVisible({timeout:15000});const select=page.locator('#apps-city');const opts=await select.locator('option').evaluateAll(els=>els.map(e=>e.value));assert.deepEqual(opts.sort(),['all','ahmedabad',other.slug].sort());await expect(select.locator('option').first()).toHaveText('Assigned cities');await page.getByRole('textbox',{name:'Search applications'}).fill(tag);await expect(page.locator('.v3-list-row')).toHaveCount(1,{timeout:15000});await select.selectOption(other.slug);await expect(page.locator('.v3-list-row')).toHaveCount(0);const summary=page.locator('.admin-v3-workspace > .toolbar2 > b');console.log('INFO | Multi-city matching summary: '+await summary.innerText());await expect(summary).toHaveText('Matching applications (0 in '+other.name+')');await page.getByRole('button',{name:'Reset to assigned cities'}).click();await expect(page.locator('.v3-list-row')).toHaveCount(1);});
 await check('Overview multi-city filter limits scope',async()=>{
   await go('admin/');await signedIn();await expect(page.getByLabel('City',{exact:true})).toBeVisible();const select=page.getByLabel('City',{exact:true});
   const options=await select.locator('option').evaluateAll(els=>els.map(e=>e.value));assert.equal(options.length,3);
   const second=options.find(x=>x&&x!=='ahmedabad');await select.selectOption(second);await expect(page.getByRole('heading',{name:'Live & upcoming events'})).toBeVisible();
   const d=await rpc('city_admin_operations',{p_city:second});assert.ok(d.upcoming.every(e=>e.city_slug===second));
   await select.selectOption('');await expect(page.getByRole('heading',{name:'Live & upcoming events'})).toBeVisible();
 });
 await check('No browser JavaScript errors',async()=>{assert.deepEqual(errors,[])});
}catch(e){blocked('Dependent audit cases',redact(e))}
finally{if(stageVerified&&authId)await check('Remove synthetic applicant and all temporary city roles and auth identity',async()=>{await q('begin');try{await q('delete from public.host_applications where user_id=$1',[actor]);await q('delete from public.city_admins where user_id=$1',[actor]);await q('delete from auth.users where id=$1 and email=$2',[authId,email]);await q('commit');assert.equal((await q('select id from auth.users where id=$1',[authId])).length,0)}catch(e){await q('rollback');throw e}});await ctx?.close().catch(()=>{});await browser?.close().catch(()=>{});await db.end().catch(()=>{});console.log('AUDIT SUMMARY '+JSON.stringify(result.reduce((o,[s])=>(o[s]=(o[s]||0)+1,o),{})));if(result.some(([s])=>s!=='PASS'))process.exitCode=1;}
