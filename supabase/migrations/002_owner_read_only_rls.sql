-- 002: Owners may READ their data directly, but every write goes through the Next.js API
-- (service_role admin client), where the permission matrix and policy guards run.
--
-- Why: with FOR ALL policies an owner could use their own JWT + the anon key to write
-- straight to Postgres/Storage and forge the sign-off record (e.g. set
-- approval_method = 'client_link', create pins as author_role = 'client', edit a client's
-- comment, or swap an approved image). The app never writes through the user client,
-- so read-only owner policies change no app behaviour.

-- profiles
DROP POLICY IF EXISTS "profiles_owner_all" ON public.profiles;
CREATE POLICY "profiles_owner_select" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id);

-- projects
DROP POLICY IF EXISTS "projects_owner_all" ON public.projects;
CREATE POLICY "projects_owner_select" ON public.projects
  FOR SELECT TO authenticated
  USING (auth.uid() = owner_id);

-- child tables (scoped by denormalized project_id)
DROP POLICY IF EXISTS "design_versions_owner_all" ON public.design_versions;
CREATE POLICY "design_versions_owner_select" ON public.design_versions
  FOR SELECT TO authenticated
  USING (project_id IN (SELECT id FROM public.projects WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS "design_frames_owner_all" ON public.design_frames;
CREATE POLICY "design_frames_owner_select" ON public.design_frames
  FOR SELECT TO authenticated
  USING (project_id IN (SELECT id FROM public.projects WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS "pins_owner_all" ON public.pins;
CREATE POLICY "pins_owner_select" ON public.pins
  FOR SELECT TO authenticated
  USING (project_id IN (SELECT id FROM public.projects WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS "pin_comments_owner_all" ON public.pin_comments;
CREATE POLICY "pin_comments_owner_select" ON public.pin_comments
  FOR SELECT TO authenticated
  USING (project_id IN (SELECT id FROM public.projects WHERE owner_id = auth.uid()));

DROP POLICY IF EXISTS "project_activity_owner_all" ON public.project_activity;
CREATE POLICY "project_activity_owner_select" ON public.project_activity
  FOR SELECT TO authenticated
  USING (project_id IN (SELECT id FROM public.projects WHERE owner_id = auth.uid()));

-- storage: owners can read their own files; uploads/deletes only via the API
DROP POLICY IF EXISTS "design_assets_owner_all" ON storage.objects;
CREATE POLICY "design_assets_owner_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'design-assets'
    AND (storage.foldername(name))[1] = 'projects'
    AND (storage.foldername(name))[2]::uuid IN (
      SELECT id FROM public.projects WHERE owner_id = auth.uid()
    )
  );
