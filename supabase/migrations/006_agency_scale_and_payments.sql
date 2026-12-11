-- SignOff Agency Scale & Monetization
-- 4.1 Team Workspaces & Roles + Internal-Only Notes
-- 4.2 Custom White-Label Branding
-- 4.3 Client Portal (/c/[clientToken])
-- 4.4 Two-Track Zero-Escrow Payments (BYO Gateway + Webhook & Manual Proof Upload)
-- Preserves Invariant 2 (strictly FOR SELECT TO authenticated owner RLS; zero anon/public write policies).

-- =====================================================================
-- 4.1 Team Workspaces & Roles ('owner', 'designer', 'reviewer')
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.team_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  studio_owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  member_email text NOT NULL CHECK (length(trim(member_email)) BETWEEN 3 AND 254),
  member_name text,
  role text NOT NULL CHECK (role IN ('owner', 'designer', 'reviewer')),
  invite_token text UNIQUE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'revoked')),
  accepted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (studio_owner_id, member_email)
);

CREATE INDEX IF NOT EXISTS idx_team_members_owner ON public.team_members (studio_owner_id, status);
CREATE INDEX IF NOT EXISTS idx_team_members_user ON public.team_members (member_user_id) WHERE member_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_team_members_email ON public.team_members (member_email);

ALTER TABLE public.team_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "team_members_owner_select" ON public.team_members;
CREATE POLICY "team_members_owner_select" ON public.team_members
  FOR SELECT TO authenticated
  USING (studio_owner_id = auth.uid() OR member_user_id = auth.uid());

-- Upgrade create_pin RPC to 15 arguments with optional p_visibility ('public' | 'internal_team')
DROP FUNCTION IF EXISTS public.create_pin(
  uuid, text, text, double precision, double precision, double precision, double precision,
  jsonb, text, text, uuid, timestamptz, text, int
);

CREATE OR REPLACE FUNCTION public.create_pin(
  p_frame_id uuid,
  p_kind text,
  p_category text,
  p_x_norm double precision,
  p_y_norm double precision,
  p_w_norm double precision,
  p_h_norm double precision,
  p_client_meta jsonb,
  p_author_name text,
  p_author_role text,
  p_author_session_id uuid,
  p_submitted_at timestamptz,
  p_body text,
  p_timestamp_ms int DEFAULT NULL,
  p_visibility text DEFAULT 'public'
)
RETURNS TABLE (pin_id uuid, pin_number int, comment_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_project_id uuid;
  v_next_number int;
  v_pin_id uuid;
  v_comment_id uuid;
  v_visibility text;
BEGIN
  SELECT df.project_id INTO v_project_id
  FROM public.design_frames df
  WHERE df.id = p_frame_id
  FOR UPDATE;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'FRAME_NOT_FOUND';
  END IF;

  v_visibility := CASE
    WHEN p_visibility = 'internal_team' THEN 'internal_team'
    ELSE 'public'
  END;

  SELECT COALESCE(MAX(p.pin_number), 0) + 1 INTO v_next_number
  FROM public.pins p
  WHERE p.frame_id = p_frame_id;

  INSERT INTO public.pins (
    frame_id, project_id, pin_number, kind, category,
    x_norm, y_norm, w_norm, h_norm, timestamp_ms, visibility,
    client_meta, author_name, author_role, author_session_id, submitted_at
  )
  VALUES (
    p_frame_id, v_project_id, v_next_number, p_kind, p_category,
    p_x_norm, p_y_norm, p_w_norm, p_h_norm, p_timestamp_ms, v_visibility,
    p_client_meta, p_author_name, p_author_role, p_author_session_id, p_submitted_at
  )
  RETURNING id INTO v_pin_id;

  INSERT INTO public.pin_comments (
    pin_id, project_id, author_name, author_role, author_session_id, body
  )
  VALUES (
    v_pin_id, v_project_id, p_author_name, p_author_role, p_author_session_id, p_body
  )
  RETURNING id INTO v_comment_id;

  RETURN QUERY SELECT v_pin_id, v_next_number, v_comment_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_pin(
  uuid, text, text, double precision, double precision, double precision, double precision,
  jsonb, text, text, uuid, timestamptz, text, int, text
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_pin(
  uuid, text, text, double precision, double precision, double precision, double precision,
  jsonb, text, text, uuid, timestamptz, text, int, text
) TO service_role;

-- =====================================================================
-- 4.2 Custom White-Label Branding
-- =====================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS brand_logo_path text,
  ADD COLUMN IF NOT EXISTS brand_accent_color text
    CHECK (brand_accent_color IS NULL OR brand_accent_color ~ '^#[0-9A-Fa-f]{6}$'),
  ADD COLUMN IF NOT EXISTS custom_domain text,
  ADD COLUMN IF NOT EXISTS hide_signoff_badge boolean NOT NULL DEFAULT false;

-- =====================================================================
-- 4.3 Client Portal (/c/[clientToken])
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  company text,
  email text,
  portal_token text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clients_owner ON public.clients (owner_id, created_at DESC);

ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "clients_owner_select" ON public.clients;
CREATE POLICY "clients_owner_select" ON public.clients
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid());

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_projects_client ON public.projects (client_id) WHERE client_id IS NOT NULL;

-- =====================================================================
-- 4.4 Two-Track Zero-Escrow Payments
-- =====================================================================
CREATE TABLE IF NOT EXISTS public.owner_payment_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  track text NOT NULL CHECK (track IN ('gateway', 'manual')),
  provider text NOT NULL CHECK (
    provider IN ('midtrans', 'xendit', 'mayar', 'stripe', 'bank_transfer', 'ewallet', 'qris')
  ),
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 80),
  account_details jsonb NOT NULL DEFAULT '{}'::jsonb,
  encrypted_credentials text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_owner_payment_configs_owner ON public.owner_payment_configs (owner_id, is_active);

ALTER TABLE public.owner_payment_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_payment_configs_owner_select" ON public.owner_payment_configs;
CREATE POLICY "owner_payment_configs_owner_select" ON public.owner_payment_configs
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.payment_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  change_order_id uuid REFERENCES public.change_orders(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
  amount_idr bigint NOT NULL CHECK (amount_idr > 0),
  status text NOT NULL DEFAULT 'unpaid'
    CHECK (status IN ('unpaid', 'pending_proof', 'paid', 'rejected')),
  payment_track text CHECK (payment_track IS NULL OR payment_track IN ('gateway', 'manual')),
  gateway_provider text,
  gateway_reference text UNIQUE,
  payment_url text,
  selected_method_label text,
  proof_path text,
  proof_note text,
  rejection_reason text,
  submitted_by_name text,
  submitted_at timestamptz,
  paid_at timestamptz,
  verified_by_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_invoices_project ON public.payment_invoices (project_id, created_at DESC);

ALTER TABLE public.payment_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "payment_invoices_owner_select" ON public.payment_invoices;
CREATE POLICY "payment_invoices_owner_select" ON public.payment_invoices
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid());

-- Expand project_activity CHECK constraint for team and payment events
ALTER TABLE public.project_activity
  DROP CONSTRAINT IF EXISTS project_activity_action_type_check;

ALTER TABLE public.project_activity
  ADD CONSTRAINT project_activity_action_type_check CHECK (
    action_type IN (
      'version_uploaded',
      'extension_captured',
      'concept_voted',
      'concept_winner_selected',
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
      'tasks_exported',
      'team_member_added',
      'team_member_removed',
      'invoice_created',
      'payment_link_generated',
      'payment_proof_submitted',
      'payment_confirmed',
      'payment_rejected',
      'share_token_rotated',
      'project_archived',
      'project_unarchived'
    )
  );
