# Temporary manual merchant UPI – release workflow
Cashfree/Razorpay online checkout is paused. Existing historical gateway transactions, captures, refunds and audit records remain. Do not delete, fake or relabel an old live/test gateway payment. An unresolved created/paid gateway row blocks a second payment; reconcile it through the provider first.

## Guest experience
1. Request a seat at no cost; check Your Plans. Free events are confirmed immediately after approval.
2. For a paid event, admin or assigned host approves the request; capacity remains held but there is no entry pass.
3. Admin sends official merchant QR with exact amount, booking number and deadline via WhatsApp or verified email. Opening a draft does not send it. Attach the actual merchant QR in the messaging app; never use a personal or unknown recipient.
4. Guest pays once. No UTR field, no proof upload. An optional "I've paid" tap is only a report; if they do not tap it, admin may still match credit and confirm.
5. Admin verifies the actual merchant statement, payer/amount/reference, and records the unique bank reference. The paid state and existing pass gate change in one DB transaction. Existing confirmed-booking notification/email hooks run as before; delivery depends on configured transport.
6. If unmatched or cutoff passed, do not ask the guest to pay again; reconcile manually with support. A screenshot alone is not evidence of received funds.

## Admin / host
- Assigned host may approve or decline seat requests; admin does financial verification. Host view distinguishes held and confirmed seats.
- Admin → Seat requests → Awaiting payment → Payment. On new approval a quote is created automatically; old approvals may show Prepare payment message. Use Open WhatsApp or Open email draft; attach QR and tap Send yourself. Optionally mark shared (not delivery tracking).
- Match transfer by booking and bank reference; do not confirm if multiple identical amounts are ambiguous. Enter bank reference **as admin**, check exact credit, and verify. Duplicate reference is refused.
- Manual refunds: organiser/host cancellation flags verified UPI receipts for review. Return funds through the merchant bank manually, then record the completed refund with actual reference. No automated UPI payout is made by this feature. A late/unmatched or duplicate transfer with no verified receipt requires support reconciliation before payment/refund status is changed.

## Release safeguards
- Apply migration `20261223140000_manual_seat_payment_workflow.sql` in **isolated staging only** after reviewing its exact SQL. It changes future paid event modes to WhatsApp, disables new online checkout and legacy staging QR RPC, adds private quote/receipt status and manual refund tracking, and preserves existing historical payment records.
- No actual QR, payment credentials, member personal data or real bank transaction are in this patch. Use synthetic actors/references for tests. Do not send real WhatsApp/email messages in CI.
- Run isolated DB test and desktop/mobile member/admin browser tests in the staging CI workflow. Separate live staging deployment and staging database migration require staging-specific credentials; never send them in chat or commit them.
- Production activation requires approved staging acceptance, production SQL review, official merchant account/QR verification and merchant cancellation/refund reconciliation process. The separate checkout pause migration has already been executed before this UI rollout; keep it in migration history. Do not run the full migration twice. Deploy updated booking email function separately only with the correct environment configuration. Do not claim that an email or WhatsApp was sent merely because a draft opened.
