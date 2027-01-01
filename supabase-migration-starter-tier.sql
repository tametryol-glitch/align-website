-- Starter ($4.99) was missing from the database's list of plans, so paying
-- Starter members were stored as 'free'. Idempotent.

ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_tier_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_tier_check
  CHECK (tier = ANY (ARRAY['free', 'starter', 'light', 'premium', 'pro']));

CREATE OR REPLACE FUNCTION public.sync_profile_subscription_mirror()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user uuid := COALESCE(NEW.user_id, OLD.user_id);
  v_tier text;
BEGIN
  SELECT s.tier INTO v_tier
    FROM public.subscriptions s
   WHERE s.user_id = v_user
     AND s.status = 'active'
     AND (s.expires_at IS NULL OR s.expires_at > now())
     AND s.tier IN ('starter', 'light', 'premium', 'pro')
   ORDER BY CASE s.tier WHEN 'pro' THEN 4 WHEN 'premium' THEN 3 WHEN 'light' THEN 2 ELSE 1 END DESC
   LIMIT 1;

  UPDATE public.profiles
     SET subscription_tier = COALESCE(v_tier, 'free'),
         is_subscribed     = (v_tier IS NOT NULL)
   WHERE id = v_user
     AND (subscription_tier IS DISTINCT FROM COALESCE(v_tier, 'free')
          OR is_subscribed IS DISTINCT FROM (v_tier IS NOT NULL));

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.sync_profile_subscription_mirror() FROM PUBLIC, anon, authenticated;

-- Put right the members already stored wrongly: active, unexpired, paying for
-- Starter, and marked free. The trigger above updates their profiles.
UPDATE public.subscriptions
   SET tier = 'starter', updated_at = now()
 WHERE tier = 'free'
   AND status = 'active'
   AND expires_at > now()
   AND split_part(product_id, ':', 1) = 'align_starter_monthly';
