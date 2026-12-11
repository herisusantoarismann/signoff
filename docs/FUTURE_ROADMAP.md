# Feature Architecture Overview — SignOff

All core and extended capabilities are implemented cleanly on top of the `$0 / Free-Tier` architecture and documented in [docs/ARCHITECTURE.md](ARCHITECTURE.md), [docs/DATABASE_SCHEMA.md](DATABASE_SCHEMA.md), and [CHANGELOG.md](../CHANGELOG.md).

## Capabilities Summary

- **Visual Review & Approval Control:** Pin/Area annotations (`[0.0, 1.0]` normalized), client draft batching, Change Orders, contract revision quota guard, Before/After slider + pixel diff, Kanban board, Printable ACC Certificate, and bilingual ID/EN support with Edge detection & localized SEO (`001`–`004`).
- **Workflow Automation & Multi-Format Media (`005_workflow_and_media.sql`):**
  - Client-side multi-page PDF rasterization (`pdfjs-dist`), A/B Concept Vote mode, Chrome Extension full-page capture & console telemetry, two-way Web Push (VAPID) + Gmail SMTP email notifications, HTML5 video timecode pinning, voice-note comments, and AES-256-GCM encrypted GitHub/Linear/Trello + CSV/Markdown task export.
- **Agency Scale & Zero-Escrow Payments (`006_agency_scale_and_payments.sql`):**
  - Studio Team roles (`Owner`, `Designer`, `Reviewer`) + `internal_team` private notes, Custom White-Label branding (`brand_logo_path`, accent hex color, custom domain), persistent Client Portal (`/c/[clientToken]`), and Two-Track Zero-Escrow Payments (BYO Gateway + cryptographic webhooks & Manual Bank/E-Wallet/QRIS + proof screenshot upload).
