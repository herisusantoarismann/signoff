-- SignOff Phase 2.3–2.7: Collaboration, Client Fix Confirmation, Analytics View & Bilingual Locale
-- Preserves Invariant 2 (no anon/public writes; owner RLS policies are SELECT-only)

-- 2.3 Designated Final Approver & 2.7 Per-Project Client Locale
ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS final_approver_name text
    CHECK (final_approver_name IS NULL OR length(trim(final_approver_name)) BETWEEN 1 AND 80),
  ADD COLUMN IF NOT EXISTS locale text NOT NULL DEFAULT 'id'
    CHECK (locale IN ('id', 'en'));

-- 2.3 Pin Upvote (+1) Ledger
CREATE TABLE IF NOT EXISTS public.pin_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pin_id uuid NOT NULL REFERENCES public.pins(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  voter_key text NOT NULL CHECK (length(trim(voter_key)) BETWEEN 1 AND 120),
  voter_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pin_id, voter_key)
);

CREATE INDEX IF NOT EXISTS idx_pin_votes_project_pin ON public.pin_votes (project_id, pin_id);

ALTER TABLE public.pin_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "pin_votes_owner_select" ON public.pin_votes;
CREATE POLICY "pin_votes_owner_select" ON public.pin_votes
  FOR SELECT TO authenticated
  USING (project_id IN (SELECT id FROM public.projects WHERE owner_id = auth.uid()));

-- 2.4 Client Fix Confirmation on resolved pins
ALTER TABLE public.pins
  ADD COLUMN IF NOT EXISTS client_verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS client_verified_by_name text;

-- Expand project_activity CHECK constraint for fix_confirmed & fix_rejected
ALTER TABLE public.project_activity
  DROP CONSTRAINT IF EXISTS project_activity_action_type_check;

ALTER TABLE public.project_activity
  ADD CONSTRAINT project_activity_action_type_check CHECK (
    action_type IN (
      'version_uploaded',
      'pin_created',
      'feedback_submitted',
      'pin_status_changed',
      'pin_scope_changed',
      'pin_resolved',
      'fix_confirmed',
      'fix_rejected',
      'pin_deleted',
      'comment_added',
      'comment_deleted',
      'changes_requested',
      'version_approved',
      'change_order_proposed',
      'change_order_accepted',
      'change_order_declined',
      'share_token_rotated',
      'project_archived',
      'project_unarchived'
    )
  );

-- 2.5 Freelancer Business Analytics View (security_invoker preserves owner SELECT RLS)
CREATE OR REPLACE VIEW public.owner_project_analytics
WITH (security_invoker = true) AS
SELECT
  p.id AS project_id,
  p.owner_id,
  p.title,
  p.created_at,
  COALESCE(MAX(dv.round_number), 0) AS max_round_number,
  MIN(dv.created_at) AS first_version_at,
  MAX(dv.approved_at) AS approved_at,
  COUNT(DISTINCT pin.id) FILTER (WHERE pin.submitted_at IS NOT NULL) AS submitted_pin_count,
  COUNT(DISTINCT pin.id) FILTER (
    WHERE pin.submitted_at IS NOT NULL AND pin.scope_status = 'out_of_scope'
  ) AS out_of_scope_pin_count
FROM public.projects p
LEFT JOIN public.design_versions dv ON dv.project_id = p.id
LEFT JOIN public.pins pin ON pin.project_id = p.id
GROUP BY p.id;
