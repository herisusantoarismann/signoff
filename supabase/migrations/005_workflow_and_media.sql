-- SignOff Workflow & Multi-Format Media: PDF Proofing, Concept Vote Mode, Chrome Extension, Push/Email Notifications,
-- Video Timecode Pinning, Voice-Note Comments & Developer Task Integrations.
-- Preserves Invariant 2 (no anon/public writes; owner RLS policies are strictly FOR SELECT TO authenticated).

-- 3.2 A/B Concept Vote Mode
ALTER TABLE public.design_versions
  ADD COLUMN IF NOT EXISTS version_mode text NOT NULL DEFAULT 'standard'
    CHECK (version_mode IN ('standard', 'concept_vote')),
  ADD COLUMN IF NOT EXISTS winning_frame_id uuid REFERENCES public.design_frames(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.concept_votes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version_id uuid NOT NULL REFERENCES public.design_versions(id) ON DELETE CASCADE,
  frame_id uuid NOT NULL REFERENCES public.design_frames(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  voter_key text NOT NULL CHECK (length(trim(voter_key)) BETWEEN 1 AND 120),
  voter_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (version_id, voter_key)
);

CREATE INDEX IF NOT EXISTS idx_concept_votes_version ON public.concept_votes (version_id, frame_id);

ALTER TABLE public.concept_votes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "concept_votes_owner_select" ON public.concept_votes;
CREATE POLICY "concept_votes_owner_select" ON public.concept_votes
  FOR SELECT TO authenticated
  USING (project_id IN (SELECT id FROM public.projects WHERE owner_id = auth.uid()));

-- 3.3 Chrome Extension Personal Capture Tokens
CREATE TABLE IF NOT EXISTS public.owner_api_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (length(trim(label)) BETWEEN 1 AND 60),
  token_hash text UNIQUE NOT NULL,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_owner_api_tokens_owner ON public.owner_api_tokens (owner_id, revoked_at);

ALTER TABLE public.owner_api_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_api_tokens_owner_select" ON public.owner_api_tokens;
CREATE POLICY "owner_api_tokens_owner_select" ON public.owner_api_tokens
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid());

-- 3.4 Two-Way Web Push Subscriptions, Email Subscribers & Anti-Spam Dispatch Queue
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES public.projects(id) ON DELETE CASCADE,
  owner_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  guest_session_id uuid,
  endpoint text UNIQUE NOT NULL,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent_short text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (owner_id IS NOT NULL OR (project_id IS NOT NULL AND guest_session_id IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_owner ON public.push_subscriptions (owner_id);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_project ON public.push_subscriptions (project_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_subscriptions_owner_select" ON public.push_subscriptions;
CREATE POLICY "push_subscriptions_owner_select" ON public.push_subscriptions
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid());

CREATE TABLE IF NOT EXISTS public.project_notification_subscribers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  guest_session_id uuid,
  email text NOT NULL CHECK (length(trim(email)) BETWEEN 3 AND 254),
  notify_mode text NOT NULL DEFAULT 'instant' CHECK (notify_mode IN ('instant', 'digest')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, email)
);

ALTER TABLE public.project_notification_subscribers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "project_notification_subscribers_owner_select" ON public.project_notification_subscribers;
CREATE POLICY "project_notification_subscribers_owner_select" ON public.project_notification_subscribers
  FOR SELECT TO authenticated
  USING (project_id IN (SELECT id FROM public.projects WHERE owner_id = auth.uid()));

CREATE TABLE IF NOT EXISTS public.notification_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  recipient_kind text NOT NULL CHECK (recipient_kind IN ('owner', 'client')),
  event_type text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  target_url text NOT NULL,
  scheduled_for timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notification_jobs_pending
  ON public.notification_jobs (sent_at, scheduled_for)
  WHERE sent_at IS NULL;

ALTER TABLE public.notification_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notification_jobs_owner_select" ON public.notification_jobs;
CREATE POLICY "notification_jobs_owner_select" ON public.notification_jobs
  FOR SELECT TO authenticated
  USING (project_id IN (SELECT id FROM public.projects WHERE owner_id = auth.uid()));

-- 3.5 HTML5 Video Timecode Pinning
ALTER TABLE public.pins
  ADD COLUMN IF NOT EXISTS timestamp_ms int CHECK (timestamp_ms IS NULL OR timestamp_ms >= 0);

DROP FUNCTION IF EXISTS public.create_pin(
  uuid, text, text, double precision, double precision, double precision, double precision,
  jsonb, text, text, uuid, timestamptz, text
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
  p_timestamp_ms int DEFAULT NULL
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
BEGIN
  SELECT df.project_id INTO v_project_id
  FROM public.design_frames df
  WHERE df.id = p_frame_id
  FOR UPDATE;

  IF v_project_id IS NULL THEN
    RAISE EXCEPTION 'FRAME_NOT_FOUND';
  END IF;

  SELECT COALESCE(MAX(p.pin_number), 0) + 1 INTO v_next_number
  FROM public.pins p
  WHERE p.frame_id = p_frame_id;

  INSERT INTO public.pins (
    frame_id, project_id, pin_number, kind, category,
    x_norm, y_norm, w_norm, h_norm, timestamp_ms,
    client_meta, author_name, author_role, author_session_id, submitted_at
  )
  VALUES (
    p_frame_id, v_project_id, v_next_number, p_kind, p_category,
    p_x_norm, p_y_norm, p_w_norm, p_h_norm, p_timestamp_ms,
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
  jsonb, text, text, uuid, timestamptz, text, int
) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_pin(
  uuid, text, text, double precision, double precision, double precision, double precision,
  jsonb, text, text, uuid, timestamptz, text, int
) TO service_role;

-- 3.6 Voice-Note Comments
ALTER TABLE public.pin_comments
  ADD COLUMN IF NOT EXISTS attachment_path text,
  ADD COLUMN IF NOT EXISTS attachment_kind text
    CHECK (attachment_kind IS NULL OR attachment_kind = 'audio');

-- 3.7 Encrypted Developer Task Integrations (GitHub / Linear / Trello)
CREATE TABLE IF NOT EXISTS public.owner_integrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('github', 'linear', 'trello')),
  encrypted_config text NOT NULL,
  target_label text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, provider)
);

ALTER TABLE public.owner_integrations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "owner_integrations_owner_select" ON public.owner_integrations;
CREATE POLICY "owner_integrations_owner_select" ON public.owner_integrations
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid());

-- Expand project_activity CHECK constraint for workflow and media events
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
      'share_token_rotated',
      'project_archived',
      'project_unarchived'
    )
  );

-- Expand design-assets Storage bucket MIME types for Video & Voice Notes
UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'image/png',
  'image/jpeg',
  'image/webp',
  'video/mp4',
  'video/webm',
  'audio/webm',
  'audio/ogg',
  'audio/mp4'
]
WHERE id = 'design-assets';
