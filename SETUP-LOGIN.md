# Switch on login (Google + WhatsApp)

The website already has the login, profile and logout pages. They stay switched off until you do the steps below. You need to do these yourself, because they involve creating accounts and keys. About 30–45 minutes for Google; WhatsApp takes longer because Meta has to approve your sender.

---

## 1. Create the database (free)
1. Go to **supabase.com** → sign up → **New project**.
   - Name: `meetra` · Region: **Mumbai (ap-south-1)** · choose a strong database password and keep it private.
2. Open **SQL Editor** → **New query** → paste everything from `db/schema.sql` → **Run**. It should say *Success*.

## 2. Connect the website
1. Supabase → **Project Settings → API** (or **API Keys**).
2. Copy the **Project URL** and the **anon / publishable** key.
3. Paste them into `web/src/lib/config.ts`:
   ```js
   supabaseUrl: "https://abcdefgh.supabase.co",
   supabaseAnonKey: "eyJhbGciOi…",
   ```
   ✅ These two are safe in the public repo.
   ❌ **Never** paste the `service_role` / `secret` key, the database password, the Google client secret or any Twilio token into any file in this repo.
4. Supabase → **Authentication → URL Configuration**:
   - **Site URL:** `https://shubhamdangii.github.io/meetra/`
   - **Redirect URLs:** add all four:
     - `https://shubhamdangii.github.io/meetra/login/` (Google login comes back here)
     - `https://shubhamdangii.github.io/meetra/profile/` (email verification link)
     - `http://localhost:3000/meetra/login/` and `http://localhost:3000/meetra/profile/` (for testing on your computer)

## 3. Login with Google (Gmail)
1. Go to **console.cloud.google.com** → create a project called `meetra`.
2. **APIs & Services → OAuth consent screen** → External → app name `meetra`, your support email, add your website link → Save. Then **Publish app**.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**
   - Type: **Web application**
   - **Authorized redirect URI:** `https://<your-project>.supabase.co/auth/v1/callback`. The exact link is shown in Supabase → Authentication → Providers → Google.
4. Copy the **Client ID** and **Client secret**.
5. Supabase → **Authentication → Providers → Google** → Enable → paste both → Save.
   The client secret lives only inside Supabase, never in the repo.

Test it: open the site → **Log in** → **Continue with Google**. New members land on the profile page; if they were requesting a seat, they go straight back to that plan.

## 4. WhatsApp OTP login with Renflair (staging only)
Staging is the separate Supabase project `xzpujadspyhrtassekkd`. Do not apply these steps to production.

1. Sign in to Renflair → WhatsApp API. Use the documented `V1.php` generic OTP template; its API key belongs only in the staging Edge Function secret `RENFLAIR_API_KEY`. The registered account phone is not the sending number; Renflair delivers through its own WhatsApp API. India (+91) dashboard rate was ₹0.25/message on 1 Jan 2027.
2. Deploy `supabase/functions/renflair-send-sms/index.ts` **only** to `meetra-staging`. Supabase Auth generates the OTP. The Edge Function checks Standard Webhooks HMAC, timestamp, exact project ID and the authorized test phone before delivery. JWT gateway verification is disabled specifically because the hook uses its own signature. Do not configure an unsigned hook.
3. Staging Dashboard → Auth Hooks → Send SMS → HTTPS → `https://xzpujadspyhrtassekkd.supabase.co/functions/v1/renflair-send-sms`; generate the signing secret and store the matching value as `RENFLAIR_HOOK_SECRET` in staging Edge Function Secrets. Set `RENFLAIR_ALLOWED_PHONE` to the owner-authorized test recipient in E.164 format. Never put the key, secret, OTP, or real phone in logs, code or GitHub.
4. Staging Auth → Phone provider: enabled, confirm phone enabled, six digits, 300-second expiration, test OTP pairs empty. Auth Rate Limits: 3 SMS/hour and 60-second minimum resend shown in dashboard. No production or Google/email settings changed. The allowlist is intentionally restrictive; a public rollout requires separate approval, billing/abuse review and removing that restriction safely.
5. Staging hosting: set `STAGING_WHATSAPP_LOGIN=true` **only for a tested Renflair build**; existing backend remains stage-only. Log in using Google/email first, then Profile → Contact details → Verify on WhatsApp; enter the code to link the *same* account. Logout → Continue with WhatsApp → enter your verified number → enter code. Existing accounts retain their plans. Phone-only signup is not enabled in the UI because current onboarding needs a verified email.
6. Rollback: turn the staging flag off, disable the staging Phone provider and Send SMS hook if needed. Never change the live project. Previous `wa-login` and `wa-webhook` functions remain untouched.

## 5. Make yourself an admin
After you log in once, run this in the Supabase SQL Editor with your email:
```sql
update public.users set role = 'admin'
where auth_id = (select id from auth.users where email = 'YOUR-EMAIL@gmail.com');
```
Admins can see every member's private details. Give this role only to people you fully trust.
Then open **Admin** from your photo menu (or `/admin/`) to see swipe interest per plan and to approve requests by priority.

## 6. Put it live
Commit and push the changed `config.ts`. GitHub Pages updates within a minute.

---

## What members see
1. **Log in** button at the top right → Google or WhatsApp.
2. First time → **profile page** with a **priority score (0–100)**. Nothing is required; every detail adds points:
   - **Shown to everyone:** photo (+15), first name, city, what they do, bio (+10, longer bio +5 more)
   - **Private:** full name, date of birth (18+ only), gender, WhatsApp number, email, Instagram, LinkedIn, house rules
   - **Verified by login:** WhatsApp verified +10, email verified +5
3. **Request a seat** only needs login. Everyone can request; **seats go to the highest scores first**, then whoever asked earlier.
4. **Waiting list:** when a plan is full, the button says **Join the waiting list**. Members see their place ("You're #3") in the same priority order, and can cancel any time.
5. **Discover** (`/swipe/`): swipe right ♥ for interested, left ✕ to skip. Works without login too. ♥ plans are also saved to *Your plans*. The team sees the counts on the admin page.
6. **Your plans** shows each request's status: pending, you're in, waiting list.
7. **Log out:** photo menu at the top right, or the bottom of the profile page.

## For the team (admin page)
- **♥ Interest tab:** every plan with interested / skipped counts, interest %, requests, seats filled and waiting list. Sort by any column.
- **Requests tab:** pick a plan → everyone who asked, best profiles first, with WhatsApp link, Instagram/LinkedIn and score. Approve, waitlist or decline one by one, or press **Auto-fill seats by priority**: it approves the best profiles until the plan is full and puts the rest on the waiting list in order. After a cancellation, press it again to promote the next person.

## Who can see what
| Data | Who sees it |
|---|---|
| Photo, first name, city, occupation, bio | Everyone |
| Full name, date of birth, gender, phone, email, Instagram, LinkedIn | The member, hosts of plans they requested (until 7 days after the plan), and admins |
| "Verified" marks | Set only by the login itself. Members can't fake them. |

The database enforces all of this, not only the website, so it holds even if someone bypasses the pages.

## Check after setup
- [ ] Google login lands on the profile page, with name and photo filled in from Google
- [ ] WhatsApp code arrives and logs you in
- [ ] Saving the profile shows your new priority score
- [ ] Swiping on Discover shows up on the admin page under ♥ Interest
- [ ] Auto-fill on the admin page approves the highest scores and waitlists the rest
- [ ] Logged out → "Request a seat" sends you to the login page
- [ ] **Verify** on the phone field (after Google login) sends a WhatsApp code. This uses Supabase's phone-change check; test it on the authorized staging number before rollout.
