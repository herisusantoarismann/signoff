-- SignOff Phase 2.2: Out of Scope Pin Tagging & Change Orders
-- Follows Invariant 2 (no anon writes; owners have read-only RLS SELECT)

CREATE TABLE IF NOT EXISTS public.change_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  pin_id uuid REFERENCES public.pins(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('extra_round', 'out_of_scope_pin')),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  amount_idr bigint NOT NULL CHECK (amount_idr >= 0),
  extra_rounds int NOT NULL DEFAULT 0 CHECK (extra_rounds >= 0),
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed', 'accepted', 'declined')),
  proposed_by_name text NOT NULL,
  accepted_by_name text,
  accepted_at timestamptz,
  declined_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'extra_round' AND pin_id IS NULL) OR (kind = 'out_of_scope_pin'))
);

CREATE INDEX IF NOT EXISTS idx_change_orders_project_id
  ON public.change_orders (project_id, created_at DESC);

ALTER TABLE public.change_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "change_orders_owner_select" ON public.change_orders;
CREATE POLICY "change_orders_owner_select" ON public.change_orders
  FOR SELECT TO authenticated
  USING (project_id IN (SELECT id FROM public.projects WHERE owner_id = auth.uid()));

-- Expand Digital Addendum Ledger activity action types for scope tags & change orders.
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
