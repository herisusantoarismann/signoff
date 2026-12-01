# Supabase email templates (Bahasa Indonesia)

Paste each file into **Supabase Dashboard → Authentication → Email Templates**:

| Template in Supabase | File | Subject |
|---|---|---|
| Confirm signup | `confirm-signup.html` | `Konfirmasi akun SignOff kamu` |
| Magic Link | `magic-link.html` | `Link masuk SignOff` |
| Reset Password | `reset-password.html` | `Atur ulang password SignOff` |
| Change Email Address | `change-email.html` | `Konfirmasi email baru SignOff` |

They use only `{{ .ConfirmationURL }}` (and `{{ .NewEmail }}` for change-email), which works with the
PKCE flow the app uses (`/auth/callback`). Styles are inline because most email clients drop `<style>`.
Images are not used, so nothing breaks when a client blocks remote images.
