# ADR 0003: Direct-to-Storage Signed Uploads & Daily Orphan Cleanup

**Status:** Accepted

## Context

Designers regularly upload high-resolution design mockups (up to 10 MB per frame and up to 30 frames per version). Proxying binary image uploads through Next.js API Routes on the Vercel Free Tier hits the ~4.5 MB serverless request body limit. Moreover, because `002_owner_read_only_rls.sql` blocks direct owner writes to `storage.objects`, browsers still need tightly scoped permission to upload frames solely to authorized version paths.

## Decision

1. **2-Step Direct Upload Flow (`src/lib/upload/upload-client.ts`):**
   - **Step 1 (`POST /api/projects/[id]/versions/upload-urls`):** Server verifies ownership, non-archived status, and declared file metadata (`<= 30` files, MIME `image/png | image/jpeg | image/webp`, `<= 10 MB`), generates `versionId` and per-frame `frameId` UUIDs, and issues signed Storage upload URLs scoped to `projects/{projectId}/versions/{versionId}/{frameId}.{ext}`. No DB rows are written yet.
   - **Direct Browser Upload:** The browser uploads images straight to Supabase Storage via `uploadToSignedUrl` (bypassing Vercel's 4.5 MB function payload ceiling).
   - **Step 2 (`POST /api/projects/[id]/versions`):** Once uploads complete, the server verifies object existence and byte size, inspects the first 16 bytes of each object to verify real PNG/JPEG/WebP _magic bytes_ (`sniffImageMime` in `src/lib/upload/design-upload.ts`) rather than trusting filename extensions, and atomically inserts `design_versions` + `design_frames` (rolling back uploaded objects and DB rows if anything fails or if duplicate `frameId`s are submitted).
2. **Orphan Upload Cleanup (`src/lib/upload/orphan-cleanup.ts` & `vercel.json`):**
   - If a designer closes the tab mid-upload or Step 2 aborts partially, files can remain in Storage without a matching `design_versions` row.
   - A daily Vercel Cron (`0 19 * * *` in `vercel.json`) calls `GET /api/cron/cleanup-uploads` authenticated with `Authorization: Bearer $CRON_SECRET` (`crypto.timingSafeEqual`, returning `503` if unset) to purge unreferenced version folders aged `>= 24 hours` in batches of 500 objects.

## Consequences

- **Positive:** Supports 10 MB x 30 frames on Vercel Free Tier without hitting body-size limits, keeps `storage.objects` locked down, and blocks disguised payloads (e.g. HTML/SVG renamed as `.png`).
- **Positive:** Protects Supabase Free Tier's 1 GB Storage quota from orphaned partial uploads.
- **Operational note:** `CRON_SECRET` must be set in Vercel Environment Variables so the cleanup job runs instead of returning `503`.
