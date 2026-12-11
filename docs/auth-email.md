# Auth email through Resend

Dec 7, 2026. Supabase's built-in mail service is for trying things out: it is
rate-limited to a few messages an hour and its delivery is best-effort. Every
sign-up with an email and password now waits for a confirmation link, so the
link has to arrive. This is the setup that makes that dependable, on a free
tier.

Provider: **Resend** — free plan is 3,000 emails a month, 100 a day, no card,
with up to 3 verified domains. It is used here only as Supabase Auth's SMTP
relay; the app never calls it for auth, so this path needs no API key, package
or edge function. Support replies are a different path: `admin-actions` reads
`RESEND_API_KEY` and `resend-webhook` reads `RESEND_WEBHOOK_SECRET` (see
`docs/admin-dashboard.md`).

## 1. A domain that can send

Resend will not send from a domain it can't prove is yours, and the sender
address must sit on that domain. Without one, `onboarding@resend.dev` only
delivers to the address on your own Resend account — useful for one test, not
for real households.

Use a subdomain for auth mail (`mail.veldruneapp.com`, `auth.veldruneapp.com`)
rather than the root: it keeps the sending reputation apart from ordinary
mail, which is Supabase's own advice. Add it in Resend → Domains and paste the
SPF and DKIM records into the DNS host. Verification usually clears in 5–10
minutes and must read **Verified** before anything else works.

## 2. An API key

Resend → API Keys → Create API key, sending access only, scoped to that
domain. The value is shown once and starts `re_`. That key is the SMTP
password; it is not the account password.

## 3. Supabase custom SMTP

Supabase dashboard → **Authentication → Emails → SMTP Settings**, turn on
**Enable custom SMTP**:

| Field | Value |
| --- | --- |
| Sender email | `no-reply@mail.veldruneapp.com` (on the verified domain) |
| Sender name | `Veldrune` |
| Host | `smtp.resend.com` |
| Port | `465` (implicit TLS; `587` STARTTLS if a network blocks 465) |
| Username | `resend` — the literal word, the same for every account |
| Password | the `re_…` API key |

Save, then raise **Authentication → Rate Limits → Emails per hour**: custom
SMTP starts at 30 an hour, which is plenty for one household and too few for a
busy evening of sign-ups.

Nothing here lives in the repository: the hosted project's auth settings are
the dashboard's, and `npx supabase config push` would also overwrite the
project's Site URL with the local one in `supabase/config.toml`.

`supabase/config.toml` does carry a ready `[auth.email.smtp]` block for the
local stack (host, port 465, user `resend`, the password from
`env(SUPABASE_AUTH_SMTP_PASS)`). To try the real sender locally, put
`SUPABASE_AUTH_SMTP_PASS=re_…` in `supabase/.env` (gitignored), set
`admin_email` to the address on the verified domain, and set `enabled = true`.
It stays `false` for everyone else, so a fresh clone keeps using the local
mail catcher.

## 4. The links have to point at Veldrune

Authentication → URL Configuration: **Site URL** is the deployed app, and the
**Redirect URLs** list includes it. `signUpWithEmail` and `resendConfirmation`
in `src/lib/auth.ts` send people back to `/app` once the link is opened; a
redirect that isn't on the allowlist is ignored, and the link lands on the
Site URL instead.

Confirmation itself is **Authentication → Sign In / Providers → Email →
Confirm email**, which must be on (the app also holds an unconfirmed session at
`VerifyEmailPage`, so a project with it off still can't open a household).

## 5. Check it

1. Sign up at `/sign-up` with an address you can open.
2. The page should say "Check your email".
3. The message arrives from `Veldrune <no-reply@…>` within a minute; open the
   link, which lands on `/app` already signed in.
4. Sign up again with the same address and press **Send the link again** on the
   sign-in page after the "Email not confirmed" answer, to prove the resend
   path.
5. If nothing arrives: Resend → Logs says whether it was accepted, and
   Supabase → Logs → Auth says whether it was attempted. A rejected sender is
   almost always an address off the verified domain.

## Until the domain is verified

A Gmail (or any free mailbox) address is a **recipient**, never a sender: no one
can verify `gmail.com`, and Gmail publishes a DMARC policy that rejects mail
forged as `@gmail.com` sent through anyone else's relay (`p=quarantine`), so a
relay that tries it lands in spam or is refused. The owner's own address
(`philiprmcdavid@gmail.com`) is therefore the address confirmations are sent
**to**. It is already the value of `VITE_CONTACT_EMAIL` (set in Vercel and
`.env.local`), which is what the Privacy and Terms pages show.

Two honest options while `veldruneapp.com` waits for **Verified**, both free:

1. **Resend's test sender**, `onboarding@resend.dev`. Keep it as the sender and
   mail reaches only the address on the Resend account — enough to prove the
   whole sign-up → confirm → `/app` path once, nothing more.
2. **Supabase's built-in mail**, which is still on and still works: about two
   messages an hour, best-effort delivery, no domain needed. For one household
   with a handful of sign-ups that is genuinely enough, so it is the sane
   default until the domain is verified.

The project's mail domain is already chosen: `veldruneapp.com`, the domain
behind the support sender (`admin@veldruneapp.com`). What is left is proving it
in Resend — add its SPF and DKIM records at the DNS host and wait for
**Verified** (section 1) — then set the sender on it
(`no-reply@mail.veldruneapp.com`) and switch to Resend's SMTP above. That also
gives Google app verification the owned domain it needs later, and verifying a
domain costs nothing, so it does not touch the owner's rule of no paid service
until the app earns.
