// Disposable PGlite database: no production credentials or external notifications.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const concurrent=process.env.BOLLYTECH_DISPOSABLE_PG==="1" ? await import("./bollytech-concurrent-postgres.mjs") : null;
const db=concurrent ? await concurrent.createDisposablePg() :
 new (await import(process.env.PGLITE_MODULE || "@electric-sql/pglite")).PGlite();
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
 // Both active/rejected hash paths share a persistent fingerprint; security
 // definer triggers expose neither the lock table nor helper to application roles.
 for(const who of [member,admin,hostA]){
   await assert.rejects(as(who,()=>sql("select * from private.bollytech_proof_hash_locks")),{code:"42501"});
   await assert.rejects(as(who,()=>sql("select private.lock_bollytech_proof_hash($1)",["a".repeat(64)])),{code:"42501"});
 }
 if(concurrent){
   const {raceCommit,asLocal}=concurrent;
   const guest=async i=>{
     const who="f1100000-0000-4000-8000-00000000000"+i;
     await sql("insert into users(id,auth_id,display_name) values($1,$1,'Concurrent proof fixture')",[who]);
     await sql("insert into auth.users values($1,now(),$2)",[who,"concurrent-proof-"+i+"@example.invalid"]);
     const id=await book(who,1);
     await payment(who,id,"open_qr");return {who,id};
   };
   const first=await guest(1),oldJpeg=jpeg("91"),nextJpeg=jpeg("92");
   await submit(first.who,first.id,oldJpeg);
   const proof=await proofRead(admin,first.id);
   // A real reject + replacement removes the original active unique row but
   // preserves its archive. B targets the shared proof table from an unrelated
   // booking (privileged disposable fixture only; guests cannot do this).
   await raceCommit({label:"archive/replacement vs cross-event active proof hash",
     contention:"55P03",fresh:"P0001",
     write:async c=>{
       await asLocal(c,admin,"select bollytech_reject_seat_proof($1,$2) result",[first.id,proof.token]);
       const {result}=await asLocal(c,first.who,"select bollytech_resubmit_seat_proof($1,$2,$3) result",[first.id,nextJpeg,proof.token]);
       assert.equal(result.state,"reported");return result;
     },
     compete:c=>c.query("insert into private.seat_proof(request_id,jpeg) values($1,decode($2,'base64'))",[free,oldJpeg])
   });
   assert.equal((await proofRead(admin,first.id)).photo,nextJpeg);
   assert.equal((await sql("select count(*)::int n from private.bollytech_rejected_proofs where unique_hash=$1 and request_id=$2",[proof.token,first.id])).rows[0].n,1);
   assert.equal(await token(first.who,first.id),null);
   await cancel(first.who,first.id);await payment(admin,first.id,"close_unpaid");

   // Reverse direction: active writer A vs archive writer B. B is a
   // deliberately wrong request in the disposable fixture. A legitimate
   // archive for A still works on a new transaction.
   const second=await guest(2),image=jpeg("93");
   const h=(await sql("select encode(sha256(decode($1,'base64')),'hex') h",[image])).rows[0].h;
   await raceCommit({label:"active proof vs cross-request archive hash",contention:"55P03",fresh:"P0001",
     write:async c=>{const {result}=await asLocal(c,second.who,"select submit_seat_proof($1,$2) result",[second.id,image]);assert.equal(result.state,"reported");},
     compete:c=>c.query("insert into private.bollytech_rejected_proofs(unique_hash,request_id,submitted_at,rejected_by,jpeg) values($1,$2,now(),$3,decode($4,'base64'))",[h,free,admin,image])
   });
   assert.equal((await proofRead(admin,second.id)).token,h);
   assert.equal((await reject(admin,second.id,h)).state,"proof_rejected");
   await cancel(second.who,second.id);await payment(admin,second.id,"close_unpaid");
   assert.equal((await sql("select count(*)::int n from private.seat_proof where request_id=$1",[free])).rows[0].n,0);
 }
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
 // Phase 3A arithmetic draft, pure private function only, no live or booking mutation.
 await db.exec(await read("supabase/changes/bollytech_tier_refund.draft.sql"));
 await db.exec(await read("web/tests/audit/bollytech-tier-refund.sql"));
 const tierQuote=()=>sql("select * from private.bollytech_refund_policy_quote($1,$2,$3,$4,$5,$6)",[bolly,"bollytech-tier-v1",99900,"2026-12-23T10:00:00Z","2026-12-25T10:00:00Z",false]);
 for(const who of [member,admin,hostA])await assert.rejects(as(who,tierQuote),{code:"42501"});
 await db.exec("set role anon");
 try{await assert.rejects(tierQuote(),{code:"42501"});}finally{await db.exec("reset role");}
 console.log("PASS: frozen BollyTech tier boundaries, verified-credit grace, paise conservation, legacy/organizer full refund and private scope");
 // Phase 3B.1: prospective assent foundation (no production migration or activation).
 // Relative disposable dates keep this chain runnable after the real event.
 // The real frozen instants are tested in phase 3A and checked by owner-only activation.
 await sql("alter table public.custom_plans add column approved_at timestamptz,add column created_at timestamptz");
 await sql("update public.custom_plans set approved_at=now()-interval '1 day',created_at=now()-interval '1 day',starts_at=now()+interval '2 days',ends_at=now()+interval '52 hours',booking_closes_at=now()+interval '47 hours',starts_on=current_date+2,seats=150 where plan_ref=$1",[bolly]);
 const syntheticWindow=(await sql("select approved_at::text listed,starts_at::text starts from custom_plans where plan_ref=$1",[bolly])).rows[0];
 await db.exec(await read("supabase/changes/bollytech_policy_assent.draft.sql"));
 const offer=who=>as(who,()=>sql("select bollytech_refund_policy_offer() v").then(r=>r.rows[0].v));
 const tierBook=(who,size,version,ref=bolly,memberId=who,passSize=size)=>as(who,()=>sql(
   "insert into plan_requests(user_id,plan_ref,party_size,bollytech_pass_size,bollytech_refund_policy_version,icebreaker) values($1,$2,$3,$4,$5,$6) returning id",
   [memberId,ref,size,passSize,version,passSize===null?"Q: Favourite track?\nA: A Bollywood track.":null]).then(r=>r.rows[0].id));
 const assentGuest=async i=>{
   const who="f2000000-0000-4000-8000-00000000000"+i;
   await sql("insert into users(id,auth_id,display_name) values($1,$1,'Fixture member')",[who]);
   await sql("insert into auth.users values($1,now(),$2)",[who,"assent-"+i+"@example.invalid"]);
   return who;
 };
 const beforeActivation=await assentGuest(1),otherFixture=await assentGuest(2);
 assert.equal(await offer(beforeActivation),null);
 await assert.rejects(tierBook(beforeActivation,1,"bollytech-tier-v1"),/Refund terms changed/);
 const oldBooking=await book(beforeActivation,1);
 assert.equal((await sql("select bollytech_refund_policy_version v from plan_requests where id=$1",[oldBooking])).rows[0].v,null);
 assert.equal((await sql("select count(*)::int n from private.bollytech_refund_policy_acceptances")).rows[0].n,0);

 // The inactive schema must not alter an ordinary complimentary invitation.
 const creatorBeforePolicy=await assentGuest("f");
 const claimFor=who=>as(who,()=>sql("select claim_bollytech_invitation($1) id",[inviteToken]).then(r=>r.rows[0].id));
 const inactiveCreatorId=await claimFor(creatorBeforePolicy);
 assert.equal((await stored(inactiveCreatorId)).status,"pending");
 assert.equal((await sql("select bollytech_refund_policy_version v from plan_requests where id=$1",[inactiveCreatorId])).rows[0].v,null);
 assert.equal(await token(creatorBeforePolicy,inactiveCreatorId),null);
 // Simulated activation in this disposable DB only; the draft has no activation.
 // Even an owner must not activate production constants against a changed/fake event.
 await assert.rejects(sql("select private.activate_bollytech_refund_policy()"),/frozen BollyTech event does not match/);
 for(const who of [beforeActivation,admin,hostA])await assert.rejects(as(who,()=>sql("select private.activate_bollytech_refund_policy()")),{code:"42501"});
 await sql("insert into private.bollytech_refund_policy_activation(plan_ref,policy_version,listed_at,starts_at) values($1,'bollytech-tier-v1',$2,$3)",[bolly,syntheticWindow.listed,syntheticWindow.starts]);
 const activeOffer=await offer(beforeActivation);
 assert.equal(activeOffer.version,"bollytech-tier-v1");
 await db.exec("set role anon");
 try{
   assert.equal((await sql("select bollytech_refund_policy_offer() v")).rows[0].v.version,"bollytech-tier-v1");
   await assert.rejects(sql("select * from private.bollytech_refund_policy_activation"),{code:"42501"});
 }finally{await db.exec("reset role");}
 for(const who of [beforeActivation,admin,hostA]){
   await assert.rejects(as(who,()=>sql("select * from private.bollytech_refund_policy_acceptances")),{code:"42501"});
   await assert.rejects(as(who,()=>sql("update private.bollytech_refund_policy_activation set activated_at=now()")),{code:"42501"});
 }
 await assert.rejects(sql("update plan_requests set bollytech_refund_policy_version='bollytech-tier-v1' where id=$1",[oldBooking]),/original booking and accepted refund policy/);
 await assert.rejects(sql("update private.bollytech_refund_policy_activation set activated_at=activated_at"),/immutable/);
 await cancel(beforeActivation,oldBooking);
 const legacyPolicy=(await sql("select bollytech_refund_policy_version v from plan_requests where id=$1",[oldBooking])).rows[0].v;
 assert.equal(legacyPolicy,null);
 await assert.rejects(book(beforeActivation,1),/Read and accept the current BollyTech refund policy/);
 const legacyRejoin=await tierBook(beforeActivation,1,"bollytech-tier-v1");
 assert.notEqual(String(legacyRejoin),String(oldBooking));
 assert.equal((await sql("select count(*)::int n from private.bollytech_refund_policy_acceptances where request_id=$1",[oldBooking])).rows[0].n,0);
 assert.equal((await sql("select count(*)::int n from private.bollytech_refund_policy_acceptances where request_id=$1",[legacyRejoin])).rows[0].n,1);
 await db.exec("set role service_role");
 try{
   await assert.rejects(sql("select * from private.bollytech_refund_policy_acceptances"),{code:"42501"});
   await assert.rejects(sql("select private.activate_bollytech_refund_policy()"),{code:"42501"});
 }finally{await db.exec("reset role");}
 // Creator-only admission remains manual and has no assent/ledger record
 // even after synthetic activation. A direct guest must not forge that marker.
 const creatorAfterPolicy="f2100000-0000-4000-8000-000000000001";
 await sql("insert into users(id,auth_id,display_name) values($1,$1,'Fixture policy creator')",[creatorAfterPolicy]);
 await sql("insert into auth.users values($1,now(),'policy-creator@example.invalid')",[creatorAfterPolicy]);
 assert.equal((await sql("select has_column_privilege('authenticated','plan_requests','is_complimentary','INSERT') v")).rows[0].v,false);
 assert.equal((await sql("select has_column_privilege('authenticated','plan_requests','is_complimentary','UPDATE') v")).rows[0].v,false);
 await assert.rejects(as(creatorAfterPolicy,()=>sql("insert into plan_requests(user_id,plan_ref,party_size,bollytech_pass_size,is_complimentary) values($1,$2,1,1,true)",[creatorAfterPolicy,bolly])),{code:"42501"});
 await assert.rejects(sql("insert into plan_requests(user_id,plan_ref,party_size,bollytech_pass_size,is_complimentary,bollytech_refund_policy_version) values($1,$2,1,1,true,'bollytech-tier-v1')",[creatorAfterPolicy,bolly]),/Complimentary admission is not a paid refund policy/);
 // With a near-start event, both creator and paid admissions keep cross-city policy.
 await sql("update users set city_slug='other-city' where id=$1",[creatorAfterPolicy]);
 await assert.rejects(claimFor(creatorAfterPolicy),/another city at least 7 days/);
 await assert.rejects(tierBook(creatorAfterPolicy,1,"bollytech-tier-v1"),/another city at least 7 days/);
 await sql("update users set city_slug='test-city' where id=$1",[creatorAfterPolicy]);
 const activeCreatorId=await claimFor(creatorAfterPolicy);
 assert.equal(String(await claimFor(creatorAfterPolicy)),String(activeCreatorId));
 assert.equal((await stored(activeCreatorId)).status,"pending");
 await assert.rejects(as(creatorAfterPolicy,()=>sql("update plan_requests set status='approved' where id=$1",[activeCreatorId])),/permission denied|Only the assigned host or event admin|can only/);
 await assert.rejects(as(creatorAfterPolicy,()=>sql("update plan_requests set bollytech_refund_policy_version='bollytech-tier-v1' where id=$1",[activeCreatorId])),{code:"42501"});
 await assert.rejects(as(creatorAfterPolicy,()=>sql("update plan_requests set is_complimentary=false where id=$1",[activeCreatorId])),{code:"42501"});
 await assert.rejects(sql("update plan_requests set is_complimentary=false where id=$1",[activeCreatorId]),/Complimentary admission cannot be changed/);
 assert.equal(await act(hostA,activeCreatorId,bolly,1),"approved");
 await as(admin,()=>sql("update plan_requests set status='approved' where id=$1",[inactiveCreatorId]));
 for(const [who,id] of [[creatorBeforePolicy,inactiveCreatorId],[creatorAfterPolicy,activeCreatorId]]){
   assert.equal((await sql("select is_complimentary and bollytech_refund_policy_version is null v from plan_requests where id=$1",[id])).rows[0].v,true);
   assert(await token(who,id));
   assert.equal(await proofRead(admin,id),null);
   assert.equal((await stored(id)).paid_amount,null);
   await assert.rejects(payment(who,id,"open_qr"),/Complimentary admission has no payment or refund/);
 }
 // Admission after booking cutoff is not permitted, even if the config row exists.
 await sql("update custom_plans set booking_closes_at=now()-interval '1 minute' where plan_ref=$1",[bolly]);
 await assert.rejects(tierBook(otherFixture,1,"bollytech-tier-v1"),/Event terms or availability changed|Closed/);
 await sql("update custom_plans set booking_closes_at=starts_at-interval '1 hour' where plan_ref=$1",[bolly]);
 const unchangedGuest=await assentGuest(3);
 const unrelatedId=await event("policy-unrelated");
 assert(unrelatedId);
 await assert.rejects(tierBook(unchangedGuest,1,"bollytech-tier-v1","policy-unrelated",unchangedGuest,null),/BollyTech only/);
 const otherBooking=await book(unchangedGuest,1,"policy-unrelated",null);
 assert.equal((await sql("select bollytech_refund_policy_version v from plan_requests where id=$1",[otherBooking])).rows[0].v,null);
 for(const [i,size,amount] of [[4,1,99900],[5,2,499900],[6,4,999900]]){
   const who=await assentGuest(i);
   await assert.rejects(book(who,size),/Read and accept the current BollyTech refund policy/);
   await assert.rejects(tierBook(who,size,"legacy"),/Read and accept the current BollyTech refund policy/);
   await assert.rejects(tierBook(who,size,"bollytech-tier-v1",bolly,otherFixture),{code:"42501"});
   const id=await tierBook(who,size,"bollytech-tier-v1");
   const audit=(await sql("select policy_version,listed_at::text,starts_at::text,accepted_at,expected_amount_paise from private.bollytech_refund_policy_acceptances where request_id=$1",[id])).rows[0];
   assert.equal(audit.policy_version,"bollytech-tier-v1");
   assert.equal(audit.listed_at,syntheticWindow.listed);
   assert.equal(audit.starts_at,syntheticWindow.starts);
   assert.equal(audit.expected_amount_paise,amount);
   assert(new Date(audit.accepted_at).getTime()<=Date.now()+1000);
   const timeOrder=(await sql("select a.accepted_at>=v.activated_at ok from private.bollytech_refund_policy_acceptances a cross join private.bollytech_refund_policy_activation v where a.request_id=$1",[id])).rows[0].ok;
   assert.equal(timeOrder,true);
   assert.equal((await stored(id)).status,"approved");
   assert.equal(await token(who,id),null);
   await assert.rejects(as(who,()=>sql("update plan_requests set bollytech_refund_policy_version=null where id=$1",[id])),{code:"42501"});
   await assert.rejects(sql("update plan_requests set bollytech_refund_policy_version=null where id=$1",[id]),/original booking and accepted refund policy/);
   await assert.rejects(sql("update private.bollytech_refund_policy_acceptances set expected_amount_paise=99900 where request_id=$1",[id]),/immutable/);
   await assert.rejects(sql("delete from private.bollytech_refund_policy_acceptances where request_id=$1",[id]),/immutable/);
   await assert.rejects(sql("update plan_requests set plan_ref='policy-unrelated' where id=$1",[id]),/original booking and accepted refund policy/);
   await assert.rejects(sql("update plan_requests set user_id=$2 where id=$1",[id,otherFixture]),/original booking and accepted refund policy/);
   await assert.rejects(sql("update plan_requests set bollytech_pass_size=3 where id=$1",[id]),/original booking and accepted refund policy/);
   await assert.rejects(sql("delete from plan_requests where id=$1",[id]),{code:"23503"});
 }
 // An unexpected edit to the frozen live event cannot silently change the policy.
 await sql("update custom_plans set starts_at=starts_at+interval '1 minute' where plan_ref=$1",[bolly]);
 await assert.rejects(tierBook(otherFixture,1,"bollytech-tier-v1"),/Event terms or availability changed/);
 console.log("PASS: prospective BollyTech assent, immutable per-attempt snapshot, 1/2/4 expected amounts, old-client refusal after activation, legacy and other-event preservation");
 // Phase 3B.2a: server quote and cancellation snapshot, isolated only.
 await sql("update custom_plans set starts_at=$2 where plan_ref=$1",[bolly,syntheticWindow.starts]);
 await db.exec(`
alter table public.plan_requests add column cancellation_reason text
 check(cancellation_reason in ('schedule','personal','transport','changed_mind','other'));
grant update(cancellation_reason) on public.plan_requests to authenticated;
create function private.guard_cancellation_reason() returns trigger language plpgsql set search_path='' as $$
begin
 if new.status in ('pending','waitlisted') and old.status='cancelled' then new.cancellation_reason:=null;
 elsif new.cancellation_reason is distinct from old.cancellation_reason
   and not (new.status='cancelled' and old.status in ('pending','waitlisted','approved')) then
   raise exception 'Reason may only be set when cancelling' using errcode='23514';
 end if;
 return new;
end $$;
revoke all on function private.guard_cancellation_reason() from public,anon,authenticated;
create trigger plan_requests_cancellation_reason before update on public.plan_requests for each row execute function private.guard_cancellation_reason();

 `);
 await db.exec(await read("supabase/changes/bollytech_cancellation_quote.draft.sql"));
 await db.exec(await read("supabase/changes/bollytech_staff_settlement.draft.sql"));
 // Disposable city-admin fixture matching current production plan-city scope.
 const cityStaff=await assentGuest("d"),wrongCityStaff=await assentGuest("e");
 await sql("insert into city_admins(city_slug,user_id) values('test-city',$1),('other-city',$2)",[cityStaff,wrongCityStaff]);
 await db.exec(`
 create or replace function private.plan_city(ref text) returns text language sql stable security definer set search_path='' as $$select city_slug from public.custom_plans where plan_ref=ref$$;
 create or replace function private.can_manage_plan(ref text) returns boolean language sql stable security definer set search_path='' as $$select auth.uid()='${admin}'::uuid or exists(select 1 from public.city_admins c where c.user_id=private.current_user_id() and c.city_slug=private.plan_city(ref))$$;
 `);
 const settle=(who,id,action,ref=null,paise=null,when=null,hash=null)=>as(who,()=>sql("select bollytech_staff_reconcile($1,$2,$3,$4,$5,$6) result",[id,action,ref,paise,when,hash]).then(r=>r.rows[0].result));
 const reviewQueue=()=>as(admin,()=>sql("select admin_seat_requests_page(null,null,null,null,$1,'bollytech_refunds',null,'',null,1,1) result",[bolly]).then(r=>r.rows[0].result));
 const actualNow=()=>sql("select clock_timestamp()::text t").then(r=>r.rows[0].t);
 const cancelQuote=(who,id)=>as(who,()=>sql("select bollytech_cancellation_quote($1) q",[id]).then(r=>r.rows[0].q));
 const cancelQuoted=(who,id,tag,reason=null)=>as(who,()=>sql("select bollytech_cancel_with_quote($1,$2,$3) q",[id,tag,reason]).then(r=>r.rows[0].q));
 const cancelAudit=id=>sql("select cancelled_at::text,quote from private.bollytech_tier_cancellations where request_id=$1",[id]).then(r=>r.rows[0]);
 const idFor=who=>sql("select id from plan_requests where user_id=$1 and plan_ref=$2 and status='approved'",[who,bolly]).then(r=>r.rows[0].id);
 // Exercise the exact combined quote/staff endpoints against both complimentary
 // attempts after activation, then cancel as the guest without financial records.
 for(const [who,id] of [[creatorBeforePolicy,inactiveCreatorId],[creatorAfterPolicy,activeCreatorId]]){
   await assert.rejects(cancelQuote(who,id),{code:"42501"});
   await assert.rejects(cancelQuoted(who,id,"not-a-paid-token"),{code:"42501"});
   await assert.rejects(settle(admin,id,"confirm_active","FAKECREATOR999",99900,await actualNow()),{code:"42501"});
   await assert.rejects(settle(admin,id,"close_no_credit"),{code:"42501"});
   await assert.rejects(reject(admin,id,"not-a-proof"),{code:"42501"});
   assert.equal(await proofRead(admin,id),null);
   await cancel(who,id);
   assert.equal(await token(who,id),null);
   await assert.rejects(claimFor(who),/already used/);
   for(const table of ["bollytech_refund_policy_acceptances","bollytech_tier_cancellations","bollytech_tier_financial_decisions","bollytech_tier_no_refunds","bollytech_cancellation_reviews","bollytech_rejected_proofs","manual_booking_receipts","manual_seat_refunds","manual_seat_payment_intents","seat_proof"]){
     assert.equal((await sql("select count(*)::int n from private."+table+" where request_id=$1",[id])).rows[0].n,0);
   }
 }
 // A cancelled complimentary invitation doesn't itself create a payment-review
 // hold when the guest chooses to make a distinct paid tier attempt.
 const paidAfterCreator=await tierBook(creatorAfterPolicy,1,"bollytech-tier-v1");
 assert.notEqual(paidAfterCreator,activeCreatorId);
 assert.equal((await sql("select not is_complimentary and bollytech_refund_policy_version='bollytech-tier-v1' v from plan_requests where id=$1",[paidAfterCreator])).rows[0].v,true);
 await cancelQuoted(creatorAfterPolicy,paidAfterCreator,(await cancelQuote(creatorAfterPolicy,paidAfterCreator)).token);
 console.log("PASS: inactive and active tier draft preserves manual complimentary admission, marker ACL, no financial artefacts, host/admin approval and cross-city rule");
 const qGuests=await Promise.all([4,5,6].map(i=>Promise.resolve("f2000000-0000-4000-8000-00000000000"+i)));
 const [qSolo,qTwo,qFour]=await Promise.all(qGuests.map(idFor));
 const noCredit=await cancelQuote(qGuests[0],qSolo);
 assert.equal(noCredit.state,"no_credit_expected");
 assert.equal(noCredit.expected_paise,99900);
 assert.equal(noCredit.refund_paise,0);
 assert.match(noCredit.token,/^[a-f0-9]{64}$/);
 await assert.rejects(cancel(qGuests[0],qSolo),/Review your current refund quote/);
 await assert.rejects(cancelQuote(otherFixture,qSolo),{code:"42501"});
 await assert.rejects(cancelQuote(admin,qSolo),{code:"42501"});
 await assert.rejects(cancelQuoted(otherFixture,qSolo,noCredit.token),{code:"42501"});
 await assert.rejects(cancelQuote(unchangedGuest,otherBooking),{code:"42501"});
 assert.equal((await cancelQuoted(qGuests[0],qSolo,"wrong-token")).cancelled,false);
 assert.equal((await stored(qSolo)).status,"approved");
 assert.equal(await cancelAudit(qSolo),undefined);
 await assert.rejects(cancelQuoted(qGuests[0],qSolo,noCredit.token,"invalid-reason"),{code:"23514"});
 assert.equal(await cancelAudit(qSolo),undefined);
 const done=await cancelQuoted(qGuests[0],qSolo,noCredit.token,"schedule");
 assert.equal(done.cancelled,true);
 assert.equal((await stored(qSolo)).status,"cancelled");
 assert.equal((await cancelAudit(qSolo)).quote.refund_paise,0);
 assert.equal((await sql("select cancellation_reason from plan_requests where id=$1",[qSolo])).rows[0].cancellation_reason,"schedule");
 assert.equal(await token(qGuests[0],qSolo),null);
 await assert.rejects(cancelQuoted(qGuests[0],qSolo,noCredit.token),/cannot be cancelled again/);
 await assert.rejects(sql("delete from private.bollytech_tier_cancellations where request_id=$1",[qSolo]),/immutable/);
 const beforeQr=await cancelQuote(qGuests[1],qTwo);
 assert.equal(beforeQr.state,"no_credit_expected");
 await payment(qGuests[1],qTwo,"open_qr");
 const changed=await cancelQuoted(qGuests[1],qTwo,beforeQr.token);
 assert.equal(changed.cancelled,false);
 assert.equal(changed.quote_changed,true);
 assert.equal(changed.quote.state,"review_required");
 assert.equal(changed.quote.verified_paise,null);
 assert.equal(changed.quote.refund_paise,null);
 assert.equal((await stored(qTwo)).status,"approved");
 assert.equal(await cancelAudit(qTwo),undefined);
 const tierProof=jpeg("f2");
 await submit(qGuests[1],qTwo,tierProof);
 const tierProofReview=await proofRead(admin,qTwo);
 await reject(admin,qTwo,tierProofReview.token);
 const proofChange=await cancelQuoted(qGuests[1],qTwo,changed.quote.token);
 assert.equal(proofChange.cancelled,false);
 assert.equal(proofChange.quote.state,"review_required");
 assert.equal(proofChange.quote.refund_paise,null);
 assert.equal((await stored(qTwo)).status,"approved");
 assert.equal((await cancelQuoted(qGuests[1],qTwo,proofChange.quote.token)).cancelled,true);
 assert.equal((await proofRead(admin,qTwo)).photo,tierProof);
 assert.equal((await cancelAudit(qTwo)).quote.state,"review_required");
 assert.equal((await sql("select c.cancelled_at=t.cancelled_at ok from private.bollytech_cancellation_reviews c join private.bollytech_tier_cancellations t using(request_id) where c.request_id=$1",[qTwo])).rows[0].ok,true);
 assert.equal(await token(qGuests[1],qTwo),null);
 // Simulate bank evidence only in disposable DB. Original staff confirmation
 // cannot use reviewer timestamp as a substitute; future RPC supplies real time.
 await payment(qGuests[2],qFour,"open_qr");
 await submit(qGuests[2],qFour,jpeg("f4"));
 const paidProofReview=await proofRead(admin,qFour);
 const activeGuestView=await payment(qGuests[2],qFour,"read");
 const activeStaffView=await payment(admin,qFour,"read_admin");
 assert.equal(activeGuestView.tier,"bollytech-tier-v1");
 assert.equal(activeGuestView.proof_token,null);
 assert.equal(activeStaffView.tier,"bollytech-tier-v1");
 assert.equal(activeStaffView.proof_token,paidProofReview.token);
 await assert.rejects(payment(admin,qFour,"confirm_reviewed","SYNTHETIC0099:"+paidProofReview.token,999900),/verified actual bank credit time/);
 assert.equal((await stored(qFour)).paid_at,null);
 assert.equal(await token(qGuests[2],qFour),null);
 await assert.rejects(sql("insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by) values($1,999900,'SYNTHETIC0099',$2)",[qFour,admin]),/verified actual bank credit time/);
 await assert.rejects(sql("insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by,verified_actual_credit_at) values($1,999900,'SYNTHETIC0099',$2,now()+interval '1 day')",[qFour,admin]),/verified actual bank credit time/);
 const creditTime=await actualNow();
 await assert.rejects(settle(qGuests[2],qFour,"confirm_active","SYNTHETIC0099",999900,creditTime,paidProofReview.token),{code:"42501"});
 await assert.rejects(settle(hostA,qFour,"confirm_active","SYNTHETIC0099",999900,creditTime,paidProofReview.token),{code:"42501"});
 await assert.rejects(settle(admin,qFour,"confirm_active","SYNTHETIC0099",999900,creditTime,"stale"),/screenshot changed/);
 await assert.rejects(settle(admin,qFour,"confirm_active","SYNTHETIC0099",999899,creditTime,paidProofReview.token),/does not match/);
 await assert.rejects(settle(wrongCityStaff,qFour,"confirm_active","SYNTHETIC0099",999900,creditTime,paidProofReview.token),{code:"42501"});
 if(concurrent){
   const beforeCredit=await cancelQuote(qGuests[2],qFour);
   assert.equal(beforeCredit.state,"review_required");
   const {raceCommit,asLocal}=concurrent;
   const confirmed=await raceCommit({label:"staff credit vs stale cancellation snapshot",allowFresh:true,
     write:async c=>(await asLocal(c,cityStaff,"select bollytech_staff_reconcile($1,'confirm_active',$2,$3,$4,$5) result",[qFour,"SYNTHETIC0099",999900,creditTime,paidProofReview.token])).result,
     compete:async c=>{
       const {result}=await asLocal(c,qGuests[2],"select bollytech_cancel_with_quote($1,$2,null) result",[qFour,beforeCredit.token]);
       assert.equal(result.cancelled,false);assert.equal(result.quote_changed,true);
     }
   });
   assert.equal(confirmed.state,"confirmed");
 } else assert.equal((await settle(cityStaff,qFour,"confirm_active","SYNTHETIC0099",999900,creditTime,paidProofReview.token)).state,"confirmed");
 assert(await token(qGuests[2],qFour));
 const paidQuote=await cancelQuote(qGuests[2],qFour);
 assert.equal(paidQuote.state,"credit_verified");
 assert.equal(paidQuote.verified_paise,999900);
 assert.equal(paidQuote.deduction_percent,0);
 assert.equal(paidQuote.refund_paise,999900);
 assert.equal(Object.hasOwn(paidQuote,"receipt_reference"),false);
 await assert.rejects(sql("update private.manual_booking_receipts set verified_actual_credit_at=clock_timestamp() where request_id=$1",[qFour]),/immutable/);
 assert.equal((await cancelQuoted(qGuests[2],qFour,paidQuote.token)).cancelled,true);
 assert.equal((await stored(qFour)).refund_status,"pending");
 assert.equal(await token(qGuests[2],qFour),null);
 assert.equal((await cancelAudit(qFour)).quote.refund_paise,999900);
 await assert.rejects(as(qGuests[2],()=>sql("select * from private.bollytech_tier_cancellations")),{code:"42501"});
 await assert.rejects(as(admin,()=>sql("select * from private.bollytech_tier_cancellations")),{code:"42501"});
 await db.exec("set role anon");
 try{await assert.rejects(sql("select bollytech_cancellation_quote($1)",[qSolo]),{code:"42501"});}finally{await db.exec("reset role");}
 // An actual staff cancellation of another guest is organizer initiated;
 // preserve full refund and immutable reason even if the guest is unpaid.
 await as(admin,()=>sql("update plan_requests set status='cancelled' where id=$1",[legacyRejoin]));
 assert.equal((await cancelAudit(legacyRejoin)).quote.organizer_cancelled,true);
 // Reconciliation and rebooking before the actual whole-event cancellation.
 const closedGuestView=await payment(qGuests[1],qTwo,"read");
 const closedStaffView=await payment(admin,qTwo,"read_admin");
 assert.equal(closedGuestView.state,"refund_review");
 assert.equal(Object.hasOwn(closedGuestView,"proof_token"),false);
 assert.equal(closedStaffView.proof_token,tierProofReview.token);
 assert.equal(closedStaffView.no_credit_reviewed,false);
 assert((await reviewQueue()).items.some(r=>r.request_id===qTwo));
 await assert.rejects(tierBook(qGuests[1],2,"bollytech-tier-v1"),/needs payment reconciliation/);
 await assert.rejects(settle(admin,qTwo,"close_no_credit",null,null,null,"stale"),/screenshot changed/);
 await sql("update plan_requests set paid_amount=1 where id=$1",[qTwo]);
 await assert.rejects(settle(admin,qTwo,"close_no_credit",null,null,null,tierProofReview.token),/No-credit disposition/);
 await sql("update plan_requests set paid_amount=null where id=$1",[qTwo]);
 if(concurrent){
   const {raceCommit,asLocal}=concurrent;
   const closed=await raceCommit({label:"unresolved review vs fresh rebooking under event lock",
     contention:"40001",allowFresh:true,
     write:async c=>(await asLocal(c,admin,"select bollytech_staff_reconcile($1,'close_no_credit',null,null,null,$2) result",[qTwo,tierProofReview.token])).result,
     compete:async c=>{const row=await asLocal(c,qGuests[1],"insert into plan_requests(user_id,plan_ref,party_size,bollytech_pass_size,bollytech_refund_policy_version) values($1,$2,2,2,'bollytech-tier-v1') returning id",[qGuests[1],bolly]);assert.notEqual(row.id,qTwo);}
   });
   assert.equal(closed.state,"no_payment");
 } else assert.equal((await settle(admin,qTwo,"close_no_credit",null,null,null,tierProofReview.token)).state,"no_payment");
 assert(!(await reviewQueue()).items.some(r=>r.request_id===qTwo));
 assert.equal((await payment(admin,qTwo,"read_admin")).no_credit_reviewed,true);
 const nextTwo=await tierBook(qGuests[1],2,"bollytech-tier-v1");
 assert.notEqual(nextTwo,qTwo);
 // Actual later credit found after a no-credit review: retain the prior audit.
 const lateTime=await actualNow();
 const lateSettlement=concurrent ? await concurrent.raceCommit({label:"tier incoming credit vs legacy outgoing reference",
   contention:"55P03",fresh:"22023",
   write:async c=>(await concurrent.asLocal(c,cityStaff,"select bollytech_staff_reconcile($1,'confirm_closed',$2,$3,$4,$5) result",[qTwo,"LATEBANK0099",499900,lateTime,tierProofReview.token])).result,
   compete:c=>c.query("insert into private.manual_seat_refunds(request_id,amount,refund_reference,recorded_by) values($1,15000,'LATEBANK0099',$2)",[b,admin])
 }) : await settle(cityStaff,qTwo,"confirm_closed","LATEBANK0099",499900,lateTime,tierProofReview.token);
 assert.equal(lateSettlement.state,"refund_due");
 assert.equal(lateSettlement.refund_basis,"exception_full_return");
 assert((await reviewQueue()).items.some(r=>r.request_id===qTwo));
 assert.equal(lateSettlement.refund_paise,499900);
 assert.equal(lateSettlement.deduction_percent,null);
 assert.equal((await sql("select count(*)::int n from private.bollytech_cancellation_reviews where request_id=$1 and no_payment_at is not null and reviewed_by=$2",[qTwo,admin])).rows[0].n,1);
 assert.equal((await sql("select recorded_by from private.manual_booking_receipts where request_id=$1",[qTwo])).rows[0].recorded_by,cityStaff);
 await cancelQuoted(qGuests[1],nextTwo,(await cancelQuote(qGuests[1],nextTwo)).token);
 await assert.rejects(tierBook(qGuests[1],2,"bollytech-tier-v1"),/needs payment reconciliation/);
 await assert.rejects(settle(admin,qTwo,"record_refund","LATEBANK0099",499900),/actual returned amount/);
 await assert.rejects(settle(admin,qTwo,"record_refund","OUTGOING0099",499899),/actual returned amount/);
 assert.equal((await settle(admin,qTwo,"record_refund","OUTGOING0099",499900)).state,"refunded");
 assert(!(await reviewQueue()).items.some(r=>r.request_id===qTwo));
 assert.equal((await payment(admin,qTwo,"read_admin")).no_credit_reviewed,true);
 const lastTwo=await tierBook(qGuests[1],2,"bollytech-tier-v1");
 assert.notEqual(lastTwo,nextTwo);
 assert.equal(await token(qGuests[1],lastTwo),null);
 await cancelQuoted(qGuests[1],lastTwo,(await cancelQuote(qGuests[1],lastTwo)).token);
 await assert.rejects(tierBook(qGuests[1],2,"bollytech-tier-v1"),/rejoin attempts/);
 // Previously verified full refund cannot be recorded through the old UI.
 await assert.rejects(payment(admin,qFour,"refund","FULLRETURN99",999900),/current settlement review/);
 await assert.rejects(settle(admin,qFour,"record_refund","OUTGOING0099",999900),/already recorded/);
 await sql("insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by) values($1,99900,'LEGACYBANK88',$2)",[otherBooking,admin]);
 await assert.rejects(settle(admin,qFour,"record_refund","LEGACYBANK88",999900),/actual returned amount/);
 await assert.rejects(settle(wrongCityStaff,qFour,"record_refund","FULLRETURN99",999900),{code:"42501"});
 const fullReturn=concurrent ? await concurrent.raceCommit({label:"tier outgoing refund vs legacy incoming reference",
   contention:"55P03",fresh:"22023",
   write:async c=>(await concurrent.asLocal(c,cityStaff,"select bollytech_staff_reconcile($1,'record_refund',$2,$3) result",[qFour,"FULLRETURN99",999900])).result,
   compete:c=>c.query("insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by) values($1,99900,'FULLRETURN99',$2)",[free,admin])
 }) : await settle(cityStaff,qFour,"record_refund","FULLRETURN99",999900);
 assert.equal(fullReturn.state,"refunded");
 await assert.rejects(sql("insert into private.manual_booking_receipts(request_id,amount,upi_reference,recorded_by) values($1,99900,'FULLRETURN99',$2)",[otherBooking,admin]),/opposite ledger/);
 await assert.rejects(sql("insert into private.manual_seat_refunds(request_id,amount,refund_reference,recorded_by) values($1,99900,'SYNTHETIC0099',$2)",[otherBooking,admin]),/opposite ledger/);
 await assert.rejects(settle(admin,qFour,"record_refund","FULLRETURN98",999900),/actual returned amount/);
 await assert.rejects(sql("update private.manual_seat_refunds set amount=1 where request_id=$1",[qFour]),/immutable/);
 assert.equal((await payment(qGuests[2],qFour,"read")).refund_paise,999900);
 // Test partial and zero decisions via isolated backdated acceptance fixtures:
 // real frozen window and exact microsecond boundaries separately tested above.
 const scenario=async(suffix,zero)=>{
   const guest=await assentGuest(suffix),id=await tierBook(guest,1,"bollytech-tier-v1");
   await db.exec("alter table private.bollytech_refund_policy_acceptances disable trigger immutable_bollytech_policy_acceptances");
   try{
     await sql("update private.bollytech_refund_policy_acceptances set accepted_at=now()-interval '3 hours', starts_at=case when $2 then now()-interval '1 hour' else starts_at end where request_id=$1",[id,zero]);
   }finally{await db.exec("alter table private.bollytech_refund_policy_acceptances enable trigger immutable_bollytech_policy_acceptances");}
   await payment(guest,id,"open_qr");
   await submit(guest,id,jpeg("a"+suffix));
   const proof=await proofRead(admin,id);
   const earlier=(await sql("select (clock_timestamp()-interval '2 hours')::text t")).rows[0].t;
   await settle(admin,id,"confirm_active","CREDITTEST0"+suffix,99900,earlier,proof.token);
   const quote=await cancelQuote(guest,id);
   assert.equal(quote.deduction_percent,zero?100:25);
   await cancelQuoted(guest,id,quote.token);
   const view=await payment(guest,id,"read");
   assert.equal(view.refund_paise,zero?0:74925);
   assert.equal(await token(guest,id),null);
   await assert.rejects(tierBook(guest,1,"bollytech-tier-v1"),/needs payment reconciliation/);
   if(zero){
     assert.equal(view.state,"no_refund_due");
     await assert.rejects(settle(admin,id,"record_refund","ZEROREFUND0",0),/actual returned amount/);
     assert.equal((await settle(admin,id,"close_no_refund")).state,"no_refund");
     assert.equal((await stored(id)).refund_status,null);
     assert.equal((await sql("select count(*)::int n from private.manual_seat_refunds where request_id=$1",[id])).rows[0].n,0);
   }else{
     await assert.rejects(settle(admin,id,"close_no_refund"),/eligible return/);
     await assert.rejects(settle(admin,id,"record_refund","PARTIALREF9",99900),/actual returned amount/);
     assert.equal((await settle(admin,id,"record_refund","PARTIALREF9",74925)).state,"refunded");
     assert.equal((await sql("select amount from private.manual_seat_refunds where request_id=$1",[id])).rows[0].amount,74925);
   }
   assert(await tierBook(guest,1,"bollytech-tier-v1"));
   return id;
 };
 await scenario("a",false);
 const zeroDispositionId=await scenario("b",true);
 const mismatchGuest=await assentGuest("c"),mismatchId=await tierBook(mismatchGuest,1,"bollytech-tier-v1");
 await payment(mismatchGuest,mismatchId,"open_qr");
 const mismatchTime=await actualNow();
 await cancelQuoted(mismatchGuest,mismatchId,(await cancelQuote(mismatchGuest,mismatchId)).token);
 const mismatch=await settle(admin,mismatchId,"confirm_closed","MISMATCH099",10000,mismatchTime);
 assert.equal(mismatch.refund_basis,"exception_full_return");
 assert.equal(mismatch.refund_paise,10000);
 assert.equal(mismatch.verified_paise,10000);
 assert.equal(await token(mismatchGuest,mismatchId),null);
 await assert.rejects(tierBook(mismatchGuest,1,"bollytech-tier-v1"),/needs payment reconciliation/);
 await settle(admin,mismatchId,"record_refund","MISRETURN99",10000);
 assert(await tierBook(mismatchGuest,1,"bollytech-tier-v1"));
 // A live RPC quote must change when the *server clock* crosses a tier,
 // without changing payment/proof/status. Relative synthetic dates are safely
 // backdated in this disposable database only. Allow setup time before the boundary.
 const boundaryGuest="f2100000-0000-4000-8000-000000000002";
 await sql("insert into users(id,auth_id,display_name) values($1,$1,'Fixture boundary guest')",[boundaryGuest]);
 await sql("insert into auth.users values($1,now(),'boundary-fixture@example.invalid')",[boundaryGuest]);
 const boundaryId=await tierBook(boundaryGuest,1,"bollytech-tier-v1");
 await payment(boundaryGuest,boundaryId,"open_qr");
 await submit(boundaryGuest,boundaryId,jpeg("c8"));
 const boundaryProof=await proofRead(admin,boundaryId);
 await db.exec("alter table private.bollytech_refund_policy_acceptances disable trigger immutable_bollytech_policy_acceptances");
 try{
   await sql("update private.bollytech_refund_policy_acceptances set accepted_at=clock_timestamp()-interval '3 hours',listed_at=clock_timestamp()-interval '4 hours',starts_at=clock_timestamp()+interval '12 hours 16 seconds' where request_id=$1",[boundaryId]);
 }finally{await db.exec("alter table private.bollytech_refund_policy_acceptances enable trigger immutable_bollytech_policy_acceptances");}
 const boundaryCredit=(await sql("select (clock_timestamp()-interval '2 hours')::text t")).rows[0].t;
 await settle(admin,boundaryId,"confirm_active","BOUNDARYBANK88",99900,boundaryCredit,boundaryProof.token);
 const boundaryOld=await cancelQuote(boundaryGuest,boundaryId);
 assert.equal(boundaryOld.deduction_percent,0);
 const boundaryWait=(await sql("select ceil(extract(epoch from (listed_at+(starts_at-listed_at)/4-clock_timestamp()))*1000)::int ms from private.bollytech_refund_policy_acceptances where request_id=$1",[boundaryId])).rows[0].ms;
 await new Promise(r=>setTimeout(r,Math.max(0,boundaryWait)+150));
 const boundaryChanged=await cancelQuoted(boundaryGuest,boundaryId,boundaryOld.token);
 assert.equal(boundaryChanged.cancelled,false);
 assert.equal(boundaryChanged.quote_changed,true);
 assert.equal(boundaryChanged.quote.deduction_percent,25);
 assert.equal(boundaryChanged.quote.refund_paise,74925);
 assert.equal((await stored(boundaryId)).status,"approved");
 assert.equal(await cancelAudit(boundaryId),undefined);
 assert.equal((await cancelQuoted(boundaryGuest,boundaryId,boundaryChanged.quote.token)).cancelled,true);
 assert.equal(await token(boundaryGuest,boundaryId),null);
 await settle(admin,boundaryId,"record_refund","BOUNDARYRETURN88",74925);
 console.log("PASS: stale cancellation quote crossing real server tier boundary requires fresh confirmation");
 // Separate unopened expiry, staff declined, and actual whole-event cancelled paths.
 const expiryGuest=await assentGuest(7);
 const expiryId=await tierBook(expiryGuest,1,"bollytech-tier-v1");
 await sql("update private.manual_seat_payment_intents set hold_expires_at=now()-interval '1 minute' where request_id=$1",[expiryId]);
 const expired=await sql("select private.expire_bollytech_unopened_holds() n");
 assert(expired.rows[0].n>=1);
 assert.equal((await stored(expiryId)).status,"cancelled");
 assert.equal((await cancelAudit(expiryId)).quote.state,"no_credit_expected");
 const declineGuest=await assentGuest(8);
 const declineId=await tierBook(declineGuest,1,"bollytech-tier-v1");
 await payment(declineGuest,declineId,"open_qr");
 await as(admin,()=>sql("update plan_requests set status='declined' where id=$1",[declineId]));
 assert.equal((await cancelAudit(declineId)).quote.organizer_cancelled,true);
 assert.equal((await cancelAudit(declineId)).quote.state,"review_required");
 assert.equal((await sql("select count(*)::int n from private.bollytech_cancellation_reviews where request_id=$1",[declineId])).rows[0].n,1);
 // Extra closed attempt only in the separate issued-auth job. The existing
 // synthetic suite and separate connection cases below remain unchanged.
 let issuedAuthFixture=null;
 if(process.env.BOLLYTECH_ISSUED_AUTH_QA==="1"){
   assert(concurrent && process.env.GITHUB_ACTIONS==="true","Issued auth requires the disposable CI database");
   const guestId="f2500000-0000-4000-8000-000000000001";
   await sql("insert into users(id,auth_id,display_name) values($1,$1,'Disposable auth fixture')",[guestId]);
   await sql("insert into auth.users values($1,now(),'issued-auth-member@example.invalid')",[guestId]);
   const bookingId=await tierBook(guestId,1,"bollytech-tier-v1");
   await payment(guestId,bookingId,"open_qr");
   const q=await cancelQuote(guestId,bookingId);
   assert.equal(q.state,"review_required");
   assert.equal((await cancelQuoted(guestId,bookingId,q.token)).cancelled,true);
   assert.equal(await token(guestId,bookingId),null);
   issuedAuthFixture={guestId,bookingId};
 }
 const wholeGuest=await assentGuest(9);
 const wholeId=await tierBook(wholeGuest,1,"bollytech-tier-v1");
 await payment(wholeGuest,wholeId,"open_qr");
 await submit(wholeGuest,wholeId,jpeg("f9"));
 const wholeProof=await proofRead(admin,wholeId);
 await settle(admin,wholeId,"confirm_active","SYNTHETIC0199",99900,await actualNow(),wholeProof.token);
 // Keep an approved free creator admission present during organizer cancellation.
 const wholeCreator="f2100000-0000-4000-8000-000000000003";
 await sql("insert into users(id,auth_id,display_name) values($1,$1,'Fixture organizer creator')",[wholeCreator]);
 await sql("insert into auth.users values($1,now(),'organizer-creator@example.invalid')",[wholeCreator]);
 const wholeCreatorId=await claimFor(wholeCreator);
 await as(admin,()=>sql("update plan_requests set status='approved' where id=$1",[wholeCreatorId]));
 assert(await token(wholeCreator,wholeCreatorId));
 // Existing event cancellation does not set the booking status; audit must still exist.
 await sql("update custom_plans set status='cancelled' where plan_ref=$1",[bolly]);
 assert.equal((await stored(wholeId)).status,"approved");
 const closedIds=who=>as(who,()=>sql("select public.my_bollytech_closed_attempts() result").then(r=>r.rows[0].result.map(Number)));
 assert((await closedIds(wholeGuest)).includes(wholeId));
 assert(!(await closedIds(qGuests[2])).includes(wholeId));
 assert(!(await closedIds(wholeCreator)).includes(wholeCreatorId));
 await db.exec("set role anon");
 try{await assert.rejects(sql("select public.my_bollytech_closed_attempts()"),{code:"42501"});}finally{await db.exec("reset role");}
 assert((await reviewQueue()).items.some(r=>r.request_id===wholeId&&r.bollytech_tier_closed===true));
 assert.equal((await stored(wholeId)).refund_status,"pending");
 assert.equal((await cancelAudit(wholeId)).quote.organizer_cancelled,true);
 assert.equal(await token(wholeCreator,wholeCreatorId),null);
 assert.equal((await stored(wholeCreatorId)).refund_status,null);
 for(const t of ["bollytech_refund_policy_acceptances","bollytech_tier_cancellations","bollytech_tier_financial_decisions","bollytech_cancellation_reviews","manual_booking_receipts","manual_seat_refunds","manual_seat_payment_intents","seat_proof"]){
   assert.equal((await sql("select count(*)::int n from private."+t+" where request_id=$1",[wholeCreatorId])).rows[0].n,0);
 }

 assert.equal((await cancelAudit(wholeId)).quote.refund_paise,99900);
 assert.equal((await sql("select count(*)::int n from private.bollytech_cancellation_reviews where request_id=$1",[wholeId])).rows[0].n,1);
 await assert.rejects(cancelQuote(wholeGuest,wholeId),/cannot be cancelled again/);
 assert.equal(await token(wholeGuest,wholeId),null);
 assert.equal((await cancelAudit(qFour)).quote.organizer_cancelled,false);
 assert.equal((await stored(zeroDispositionId)).refund_status,null);
 await assert.rejects(sql("update custom_plans set status='approved' where plan_ref=$1",[bolly]),/cannot reopen/);
 assert.equal((await payment(wholeGuest,wholeId,"read")).refund_paise,99900);
 assert.equal((await settle(admin,wholeId,"record_refund","ORGRETURN99",99900)).state,"refunded");
 assert.equal((await settle(admin,declineId,"close_no_credit")).state,"no_payment");
 console.log("PASS: tier cancellation server quote, stale evidence refusal, pending vs zero vs verified credit, immutable cancellation snapshot, guest ownership, organizer/whole-event and expiry paths, locked pass");
 console.log("PASS: tier staff actual credit, stale proof and role guards, full/partial/zero disposition, late and mismatched closed credit, rejoin gating and original ledger conservation");
 // Production-equivalent authorization predicates, with synthetic JWT-shaped
 // claims, factors and sessions. Never read real session rows or use real JWTs.
 // The exact current private predicates are verified separately against the
 // repository owner-authorized read-only function definitions. This is not a
 // production authentication/MFA browser or GoTrue integration test.
 await db.exec(`
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('test.jwt',true),'')::jsonb,'{}'::jsonb)$$;
 create table auth.sessions(id uuid primary key,user_id uuid,factor_id uuid);
 create table auth.mfa_factors(id uuid primary key,user_id uuid,factor_type text,status text);
 create table private.admin_security_config(singleton boolean primary key,enforced boolean);
 create table private.admin_identity_bindings(auth_id uuid,email text);
 create table private.admin_security_sessions(session_id uuid primary key,auth_id uuid,revoked_at timestamptz,verified_at timestamptz);
 insert into private.admin_security_config values(true,true);
 `);
 await db.exec(await read("web/tests/audit/bollytech-role-functions.sql"));
 // plan_city in production parses the canonical event reference, not the fixture city label.
 await sql("update city_admins set city_slug='bhilwara' where user_id=$1",[cityStaff]);
 await sql("insert into private.admin_identity_bindings values($1,'c@example.test')",[admin]);
 const verifiedClaims=async(who,i)=>{
   const session="f3000000-0000-4000-8000-00000000000"+i,factor="f3100000-0000-4000-8000-00000000000"+i;
   const when=(await sql("select floor(extract(epoch from clock_timestamp()))::int t")).rows[0].t;
   await sql("insert into auth.mfa_factors values($1,$2,'totp','verified')",[factor,who]);
   await sql("insert into auth.sessions values($1,$2,$3)",[session,who,factor]);
   await sql("insert into private.admin_security_sessions values($1,$2,null,to_timestamp($3)-interval '1 second')",[session,who,when]);
   return {aal:"aal2",session_id:session,amr:[{method:"totp",timestamp:when}]};
 };
 const staffClaims=await verifiedClaims(cityStaff,1),wrongClaims=await verifiedClaims(wrongCityStaff,2),mainClaims=await verifiedClaims(admin,3);
 const withClaims=async(who,claims,fn)=>{await sql("select set_config('test.jwt',$1,false)",[JSON.stringify(claims)]);try{return await as(who,fn);}finally{await sql("select set_config('test.jwt','',false)");}};
 const closedBank=()=>sql("select bollytech_staff_reconcile($1,'confirm_closed','MFAFIXTURECREDIT99',99900,$2,null) result",[declineId,mfaCredit]).then(r=>r.rows[0].result);
 const mfaCredit=await actualNow();
 await assert.rejects(withClaims(cityStaff,{...staffClaims,aal:"aal1"},closedBank),{code:"42501"});
 await assert.rejects(withClaims(cityStaff,{...staffClaims,session_id:wrongClaims.session_id},closedBank),{code:"42501"});
 await assert.rejects(withClaims(wrongCityStaff,wrongClaims,closedBank),{code:"42501"});
 await assert.rejects(withClaims(cityStaff,{...staffClaims,amr:[{method:"password",timestamp:staffClaims.amr[0].timestamp}]},closedBank),{code:"42501"});
 await sql("update private.admin_security_sessions set revoked_at=now() where session_id=$1",[staffClaims.session_id]);
 await assert.rejects(withClaims(cityStaff,staffClaims,closedBank),{code:"42501"});
 await sql("update private.admin_security_sessions set revoked_at=null,verified_at=now()-interval '31 min' where session_id=$1",[staffClaims.session_id]);
 await assert.rejects(withClaims(cityStaff,staffClaims,closedBank),{code:"42501"});
 await sql("update private.admin_security_sessions set verified_at=to_timestamp($2)-interval '1 second' where session_id=$1",[staffClaims.session_id,staffClaims.amr[0].timestamp]);
 await sql("update auth.users set email_confirmed_at=null where id=$1",[cityStaff]);
 await assert.rejects(withClaims(cityStaff,staffClaims,closedBank),{code:"42501"});
 await sql("update auth.users set email_confirmed_at=now() where id=$1",[cityStaff]);
 await sql("update users set is_banned=true where id=$1",[cityStaff]);
 await assert.rejects(withClaims(cityStaff,staffClaims,closedBank),{code:"42501"});
 await sql("update users set is_banned=false where id=$1",[cityStaff]);
 assert.equal((await withClaims(cityStaff,staffClaims,closedBank)).state,"refund_due");
 const mfaReturn=()=>sql("select bollytech_staff_reconcile($1,'record_refund','MFAFIXTURERETURN99',99900) result",[declineId]).then(r=>r.rows[0].result);
 await assert.rejects(withClaims(admin,{...mainClaims,aal:"aal1"},mfaReturn),{code:"42501"});
 assert.equal((await withClaims(admin,mainClaims,mfaReturn)).state,"refunded");
 assert.equal(await token(declineGuest,declineId),null);
 console.log("PASS: production authorization predicates with synthetic AAL2/TOTP, city scope, revoked/stale/mismatched sessions and unconfirmed/banned users; authorized staff credit/refund");

 if(issuedAuthFixture){
   // Disposable-only actual issuer + PostgREST test, after all base/race checks.
   const {verifyIssuedAuth}=await import("./bollytech-issued-auth.mjs");
   await verifyIssuedAuth({db,sql,...issuedAuthFixture,cityId:cityStaff,otherCityId:wrongCityStaff,mainId:admin});
 }
}finally{await db.close();}

