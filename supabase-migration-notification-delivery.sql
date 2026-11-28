-- Quiet hours were compared against the UTC hour, so anyone outside UTC had
-- pushes dropped at the wrong time of day. This records each member's device
-- time zone and makes send_push_notification() use it. Safe to re-run.

CREATE TABLE IF NOT EXISTS public.user_device_timezones (
  user_id    uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  timezone   text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_device_timezones ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS device_tz_own ON public.user_device_timezones;
CREATE POLICY device_tz_own ON public.user_device_timezones
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_device_timezones TO authenticated, service_role;

-- Best known IANA zone for a member, or NULL. The device zone wins; the older
-- sources cover people whose app has not reported one yet.
CREATE OR REPLACE FUNCTION public.user_timezone(p_user uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $fn$
  SELECT c.tz
    FROM (
      SELECT 1 AS rank, timezone AS tz FROM public.user_device_timezones WHERE user_id = p_user
      UNION ALL
      SELECT 2, preferences->>'timezone' FROM public.user_cosmic_notification_preferences WHERE user_id = p_user
      UNION ALL
      SELECT 3, timezone FROM public.daily_brief_prefs WHERE user_id = p_user
      UNION ALL
      SELECT 4, timezone::text FROM public.profiles WHERE id = p_user
    ) c
   WHERE c.tz LIKE '%/%'
     AND EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names n WHERE n.name = c.tz)
   ORDER BY c.rank
   LIMIT 1
$fn$;

REVOKE ALL ON FUNCTION public.user_timezone(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.user_timezone(uuid) TO service_role;

-- Patch the one line in the live trigger function; everything else is untouched.
DO $do$
DECLARE
  d     text := pg_get_functiondef('public.send_push_notification()'::regprocedure);
  v_old text := 'EXTRACT(HOUR FROM NOW())::int';
  v_new text := 'EXTRACT(HOUR FROM (NOW() AT TIME ZONE COALESCE(public.user_timezone(NEW.user_id), ''UTC'')))::int';
BEGIN
  IF position('public.user_timezone(' IN d) > 0 THEN
    RETURN;  -- already patched
  END IF;
  IF position(v_old IN d) = 0 THEN
    RAISE EXCEPTION 'send_push_notification(): quiet-hours line not found';
  END IF;
  EXECUTE replace(d, v_old, v_new);
END
$do$;


-- ═════════════════════════════════════════════════════════════════════════════
-- Server-side personal alerts. Creating this table switches on
-- /api/cron/personal-alerts. Only the server (service role) touches it.
-- ═════════════════════════════════════════════════════════════════════════════
CREATE TABLE IF NOT EXISTS public.personal_alert_state (
  user_id      uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  natal        jsonb,
  natal_key    text,
  delivered    jsonb NOT NULL DEFAULT '{}'::jsonb,
  transit_last jsonb NOT NULL DEFAULT '{}'::jsonb,
  event_sent   jsonb NOT NULL DEFAULT '{}'::jsonb,
  friend_sent  jsonb NOT NULL DEFAULT '{}'::jsonb,
  cosmic_on    text,
  event_on     text,
  friend_on    text,
  updated_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.personal_alert_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.personal_alert_state FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.personal_alert_state TO service_role;

-- Installed app versions still create these two alerts when opened. Silently
-- skip those inserts so nobody gets them twice. Server inserts are unaffected.
CREATE OR REPLACE FUNCTION public.skip_app_generated_alerts()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $fn$
BEGIN
  IF auth.role() = 'authenticated' AND (
       (NEW.type = 'system' AND NEW.data ? 'cosmic_alert')
    OR (NEW.type = 'transit_alert' AND NEW.data ? 'friend_id' AND NEW.data ? 'friend_sign')
  ) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END
$fn$;

DROP TRIGGER IF EXISTS skip_app_generated_alerts ON public.notifications;
CREATE TRIGGER skip_app_generated_alerts
  BEFORE INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.skip_app_generated_alerts();
