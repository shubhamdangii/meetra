// Disposable PGlite database: no production credentials or external notifications.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { PGlite } = await import(process.env.PGLITE_MODULE || "@electric-sql/pglite");
const db = new PGlite();
const read = name => readFile(new URL("../../../"+name,import.meta.url),"utf8");
const sql = (q,p=[])=>db.query(q,p);
const migration = n=>read("supabase/migrations/"+n+".sql");
const hostA="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",hostB="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",admin="cccccccc-cccc-4ccc-8ccc-cccccccccccc",member="dddddddd-dddd-4ddd-8ddd-dddddddddddd",member2="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
try{
 await db.exec(await read("supabase/tests/payment_fixture.sql"));
 await db.exec(`
 create schema auth;
 create table auth.users(id uuid primary key,email_confirmed_at timestamptz,email text);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 alter table users add column display_name text, add column avatar_url text, add column occupation text, add column profile_score integer default 100;
 create table user_private(user_id uuid,full_name text,phone text,instagram_url text,linkedin_url text,phone_verified_at timestamptz,email_verified_at timestamptz);
 create table host_profiles(id bigint primary key,user_id uuid,status text,deleted_at timestamptz);
 alter table custom_plans add column host_id bigint;
 alter table plan_requests add column created_at timestamptz default now(),add column decided_at timestamptz,add column auto_closed_at timestamptz,add column reconfirmed_at timestamptz;
 create table city_admins(city_slug text,user_id uuid);
 create table admin_notifications(id bigserial,user_id uuid,kind text,title text,body text,link text,read_at timestamptz);
 alter table admin_notifications enable row level security;
 create table private.attendance_pilot_plans(plan_ref text);
 create table private.attendance_pilot_cancellations(request_id bigint,party_size smallint);
 create table test_audit(actor uuid,action text,entity text,entity_id text,details jsonb);
 create function private.current_user_id() returns uuid language sql stable security definer set search_path='' as $$select id from public.users where auth_id=auth.uid() and not is_banned$$;
 create function private.is_plan_host(ref text) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.custom_plans e join public.host_profiles h on h.id=e.host_id where e.plan_ref=ref and e.deleted_at is null and h.deleted_at is null and h.status='active' and h.user_id=private.current_user_id())$$;
 create function private.can_manage_plan(ref text) returns boolean language sql stable as $$select auth.uid()='${admin}'::uuid$$;
 create function private.is_team() returns boolean language sql stable as $$select auth.uid()='${admin}'::uuid$$;
 create function private.main_admin_ids() returns setof uuid language sql stable as $$select '${admin}'::uuid$$;
 create function private.plan_city(ref text) returns text language sql as $$select 'test-city'::text$$;
 create function private.event_ready(e public.custom_plans) returns boolean language sql as $$select e.status='approved' and e.is_active and e.deleted_at is null and e.host_id is not null$$;
 create function private.plan_started(ref text) returns boolean language sql stable as $$select exists(select 1 from public.custom_plans where plan_ref=ref and starts_at<=now())$$;
 create function private.notify(u uuid,k text,t text,b text,l text) returns void language sql as $$insert into public.admin_notifications(user_id,kind,title,body,link) values(u,k,t,b,l)$$;
 create function private.log(a text,e text,i text,s text,d jsonb) returns void language sql as $$insert into public.test_audit values(auth.uid(),a,e,i,d)$$;
 drop function private.plan_price(text);
 create function private.plan_price(ref text) returns table(seats int) language sql as $$select p.seats from public.custom_plans p where p.plan_ref=ref$$;
 grant usage on schema private,auth to authenticated,anon;
 grant select,update(status,party_size,icebreaker) on plan_requests to authenticated;
 grant select on admin_notifications to authenticated;
 alter table plan_requests enable row level security;
 create policy own_read on plan_requests for select to authenticated using(user_id=private.current_user_id() or private.can_manage_plan(plan_ref));
 create policy own_write on plan_requests for update to authenticated using(user_id=private.current_user_id() or private.can_manage_plan(plan_ref));
 `);
 const queue=await migration("20261202010000_seat_queue_expired");
 await db.exec(queue.slice(queue.indexOf("create or replace function private.rebalance_waitlist"),queue.indexOf("create or replace function private.expired_request_lock")));
 await db.exec(await migration("20261208090000_event_seat_capacity"));
 await db.exec(await migration("20261210200000_host_seat_review"));
 await db.exec(await migration("20261210230000_full_event_review"));
 await db.exec(await migration("20261211010000_seat_review_single_result"));
 const paginated=await migration("20261209160000_admin_history_pagination");
 await db.exec(paginated.slice(0,paginated.indexOf("create or replace function public.admin_approvals_page")));
 await db.exec(await migration("20261209140000_approval_before_payment"));
 await db.exec(await migration("20261218160000_whatsapp_manual_booking_payment"));
 await db.exec("create trigger plan_request_rules before insert or update on plan_requests for each row execute function private.plan_request_rules()");

 for(const id of [hostA,hostB,admin,member,member2]) {
  await sql("insert into users(id,auth_id,display_name) values($1,$1,$2)",[id,id.slice(0,1)]);
  await sql("insert into auth.users values($1,now(),$2)",[id,id.slice(0,1)+"@example.test"]);
 }
 await sql("insert into host_profiles values(1,$1,'active',null),(2,$2,'active',null)",[hostA,hostB]);
 await db.exec("insert into custom_plans(plan_ref,city_slug,title,host_id,seats,status,price,price_type,starts_on,starts_at,ends_at,booking_closes_at) values ('event-a','test-city','Alpha',1,2,'approved',199,'reservation',current_date+1,now()+interval '1 day',now()+interval '26 hours',now()+interval '23 hours'),('event-b','test-city','Beta',2,2,'approved',150,'reservation',current_date+1,now()+interval '1 day',now()+interval '26 hours',now()+interval '23 hours'),('event-free','test-city','Free',1,2,'approved',0,'free',current_date+1,now()+interval '1 day',now()+interval '26 hours',now()+interval '23 hours'),('event-old','test-city','Legacy',1,2,'approved',100,'reservation',current_date+1,now()+interval '1 day',now()+interval '26 hours',now()+interval '23 hours'),('event-late','test-city','Late',1,2,'approved',100,'reservation',current_date+1,now()+interval '1 day',now()+interval '26 hours',now()+interval '23 hours')");
 const req=async(id,ref,party=1)=>(await sql("insert into plan_requests(user_id,plan_ref,party_size) values($1,$2,$3) returning id",[id,ref,party])).rows[0].id;
 const legacy=await req(member,"event-old");
 await sql("update plan_requests set status='approved' where id=$1",[legacy]);
 await sql("insert into payments(user_id,plan_ref,request_id,party_size,amount,rzp_order_id,status) values($1,'event-old',$2,1,10000,'order_legacy','created')",[member,legacy]);
 await db.exec(await migration("20261223140000_manual_seat_payment_workflow"));
 const as=async(id,fn)=>{await sql("select set_config('test.uid',$1,false)",[id]);await db.exec("set role authenticated");try{return await fn();}finally{await db.exec("reset role");await sql("select set_config('test.uid','',false)");}};
 const act=(user,id,ref,party)=>as(user,()=>sql("select * from review_event_seat_request($1,$2,'pending',$3,'approved',null)",[id,ref,party]).then(r=>r.rows[0].outcome));
 const payment=(user,id,action,ref=null,paise=null)=>as(user,()=>sql("select manual_seat_payment($1,$2,$3,$4) as result",[id,action,ref,paise]).then(r=>r.rows[0].result));
 const stored=async(id)=>(await sql("select status,paid_at,paid_amount,refund_status from plan_requests where id=$1",[id])).rows[0];
 const paymentQueue=()=>as(admin,()=>sql("select admin_seat_requests_page(null,null,null,null,null,'payment_due',null,'',null,1,1) as result").then(r=>r.rows[0].result));

 const a=await req(member,"event-a",2),b=await req(member2,"event-b"),free=await req(member,"event-free"),late=await req(member2,"event-late");
 await assert.rejects(payment(member,a,"report"),/Payment is not available/);
 assert.equal(await act(hostA,a,"event-a",2),"approved");
 assert.equal((await stored(a)).paid_at,null,"approval does not confirm payment");
 assert.equal((await payment(member,a,"read")).paise,39800);
 assert.equal((await payment(member,a,"read")).state,"ready");
 assert.equal((await payment(member,a,"read")).email,null);
 assert.equal((await payment(admin,a,"read_admin")).email,"d@example.test");
 await assert.rejects(payment(member2,a,"read"),{code:"42501"});
 await assert.rejects(payment(hostA,a,"confirm","123456789012",39800),{code:"42501"});
 await assert.rejects(payment(member,a,"confirm","123456789012",39800),{code:"42501"});
 await assert.rejects(as(member,()=>sql("update plan_requests set paid_at=now() where id=$1",[a])),{code:"42501"});
 await assert.rejects(as(member,()=>sql("select * from private.manual_seat_payment_intents")),{code:"42501"});
 await assert.rejects(as(admin,()=>sql("select admin_record_whatsapp_payment($1,'event-a','123456789012')",[a])),{code:"42501"});
 assert.equal((await payment(admin,a,"sent")).state,"instructions_shared");
 assert.equal((await payment(member,a,"report")).state,"reported","one optional tap, without any transaction number");
 assert.equal((await payment(member,a,"report")).state,"reported");
 assert.equal((await stored(a)).paid_at,null);
 assert.equal((await sql("select count(*)::int n from admin_notifications where title='Guest reported a payment'")).rows[0].n,1);
 const q1=await paymentQueue();assert(q1.items.some(i=>String(i.request_id)===String(a)&&i.manual_reported_at));
 await assert.rejects(payment(admin,a,"confirm","123456789012",19900),/actual bank transaction reference and exact received amount/);
 await sql("update custom_plans set price=250 where plan_ref='event-a'");
 assert.equal((await payment(admin,a,"read_admin")).paise,39800,"issued price is frozen");
 assert.equal((await payment(admin,a,"confirm","123456789012",39800)).state,"confirmed");
 assert.equal((await stored(a)).paid_amount,39800);
 assert((await stored(a)).paid_at);
 assert.equal((await payment(admin,a,"confirm","123456789012",39800)).state,"confirmed","idempotent retry");
 assert(!(await paymentQueue()).items.some(i=>String(i.request_id)===String(a)));
 assert.equal(await act(admin,b,"event-b",1),"approved");
 await assert.rejects(payment(admin,b,"confirm","123456789012",15000),/already recorded/);
 assert.equal((await payment(admin,b,"confirm","222222222222",15000)).state,"confirmed","admin can verify without guest reporting");
 assert.equal(await act(hostA,free,"event-free",1),"approved");
 assert.equal((await payment(member,free,"read")).available,false);
 assert.equal((await sql("select count(*)::int n from private.manual_seat_payment_intents where request_id=$1",[free])).rows[0].n,0);
 assert.equal((await payment(member,legacy,"read")).available,false);
 assert.match((await payment(admin,legacy,"read_admin")).warning,/earlier online payment/);
 await assert.rejects(payment(admin,legacy,"prepare"),/earlier online payment/);
 await assert.rejects(sql("select payment_reserve_checkout($1,'event-a',$2,2,null)",[member,a]),/Online checkout is paused/);
 assert.equal(await act(admin,late,"event-late",1),"approved");
 await sql("update custom_plans set booking_closes_at=now()-interval '1 minute' where plan_ref='event-late'");
 await assert.rejects(payment(admin,late,"confirm","333333333333",10000),/Payment is not available/);
 await sql("update custom_plans set status='cancelled' where plan_ref='event-a'");
 assert.equal((await stored(a)).refund_status,"pending");
 assert.equal((await payment(admin,a,"read_admin")).state,"refund_due");
 await assert.rejects(payment(member,a,"refund","444444444444",39800),{code:"42501"});
 assert.equal((await payment(admin,a,"refund","444444444444",39800)).state,"refunded");
 assert.equal((await stored(a)).refund_status,"refunded");
 assert.equal((await sql("select count(*)::int n from payments")).rows[0].n,1,"only pre-existing legacy row; no fake gateway payments");
 assert.equal((await sql("select count(*)::int n from private.manual_booking_receipts")).rows[0].n,2);
 assert.equal((await sql("select count(*)::int n from private.manual_seat_refunds")).rows[0].n,1);
 console.log("PASS: host/admin seat approval, frozen quote, no member UTR, optional payment report, admin-only credit verification, duplicate protection, legacy reconciliation, cutoff and manual refund");

 // BollyTech: run the real migration and door functions on the disposable database.
 await db.exec(`
 alter table plan_requests add constraint plan_requests_party_size_check check(party_size between 1 and 2),
   add column checked_in_at timestamptz, add column checked_in_by uuid;
 alter table custom_plans add column category_other text, add column event_type text, add column image_url text,
   add column created_by uuid, add column emoji text, add column blurb text, add column steps text[], add column tags text[];
 create schema cron;
 create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;
 create function private.is_admin() returns boolean language sql stable as $$select auth.uid()='${admin}'::uuid$$;
 create function private.my_host_id() returns bigint language sql stable as $$select id from public.host_profiles where user_id=private.current_user_id()$$;
 grant insert (party_size,plan_ref,user_id,icebreaker) on plan_requests to authenticated;
 grant usage on sequence plan_requests_id_seq to authenticated;
 create policy own_insert on plan_requests for insert to authenticated with check(user_id=private.current_user_id());
 `);
 await db.exec(await migration("20261210104500_event_booking_details"));
 await db.exec(await migration("20261223170000_instant_seats_and_private_payment_proofs"));
 const emailOutbox=await migration("20261208223000_booking_email_outbox");
 await db.exec(emailOutbox.slice(emailOutbox.indexOf("create table"),emailOutbox.indexOf("create function")));
 await db.exec(await migration("20261219060806_deduplicate_booking_email_status_updates"));
 await db.exec(`
 insert into private.app_settings values ('booking_email_relay_enabled','true');
 create trigger plan_requests_enqueue_booking_email after insert or update of status,paid_at on plan_requests
 for each row execute function private.enqueue_booking_email();
 drop function private.plan_price(text);
 create function private.plan_price(ref text) returns table(seats int,price int,price_type text)
 language sql as $$select p.seats,p.price,p.price_type from public.custom_plans p where p.plan_ref=ref$$;
 `);
 await db.exec(await migration("20261223190000_event_join_modes_and_bollytech_passes"));
 await db.exec(await migration("20261206010000_door_pass_integrity"));
 await db.exec(await migration("20261210020000_cancelled_event_door_pass"));
 const bolly="x1139-bhilwara-20261226";
 const event=(ref,seats=7)=>sql(`insert into custom_plans(plan_ref,city_slug,title,host_id,seats,status,price,price_type,starts_on,starts_at,ends_at,booking_closes_at)
 values($1,'test-city','BollyTech test fixture',1,$2,'approved',999,'reservation',current_date+1,now()+interval '1 day',now()+interval '26 hours',now()+interval '23 hours') returning id`,[ref,seats]).then(r=>r.rows[0].id);
 const eventId=await event(bolly);
 await sql("insert into private.instant_events values($1)",[eventId]);
 const jpeg=n=>Buffer.from("ffd8ff"+n.repeat(220)+"ffd9","hex").toString("base64");
 const setQr=(who,image)=>as(who,()=>sql("select admin_set_bollytech_upi_qr($1)",[image]));
 await assert.rejects(setQr(member,jpeg("ab")),{code:"42501"});
 await setQr(admin,jpeg("ab"));
 const book=(who,size,ref=bolly,marker=size)=>as(who,()=>sql(`insert into plan_requests(user_id,plan_ref,party_size,bollytech_pass_size,icebreaker)
 values($1,$2,$3,$4,$5) returning id`,[who,ref,size,marker,marker===null?"Q: Favourite track?\nA: A Bollywood track.":null]).then(r=>r.rows[0].id));
 const token=(who,id)=>as(who,()=>sql("select my_door_token($1) token",[id]).then(r=>r.rows[0].token));
 const submit=(who,id,image)=>as(who,()=>sql("select submit_seat_proof($1,$2) result",[id,image]).then(r=>r.rows[0].result));
 await assert.rejects(book(member,3),{code:"23514"});
 await assert.rejects(book(member,4,"event-b"),{code:"23514"});
 await assert.rejects(book(member,2,bolly,null),/Choose one of the three/);
 const paidBookings=[];
 for(const [who,size,amount,byte] of [[member,1,99900,"ac"],[member2,2,499900,"ad"],[hostB,4,999900,"ae"]]){
   const id=await book(who,size);
   assert.equal((await stored(id)).status,"approved");
   assert.deepEqual((await sql("select kind from private.booking_email_outbox where request_id=$1 and state='pending'",[id])).rows,
     [{kind:"payment_pending"}],"outer pending trigger must not supersede approval");
   assert.equal((await payment(who,id,"read")).paise,amount);
   assert.equal(await token(who,id),null);
   await assert.rejects(submit(who,id,jpeg(byte)),/Open Pay Here/);
   await assert.rejects(payment(admin,id,"confirm","PAYREFERENCE"+size,amount),/submit their payment screenshot/);
   await assert.rejects(payment(hostA,id,"open_qr"),{code:"42501"});
   assert.equal((await payment(who,id,"open_qr")).image,jpeg("ab"));
   await assert.rejects(payment(who,id,"report"),/Attach your screenshot/);
   assert.equal((await submit(who,id,jpeg(byte))).state,"reported");
   await assert.rejects(as(who,()=>sql("update plan_requests set status='cancelled' where id=$1",[id])),/payment is under review/);
   assert.equal(await token(who,id),null);
   assert.equal((await as(admin,()=>sql("select review_seat_proof($1) result",[id]))).rows[0].result.photo,jpeg(byte));
   assert.equal((await as(hostA,()=>sql("select review_seat_proof($1) result",[id]))).rows[0].result,null);
   await assert.rejects(payment(admin,id,"review_image","invalid",amount),/Review the current screenshot/);
   await assert.rejects(payment(admin,id,"confirm","PAYREFERENCE"+size,amount-1),/exact received amount/);
   paidBookings.push({who,id,size,amount});
 }
 await assert.rejects(setQr(admin,jpeg("bc")),/QR was already shown/);
 const overflow=await book(hostA,1);
 assert.notEqual((await stored(overflow)).status,"approved");
 assert.equal(await token(hostA,overflow),null);
 await sql("update custom_plans set booking_closes_at=now()-interval '1 minute' where plan_ref=$1",[bolly]);
 for(const {who,id,size,amount} of paidBookings) {
   assert.equal((await payment(admin,id,"confirm","PAYREFERENCE"+size,amount)).state,"confirmed");
   assert.equal((await stored(id)).paid_amount,amount);
   const door=await token(who,id);
   assert(door && (await token(who,id))===door);
   assert.equal((await as(who,()=>sql("select resolve_door_token($1) id",[door]))).rows[0].id,null);
   const resolved=await as(admin,()=>sql("select resolve_door_token($1) id",[door]));
   assert.equal(String(resolved.rows[0].id),String(id));
   const scanned=await as(admin,()=>sql("select * from admin_check_in($1,$2)",[id,bolly]));
   assert.equal(scanned.rows[0].party_size,size);
   assert.equal(scanned.rows[0].status,"attended");
 }
 assert.equal((await sql("select private.confirmed_event_seats($1) n",[bolly])).rows[0].n,7);
 await sql("update custom_plans set status='cancelled' where plan_ref=$1",[bolly]);
 assert.equal(await token(paidBookings[2].who,paidBookings[2].id),null);

 const inviteId=await event("invite-only");
 await sql("select private.save_signup_mode($1,$2)",[inviteId,{join_mode:"invite",invite_emails:[" D@example.test "]}]);
 await assert.rejects(book(member2,1,"invite-only",null),/invite only/);
 const invited=await book(member,1,"invite-only",null);
 assert.equal((await stored(invited)).status,"approved");
 const settings=await as(admin,()=>sql("select event_signup_settings($1) v",[inviteId]));
 assert.deepEqual(settings.rows[0].v.invite_emails,["d@example.test"]);
 assert.equal((await as(member,()=>sql("select event_signup_settings($1) v",[inviteId]))).rows[0].v,null);
 console.log("PASS: BollyTech 1/2/4 auto-approval, payment QR authorization, private proof, matched credit, entry QR and scan; invite-only enforcement");
 // Current main's independent-attempt/cancellation migration chain, after the
 // historical assertions above. All guests, proofs, references and notifications
 // remain inside this disposable database. No production calls or real credits.
 await db.exec(`
 alter table plan_requests rename constraint plan_requests_user_id_plan_ref_key to plan_requests_one_per_user;
 create table public.main_admin_emails(email text primary key);
 insert into public.main_admin_emails values('c@example.test');
 -- This fixture has no cohosts; emulate the empty result only.
 create function private.event_cohosts_active(text,bigint) returns table(cohost_id bigint)
 language sql stable as $fixture$select null::bigint where false$fixture$;
 `);
 await db.exec(await migration("20261224100000_bollytech_rejoins_and_refund_review"));
 await db.exec(await migration("20261224110000_booking_eligibility"));
 await db.exec(await migration("20261224130000_host_and_unpaid_booking_rules"));
 // The current complimentary migration is already live. Install its exact
 // invitation core and exact shared paid/admission function bodies into this
 // disposable fixture (not the unrelated email, WhatsApp and analytics functions).
 const complimentary=await read("docs/bollytech-complimentary-review.sql");
 const core=complimentary.slice(0,complimentary.indexOf("-- Existing admission, communications and payment rules"));
 assert(core.includes("create function public.claim_bollytech_invitation"));
 const shared=["private.door_eligible","private.attendee_confirmed","private.prepare_manual_seat_payment","public.manual_seat_payment","public.submit_seat_proof","public.review_seat_proof","public.admin_seat_requests_page"];
 await db.exec(core);
 for(const name of shared){
   const start=complimentary.indexOf("CREATE OR REPLACE FUNCTION "+name+"(");
   const opening=complimentary.indexOf("$function$",start+1);
   const stop=complimentary.indexOf("$function$",opening+"$function$".length);
   assert(start>=0 && opening>start && stop>opening,"Missing exact function "+name);
   await db.exec(complimentary.slice(start,stop+"$function$".length)+";");
 }
 await db.exec("commit");
 // New production revisions: complimentary claims require explicit team approval,
 // and every new booking enforces the stored member/event city seven-day rule.
 await db.exec(await read("docs/bollytech-manual-invitation-review.sql"));
 await sql("alter table public.users add column city_slug text default 'test-city'");
 await db.exec(await read("docs/cross-city-booking.sql"));
 await sql("update custom_plans set status='approved',seats=150,booking_closes_at=now()+interval '23 hours' where plan_ref=$1",[bolly]);
 await assert.rejects(book(admin,1),/Admin accounts cannot join/);
 await assert.rejects(book(hostA,1),/Hosts cannot book their assigned event/);
 const cancel=(who,id)=>as(who,()=>sql("update plan_requests set status='cancelled' where id=$1",[id]));
 const proofRead=(who,id)=>as(who,()=>sql("select review_seat_proof($1) result",[id]).then(r=>r.rows[0].result));
 for(const [i,size,amount] of [[1,1,99900],[2,2,499900],[3,4,999900]]){
   const who="f0000000-0000-4000-8000-00000000000"+i;
   await sql("insert into users(id,auth_id,display_name) values($1,$1,'Fixture member')",[who]);
   await sql("insert into auth.users values($1,now(),$2)",[who,"fixture-"+i+"@example.invalid"]);
   await sql("update users set city_slug='other-city' where id=$1",[who]);
   await assert.rejects(book(who,size),/another city at least 7 days/);
   await sql("update users set city_slug=null where id=$1",[who]);
   await assert.rejects(book(who,size),/Set your profile city/);
   await sql("update users set city_slug='test-city' where id=$1",[who]);
   const first=await book(who,size);
   assert.equal((await stored(first)).status,"approved");
   assert.equal((await payment(who,first,"open_qr")).image,jpeg("ab"));
   await cancel(who,first);
   assert.equal((await payment(who,first,"read")).state,"refund_review");
   assert.equal(await token(who,first),null);
   await assert.rejects(payment(who,first,"close_unpaid"),{code:"42501"});
   assert.equal((await payment(admin,first,"close_unpaid")).state,"no_payment");
   const second=await book(who,size);
   assert.notEqual(String(second),String(first));
   assert.equal((await stored(second)).paid_at,null);
   await assert.rejects(as(who,()=>sql("update plan_requests set status='pending' where id=$1",[first])),/closed|new booking/);
   await payment(who,second,"open_qr");
   const image=jpeg("b"+i);
   assert.equal((await submit(who,second,image)).state,"reported");
   await cancel(who,second);
   assert.equal((await payment(who,second,"read")).state,"refund_review");
   assert.equal(await token(who,second),null);
   assert.equal((await proofRead(admin,second)).photo,image);
   assert.equal(await proofRead(hostA,second),null);
   await assert.rejects(payment(admin,second,"confirm_cancelled","INCOMINGTEST"+i,amount-1),/actual received bank reference and exact amount/);
   assert.equal((await payment(admin,second,"confirm_cancelled","INCOMINGTEST"+i,amount)).state,"refund_due");
   assert.equal((await stored(second)).status,"cancelled");
   assert.equal(await token(who,second),null);
   await assert.rejects(payment(admin,second,"refund","REFUNDTEST"+i,amount-1),/returned amount/);
   assert.equal((await payment(admin,second,"refund","REFUNDTEST"+i,amount)).state,"refunded");
   const third=await book(who,size);
   assert.notEqual(String(third),String(second));
   assert.equal((await stored(third)).paid_at,null);
   assert.equal(await token(who,third),null);
   await payment(who,third,"open_qr");
   await assert.rejects(submit(who,third,image),/duplicate|already recorded|unique/i);
   assert.equal((await stored(second)).refund_status,"refunded");
   assert.equal((await sql("select amount from private.manual_seat_refunds where request_id=$1",[second])).rows[0].amount,amount);
   assert.equal((await sql("select upi_reference from private.manual_booking_receipts where request_id=$1",[second])).rows[0].upi_reference,"INCOMINGTEST"+i);
   await cancel(who,third);
   await assert.rejects(book(who,size),/both rejoin attempts/);
 }
 console.log("PASS: current BollyTech independent 1/2/4 attempts, QR-only no-credit disposition, proof-preserving cancellation, exact verified credit/refund, fresh attempt and immutable history");


 // A real (disposable only) claim runs the same live seat/payment safeguards.
 const creator="f0100000-0000-4000-8000-000000000001";
 await sql("insert into users(id,auth_id,display_name) values($1,$1,'Fixture creator')",[creator]);
 await sql("insert into auth.users values($1,now(),'creator-fixture@example.invalid')",[creator]);
 const inviteToken=(await sql("select token from private.bollytech_complimentary_campaign")).rows[0].token;
 await as(admin,()=>sql("select admin_bollytech_invitation(true,50)"));
 const claim=()=>as(creator,()=>sql("select claim_bollytech_invitation($1) id",[inviteToken]).then(x=>x.rows[0].id));
 await sql("update users set city_slug='other-city' where id=$1",[creator]);
 await assert.rejects(claim(),/another city at least 7 days/);
 await sql("update users set city_slug=null where id=$1",[creator]);
 await assert.rejects(claim(),/Set your profile city/);
 await sql("update users set city_slug='test-city' where id=$1",[creator]);
 const creatorBooking=await claim();
 assert.equal(String(await claim()),String(creatorBooking));
 const pending=(await sql("select status,is_complimentary,paid_at,paid_amount,refund_status,private.door_eligible(plan_requests) eligible from plan_requests where id=$1",[creatorBooking])).rows[0];
 assert.deepEqual(pending,{status:"pending",is_complimentary:true,paid_at:null,paid_amount:null,refund_status:null,eligible:false});
 assert.equal(await token(creator,creatorBooking),null);
 await assert.rejects(as(creator,()=>sql("update plan_requests set status='approved' where id=$1",[creatorBooking])),/permission denied|Only the assigned host or event admin|can only/);
 await as(admin,()=>sql("update plan_requests set status='approved' where id=$1",[creatorBooking]));
 const creatorRow=(await sql("select status,is_complimentary,paid_at,paid_amount,refund_status,private.door_eligible(plan_requests) eligible from plan_requests where id=$1",[creatorBooking])).rows[0];
 assert.deepEqual(creatorRow,{status:"approved",is_complimentary:true,paid_at:null,paid_amount:null,refund_status:null,eligible:true});
 assert.equal((await sql("select count(*)::int n from private.manual_seat_payment_intents where request_id=$1",[creatorBooking])).rows[0].n,0);
 assert(await token(creator,creatorBooking));
 assert.equal(await proofRead(admin,creatorBooking),null);
 for(const action of ["read","open_qr"]) await assert.rejects(payment(creator,creatorBooking,action),/Complimentary admission has no payment or refund/);
 for(const action of ["read_admin","confirm","refund"]) await assert.rejects(payment(admin,creatorBooking,action,"NOTREALCREATOR123",99900),/Complimentary admission has no payment or refund/);
 const creatorQueue=status=>as(admin,()=>sql("select admin_seat_requests_page(null,null,null,null,$1,$2,null,'Fixture creator',null,1,1) v",[bolly,status]).then(r=>r.rows[0].v));
 const approvedQueue=await creatorQueue("confirmed_seats");
 assert.equal(approvedQueue.total,1);
 assert.equal(String(approvedQueue.items[0].request_id),String(creatorBooking));
 assert.equal(approvedQueue.items[0].is_complimentary,true);
 assert.equal(approvedQueue.items[0].needs_manual_payment,false);
 assert.equal((await creatorQueue("payment_due")).total,0);
 await assert.rejects(submit(creator,creatorBooking,jpeg("f0")),/Booking or image unavailable/);
 await assert.rejects(as(creator,()=>sql("update plan_requests set is_complimentary=false where id=$1",[creatorBooking])),/permission denied|Complimentary admission cannot be changed/);
 await cancel(creator,creatorBooking);
 assert.equal(await token(creator,creatorBooking),null);
 assert.equal((await sql("select count(*)::int n from private.bollytech_cancellation_reviews where request_id=$1",[creatorBooking])).rows[0].n,0);
 assert.equal((await creatorQueue("bollytech_refunds")).total,0);
 assert.equal((await creatorQueue("confirmed_seats")).total,0);
 for(const table of ["manual_booking_receipts","manual_seat_refunds","manual_seat_payment_intents","seat_proof"]){
   assert.equal((await sql("select count(*)::int n from private."+table+" where request_id=$1",[creatorBooking])).rows[0].n,0);
 }
 await assert.rejects(claim(),/already used/);
 console.log("PASS: current cross-city guard, manual complimentary approval and paid cancellation/rejoin coexist; no charge, proof, refund or pass after cancellation.");
 // Phase 2 draft: exercise the actual rejection/replacement RPCs, not mocked SQL.
 await db.exec(await read("supabase/changes/bollytech_proof_resubmission.draft.sql"));
 const reject=(who,id,hash)=>as(who,()=>sql("select bollytech_reject_seat_proof($1,$2) result",[id,hash]).then(r=>r.rows[0].result));
 const replacementQr=(who,id)=>as(who,()=>sql("select bollytech_replacement_qr($1) result",[id]).then(r=>r.rows[0].result));
 const replaceProof=(who,id,image,hash)=>as(who,()=>sql("select bollytech_resubmit_seat_proof($1,$2,$3) result",[id,image,hash]).then(r=>r.rows[0].result));
 for(const [i,size,amount] of [[1,1,99900],[2,2,499900],[3,4,999900]]){
   const who="f1000000-0000-4000-8000-00000000000"+i;
   await sql("insert into users(id,auth_id,display_name) values($1,$1,'Fixture member')",[who]);
   await sql("insert into auth.users values($1,now(),$2)",[who,"replacement-"+i+"@example.invalid"]);
   const id=await book(who,size), oldImage=jpeg("c"+i), newImage=jpeg("d"+i);
   await payment(who,id,"open_qr");
   assert.equal((await submit(who,id,oldImage)).state,"reported");
   const old=(await proofRead(admin,id));
   await assert.rejects(reject(who,id,old.token),{code:"42501"});
   await assert.rejects(reject(hostA,id,old.token),{code:"42501"});
   await assert.rejects(reject(admin,id,"stale"),/current booking/);
   assert.equal((await reject(admin,id,old.token)).state,"proof_rejected");
   assert.equal((await payment(who,id,"read")).state,"proof_rejected");
   assert.equal((await payment(who,id,"read")).replacement_available,true);
   assert.equal((await proofRead(admin,id)).photo,oldImage);
   assert.equal(await token(who,id),null);
   await assert.rejects(payment(who,id,"open_qr"),/QR is unavailable/);
   await assert.rejects(payment(admin,id,"confirm","REPLACEBANK"+i,amount),/current screenshot again/);
   await assert.rejects(payment(admin,id,"confirm_reviewed","REPLACEBANK"+i+":"+old.token,amount),/submit their payment screenshot/);
   await assert.rejects(payment(admin,id,"unmatched"),/corrected screenshot/);
   await assert.rejects(reject(admin,id,old.token),/already rejected/);
   await assert.rejects(replacementQr(member,id),{code:"42501"});
   await assert.rejects(replaceProof(hostA,id,newImage,old.token),{code:"42501"});
   await assert.rejects(as(who,()=>sql("select * from private.bollytech_rejected_proofs")),{code:"42501"});
   const qr=await replacementQr(who,id);
   assert.equal(qr.paise,amount);
   assert.equal(qr.rejection_token,old.token);
   await assert.rejects(replaceProof(who,id,newImage,"stale"),/rejection changed/);
   await assert.rejects(replaceProof(who,id,oldImage,old.token),/already rejected/);
   if(size===4){
     // Simulate the established photo retention job, without advancing the event or touching real records.
     await sql("delete from private.seat_proof where request_id=$1",[id]);
     await sql("update private.bollytech_rejected_proofs set jpeg=null where unique_hash=$1",[old.token]);
     assert.equal((await payment(who,id,"read")).state,"proof_rejected");
     assert.equal((await payment(who,id,"read")).replacement_available,true);
     assert.equal(await proofRead(admin,id),null);
   }
   assert.equal((await replaceProof(who,id,newImage,old.token)).state,"reported");
   const current=await proofRead(admin,id);
   assert.equal(current.photo,newImage);
   assert.notEqual(current.token,old.token);
   const archive=(await sql("select request_id,jpeg,submitted_at from private.bollytech_rejected_proofs where unique_hash=$1",[old.token])).rows[0];
   assert.equal(String(archive.request_id),String(id));
   if(size===4)assert.equal(archive.jpeg,null);else assert.equal(Buffer.from(archive.jpeg).toString("base64"),oldImage);
   assert.equal(new Date(archive.submitted_at).getTime(),new Date(old.submitted).getTime());
   await assert.rejects(reject(admin,id,old.token),/current booking/);
   await assert.rejects(replaceProof(who,id,jpeg("e"+i),old.token),/replacement is unavailable/);
   assert.equal(await token(who,id),null);
   if(size===1){
     await assert.rejects(payment(admin,id,"confirm_reviewed","REPLACEBANK"+i+":"+old.token,amount),/reviewed screenshot changed/);
     assert.equal((await payment(admin,id,"confirm_reviewed","REPLACEBANK"+i+":"+current.token,amount)).state,"confirmed");
     assert(await token(who,id));
     await assert.rejects(reject(admin,id,current.token),/current booking/);
   }else{
     // A cancellation while the corrected image is again rejected keeps both
     // versions and cannot issue a pass. Actual matched credit is reconciled normally.
     assert.equal((await reject(admin,id,current.token)).state,"proof_rejected");
     await assert.rejects(replaceProof(who,id,jpeg("e"+i),old.token),/rejection changed/);
     await cancel(who,id);
     assert.equal((await payment(who,id,"read")).state,"refund_review");
     assert.equal((await proofRead(admin,id)).photo,newImage);
     assert.equal(await token(who,id),null);
     await assert.rejects(replaceProof(who,id,jpeg("e"+i),current.token),/replacement is unavailable/);
     assert.equal((await payment(admin,id,"confirm_cancelled","REPLACEBANK"+i,amount)).state,"refund_due");
     assert.equal((await payment(admin,id,"refund","REPLACEREFUND"+i,amount)).state,"refunded");
     const next=await book(who,size);
     await payment(who,next,"open_qr");
     await assert.rejects(submit(who,next,oldImage),/already rejected/);
     await assert.rejects(submit(who,next,newImage),/already rejected/);
     assert.equal(await token(who,next),null);
   }
 }
 console.log("PASS: BollyTech rejected proof history, authorized replacement 1/2/4, stale-token refusal, duplicate hashes, bank-credit gate and cancellation reconciliation");
 // Keep the new manual complimentary flow outside the paid-only proof functions.
 const creator2="f0100000-0000-4000-8000-000000000002";
 await sql("insert into users(id,auth_id,display_name) values($1,$1,'Fixture creator two')",[creator2]);
 await sql("insert into auth.users values($1,now(),'creator-two-fixture@example.invalid')",[creator2]);
 const creator2Id=await as(creator2,()=>sql("select claim_bollytech_invitation($1) id",[inviteToken]).then(x=>x.rows[0].id));
 assert.equal((await stored(creator2Id)).status,"pending");
 assert.equal(await token(creator2,creator2Id),null);
 for(const stage of ["pending","approved"]){
   if(stage==="approved")await as(admin,()=>sql("update plan_requests set status='approved' where id=$1",[creator2Id]));
   assert.equal((await stored(creator2Id)).status,stage);
   await assert.rejects(reject(admin,creator2Id,"synthetic"),{code:"42501"});
   await assert.rejects(replacementQr(creator2,creator2Id),{code:"42501"});
   await assert.rejects(replaceProof(creator2,creator2Id,jpeg("fa"),"synthetic"),{code:"42501"});
   await assert.rejects(payment(creator2,creator2Id,"read"),/Complimentary admission has no payment or refund/);
   assert.equal(await proofRead(admin,creator2Id),null);
   assert.equal(!!(await token(creator2,creator2Id)),stage==="approved");
 }
 await cancel(creator2,creator2Id);assert.equal(await token(creator2,creator2Id),null);
 for(const table of ["bollytech_rejected_proofs","manual_booking_receipts","manual_seat_refunds","manual_seat_payment_intents","seat_proof"]){
   assert.equal((await sql("select count(*)::int n from private."+table+" where request_id=$1",[creator2Id])).rows[0].n,0);
 }
 console.log("PASS: proof resubmission and staff rejection exclude complimentary applications; team-approved pass remains independent.");
}finally{await db.close();}

