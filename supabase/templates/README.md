# Supabase Email Templates (Bilingual Body, Clean English Subject)

Paste each file into **Supabase Dashboard → Authentication → Email Templates**:

| Template in Supabase | File | Recommended Subject |
|---|---|---|
| Confirm signup | `confirm-signup.html` | `Confirm your SignOff account` |
| Magic Link | `magic-link.html` | `Sign in to SignOff` |
| Reset Password | `reset-password.html` | `Reset your SignOff password` |
| Change Email Address | `change-email.html` | `Confirm your new email — SignOff` |

- **Subject line:** Uses concise, brand-clean English (natural for both Indonesian creative teams and international clients, without cluttered `ID / EN` slashes).
- **Email body:** Branches automatically via Go template syntax `{{ if eq .Data.locale "en" }} ... {{ else }} ... {{ end }}` using the `locale` stored in Supabase `user_metadata` during sign-up or Magic Link sign-in (`id` fallback by default).
- Templates use only `{{ .ConfirmationURL }}` (and `{{ .NewEmail }}` for change-email), compatible with the app's PKCE `/auth/callback` flow, with inline CSS styles and zero external images.
