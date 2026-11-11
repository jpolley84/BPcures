# Buyer automation, Claudette onboarding (branch `buyer-automation`)

Joel, 2026-11-11: "i need the whole buyer automation built ... emails we send out to buyers of 17, 297, 1997, 7500, 21000 ... especially the paid in full emails that include the plus one mention ... make sure the emails that go out when they buy include [the deliverables] ... some command that will generate their coaching agreement AND follow up if they haven't signed it. These emails should be from our assistant Claudette."

## Design (simple version)

One module owns every buyer tier: `api/_buyer-onboarding.js`.
- A **tier map** (`kit17`, `cuff297`, `sprint1997`, `activated2000`, `accelerator7500`, `healcation21000`): name, what they own, the links, the agreement tier, whether paid-in-full unlocks the plus one.
- `enrollBuyer(...)` writes one KV record `onboard:<email>` and sends Claudette's Day 0 email with the coaching agreement attached and a personal **sign link**.
- A **sign page** `bpquiz.com/api/agreement-sign?t=<token>` shows the agreement summary, takes a typed name (and the plus one's name, email, phone on paid-in-full), records `agreementSignedAt`, and emails the signed copy to the buyer and Joel.
- A **daily cron** `api/onboarding-cron.js` sends the scheduled Claudette follow-ups (day 1 download check for the kit; days 2, 5, 10 "your agreement is waiting" nudges; day 14 escalation to Joel) and stops the moment the record shows a signature.
- A **manual enroll** endpoint `api/onboard-enroll.js` (CRON_SECRET) for hand-sold deals: Healcation $21,000, Stephanie's Activated plan, plus ones.

Joel's existing welcome emails stay (his voice, his content). The agreement attachment moves to Claudette so it leaves in exactly one email, and Joel's welcomes say "Claudette is sending your agreement and sign link separately."

## Phases
1. Study (done): webhook branches, deposit-confirmed, agreement generator, roster, crons, memory rulings.
2. Build the shared sender + tier map + pure renderers; render every tier to HTML/text files for Joel.
3. Sign page + cron + manual enroll; KV contract; unit render test.
4. Wire into `triangle-webhook.js` (kit, all-in, cuff), `deposit-confirmed.js`; add the cron to `vercel.json`.
5. Present all email texts to Joel. Deploy only on his go (Vercel CLI from this tree).

## KV contract
- `onboard:<email>` = { email, first, last, phone, tier, paidInFull, amountCents, source, enrolledAt, steps: { <key>: isoSentAt }, agreementTier, agreementSentAt, agreementSignedAt, signedName, plusOne: { name, email, phone }, escalatedAt }
- `onboard:index` = SET of emails (the cron scans it)
- `bwbp:allin:<email>` also gets `agreementSentAt` / `agreementSignedAt` (scripts/agreement-audit.mjs reads them)
