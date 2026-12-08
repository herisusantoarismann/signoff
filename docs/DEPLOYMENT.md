# Deployment & Launch Checklist — SignOff

Everything that must be done **outside the code** before real clients use SignOff, in order.
Tick each box; the last section is the end-to-end test that proves it all works together.

---

## 1. Supabase project

- [ ] Create a project (free tier is fine). Region close to Indonesia: **Southeast Asia (Singapore)**.
- [ ] Run the migrations **in order** in _SQL Editor_ (or `supabase db push` with the CLI):
  1. `supabase/migrations/001_initial_schema.sql`: tables, `create_pin`, RLS, the `design-assets` bucket.
  2. `supabase/migrations/002_owner_read_only_rls.sql`: owners can only _read_ directly; all writes go through the API. **Skipping this leaves the forged-approval hole open.**
- [ ] Check _Storage → design-assets_ exists and is **private**.

## 2. Supabase Auth settings

_Authentication → URL Configuration_

- [ ] **Site URL**: your production URL, e.g. `https://signoff.example.com`.
- [ ] **Redirect URLs**: add
  - `https://<your-domain>/**`
  - `https://<your-vercel-project>.vercel.app/**` (preview deployments)
  - `http://localhost:3000/**` (local development)

  Without these, magic links and password-reset links point to localhost or get rejected.

_Authentication → Emails → SMTP Settings_

- [ ] **Connect your own SMTP.** Supabase's built-in sender is only for testing: it allows very few emails per hour, so sign-up confirmations and magic links stall as soon as a few people register. A free zero-domain option: **Gmail SMTP** (`smtp.gmail.com`, port `465`, user = your Gmail address, password = 16-char Google App Password; reuse the same credentials in `SMTP_USER` / `SMTP_PASS` if you also want email alert fallback for clients).
- [ ] Sender name `SignOff`, sender address matching your Gmail / custom SMTP address.

_Authentication → Email Templates_

- [ ] Paste the four bilingual templates (`EN` / `ID` body, clean English subjects) from `supabase/templates/` (subjects are listed in its README).

## 3. Vercel project

_Settings → Environment Variables_ (Production, and Preview if you use it):

| Variable                        | Value                                                                                                                                    |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`           | Final public URL, e.g. `https://signoff.id`. Canonical URLs, sitemap and OG links use it; without it they fall back to the Vercel domain |
| `NEXT_PUBLIC_SUPABASE_URL`      | Project URL (Supabase → Project Settings → API)                                                                                          |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon` / publishable key                                                                                                                 |
| `SUPABASE_SERVICE_ROLE_KEY`     | `service_role` key. **Server only, never `NEXT_PUBLIC_`**                                                                                |
| `GUEST_SESSION_SECRET`          | random, at least 32 characters                                                                                                           |
| `IP_HASH_SECRET`                | random                                                                                                                                   |
| `CRON_SECRET`                   | random; Vercel sends it to the daily cleanup job                                                                                         |

Generate a random secret in PowerShell:

```powershell
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 48 | ForEach-Object { [char]$_ })
```

- [ ] After setting variables, **redeploy** (variables only apply to new deployments).
- [ ] Open `/robots.txt` and `/sitemap.xml` on production: the URLs must use your real domain, not `localhost` or `*.vercel.app`.
- [ ] Check that `curl -I https://<domain>/dashboard` returns `X-Robots-Tag: noindex, nofollow`.
- [ ] _Settings → Cron Jobs_: `/api/cron/cleanup-uploads` appears (from `vercel.json`, daily 19:00 UTC = 02:00 WIB).

## 4. Errors & monitoring

- Every uncaught server error is logged as one JSON line with `"event":"signoff_server_error"` (see `src/instrumentation.ts`). In Vercel → _Logs_, filter by that text. No request bodies, cookies, tokens or real paths are logged.
- Optional: add Sentry later inside `onRequestError` in `src/instrumentation.ts`; no other code needs to change.

## 5. End-to-end smoke test (do this once after every fresh setup)

Use two browsers (or one normal + one private window): **A = designer**, **B = client**.

1. [ ] A: open `/login` → _Daftar_ → confirmation email arrives (matching the active UI language) → link opens the app signed in.
2. [ ] A: _Proyek baru_ with a 4-digit passcode → upload a version with 2 images, one of them > 5 MB (proves the direct-to-Storage upload; the old path failed above ~4.5 MB on Vercel).
3. [ ] A: _Bagikan_ → copy the review link.
4. [ ] B: open the link → wrong passcode shows "Sisa percobaan" → correct passcode + name → review room.
5. [ ] B: drop 2 pins (one point, one area) → they are drafts → _Kirim (2)_.
6. [ ] A: the 2 pins appear **without refreshing** (Realtime), badge counts update.
7. [ ] A: set one pin _Dikerjakan_, reply to the other. B sees both live.
8. [ ] A: upload v2 → B gets the "Versi baru v2" banner.
9. [ ] B: _Approve v2_ → retype name → the ink ACC seal appears for both; _Salin bukti ACC ke WA_ works.
10. [ ] A: _Bagikan_ → _Buat link baru_ → B's old tab can no longer post (shows the inactive-link screen on refresh).
11. [ ] A: delete the project (type its title) → Supabase _Storage → design-assets_ no longer contains its folder.
12. [ ] Magic link and _Lupa password_ emails both arrive and land on the right page.

If any step fails, note the step number and the time; the matching `signoff_server_error` line in Vercel Logs will show which route failed.
