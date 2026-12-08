# Future Roadmap — SignOff (Phase 4)

This document captures upcoming **Phase 4** features and how to implement them cleanly on top of the codebase **while staying $0 / Free-Tier friendly**. Completed MVP, Phase 2, and Phase 3 workflow/media releases are tracked in [docs/ARCHITECTURE.md](ARCHITECTURE.md), [docs/DATABASE_SCHEMA.md](DATABASE_SCHEMA.md), and [CHANGELOG.md](../CHANGELOG.md).

---

## Phase 4 — Agency Scale & Monetization

- **Team Workspaces & Roles (`Owner`, `Designer`, `Reviewer`)** + **`Internal-Only` Private Notes** (inspired by Pastel, using `pins.visibility = 'internal_team'`).
- **Custom White-Label Branding:** Custom logo, accent color, and custom domain for `/r/[token]`.
- **Client Portal:** One persistent link per client (e.g. `/c/[clientToken]`) listing all of that client's projects, approval history, and Change Orders, so SignOff becomes the freelancer's client "office" instead of one-off links. Requires a `clients` table and `projects.client_id` (additive).
- **Two-Track Zero-Escrow Payments (Upon Change Order or Final Sign-Off Approval):**
  SignOff never holds client funds (avoiding PJP/escrow licensing and PT/CV requirements for personal projects); money goes straight from client to freelancer via two selectable tracks:
  1. **Track 1 — Automated (_BYO Gateway + Webhook_):** Freelancer stores encrypted API/webhook credentials for their own Midtrans (including Personal/Individu accounts), Xendit, Mayar, or Stripe account. SignOff generates payment links via their account API and listens to cryptographically verified **webhooks** (`settlement` / `paid`) to auto-mark items `paid` and notify both parties in real time.
  2. **Track 2 — Manual (_Bank Transfer, E-Wallet, QRIS + Proof Upload_):** Freelancer configures bank account details, e-wallet numbers, or a static QRIS image. After paying, the client selects the payment option and uploads a **transfer receipt screenshot** via SignOff's existing direct-to-Storage signed upload + magic-byte validation flow (`design-assets`), triggering a `payment_proof_submitted` activity event and instant **Push/Email notification** so the freelancer can verify and click **"Konfirmasi Lunas"** (`paid`) or reject with a reason.
