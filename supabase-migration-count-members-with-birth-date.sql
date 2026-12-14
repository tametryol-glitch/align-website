-- Only people with a birth date count as members / signups in admin analytics.
-- Edits the live function definitions in place; safe to re-run.
-- analytics_funnel and analytics_activation are left alone on purpose: they
-- measure how many people drop out before giving a birth date.

DO $$
DECLARE
  edit   RECORD;
  def    TEXT;
BEGIN
  FOR edit IN
    SELECT * FROM (VALUES
      ('analytics_live_metrics',
       '(SELECT COUNT(*) FROM public.profiles));',
       '(SELECT COUNT(*) FROM public.profiles WHERE birth_date IS NOT NULL));'),
      ('analytics_revenue_metrics',
       '''total'', (SELECT COUNT(*) FROM public.profiles),',
       '''total'', (SELECT COUNT(*) FROM public.profiles WHERE birth_date IS NOT NULL),'),
      ('analytics_revenue_metrics',
       'WHERE is_subscribed IS TRUE)',
       'WHERE is_subscribed IS TRUE AND birth_date IS NOT NULL)'),
      ('analytics_revenue_metrics',
       'WHERE is_subscribed IS NOT TRUE)',
       'WHERE is_subscribed IS NOT TRUE AND birth_date IS NOT NULL)'),
      ('analytics_rollup',
       'FROM public.profiles WHERE created_at >= d0 AND created_at < d1)',
       'FROM public.profiles WHERE created_at >= d0 AND created_at < d1 AND birth_date IS NOT NULL)'),
      ('analytics_metric_value',
       'FROM public.profiles WHERE created_at::date = on_day;',
       'FROM public.profiles WHERE created_at::date = on_day AND birth_date IS NOT NULL;'),
      ('analytics_push_metrics',
       'INTO v_members FROM public.profiles;',
       'INTO v_members FROM public.profiles WHERE birth_date IS NOT NULL;'),
      ('analytics_social_graph',
       'INTO v_members FROM public.profiles;',
       'INTO v_members FROM public.profiles WHERE birth_date IS NOT NULL;'),
      ('analytics_social_graph',
       E'FROM public.profiles p\r\n  )',
       E'FROM public.profiles p WHERE p.birth_date IS NOT NULL\r\n  )')
    ) AS t(fn, old_text, new_text)
  LOOP
    SELECT pg_get_functiondef(p.oid) INTO def
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = edit.fn;

    IF position(edit.new_text IN def) > 0 THEN
      CONTINUE;
    END IF;
    IF position(edit.old_text IN def) = 0 THEN
      RAISE EXCEPTION 'text to replace not found in %: %', edit.fn, edit.old_text;
    END IF;
    EXECUTE replace(def, edit.old_text, edit.new_text);
  END LOOP;
END $$;
