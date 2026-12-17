-- Server-side picks: partial cards, sprint picks, a fair lock and a leaderboard.

-- The UI saves one slot at a time, so no single pick is mandatory.
ALTER TABLE public.user_race_picks
  ALTER COLUMN qualifying_p1_driver_id DROP NOT NULL,
  ALTER COLUMN qualifying_p2_driver_id DROP NOT NULL,
  ALTER COLUMN qualifying_p3_driver_id DROP NOT NULL,
  ALTER COLUMN race_p1_driver_id DROP NOT NULL,
  ALTER COLUMN race_p2_driver_id DROP NOT NULL,
  ALTER COLUMN race_p3_driver_id DROP NOT NULL,
  ALTER COLUMN random_position_1_driver_id DROP NOT NULL,
  ALTER COLUMN random_position_2_driver_id DROP NOT NULL,
  ALTER COLUMN random_position_3_driver_id DROP NOT NULL,
  ALTER COLUMN fastest_pit_stop_driver_id DROP NOT NULL,
  ALTER COLUMN fastest_lap_driver_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS sprint_pole_driver_id text REFERENCES public.drivers(id),
  ADD COLUMN IF NOT EXISTS sprint_winner_driver_id text REFERENCES public.drivers(id);

-- A card locks at the first session that decides any of its picks.
CREATE OR REPLACE FUNCTION public.pick_lock_at(target_race_id text)
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT least(
    c.qualifying_lock_at,
    (SELECT min(s.scheduled_at) FROM public.sessions s
      WHERE s.race_id = c.race_id AND s.session_code IN ('SQ', 'Q')))
  FROM public.race_pick_challenges c
  WHERE c.race_id = target_race_id
$$;
GRANT EXECUTE ON FUNCTION public.pick_lock_at(text) TO authenticated, service_role;

DROP POLICY IF EXISTS "Users can insert unlocked race picks" ON public.user_race_picks;
CREATE POLICY "Users can insert unlocked race picks" ON public.user_race_picks
  FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.uid()) = user_id AND now() < public.pick_lock_at(race_id));

DROP POLICY IF EXISTS "Users can update unlocked race picks" ON public.user_race_picks;
CREATE POLICY "Users can update unlocked race picks" ON public.user_race_picks
  FOR UPDATE TO authenticated
  USING ((SELECT auth.uid()) = user_id AND now() < public.pick_lock_at(race_id))
  WITH CHECK ((SELECT auth.uid()) = user_id AND now() < public.pick_lock_at(race_id));

-- The id and timestamps are server-owned: a chosen id could otherwise collide
-- with (and block) another user's card.
CREATE OR REPLACE FUNCTION public.stamp_user_race_pick()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    NEW.id := NEW.user_id::text || '|' || NEW.race_id;
    IF TG_OP = 'INSERT' THEN
      NEW.submitted_at := now();
    ELSE
      NEW.submitted_at := OLD.submitted_at;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.stamp_user_race_pick() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS stamp_user_race_pick ON public.user_race_picks;
CREATE TRIGGER stamp_user_race_pick
  BEFORE INSERT OR UPDATE ON public.user_race_picks
  FOR EACH ROW EXECUTE FUNCTION public.stamp_user_race_pick();

-- Scoring matches the card shown in the app: exact = 3; for the qualifying and
-- race podium slots, one place off within the top three = 1.
CREATE OR REPLACE FUNCTION public.score_podium_pick(actual_position integer, target_position integer)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN actual_position = target_position THEN 3
    WHEN actual_position <= 3 AND abs(actual_position - target_position) = 1 THEN 1
    ELSE 0
  END
$$;

DROP VIEW IF EXISTS public.race_pick_overall_scores;
DROP VIEW IF EXISTS public.race_pick_scores;

-- Only races with results are scored.
CREATE VIEW public.race_pick_scores
WITH (security_invoker = true)
AS
SELECT
  p.user_id,
  p.race_id,
  c.season,
  c.round,
  (
      public.score_podium_pick((SELECT q.position FROM public.qualifying_results q WHERE q.race_id = p.race_id AND q.driver_id = p.qualifying_p1_driver_id LIMIT 1), 1)
    + public.score_podium_pick((SELECT q.position FROM public.qualifying_results q WHERE q.race_id = p.race_id AND q.driver_id = p.qualifying_p2_driver_id LIMIT 1), 2)
    + public.score_podium_pick((SELECT q.position FROM public.qualifying_results q WHERE q.race_id = p.race_id AND q.driver_id = p.qualifying_p3_driver_id LIMIT 1), 3)
    + public.score_podium_pick((SELECT r.finish_position FROM public.race_results r WHERE r.race_id = p.race_id AND r.driver_id = p.race_p1_driver_id LIMIT 1), 1)
    + public.score_podium_pick((SELECT r.finish_position FROM public.race_results r WHERE r.race_id = p.race_id AND r.driver_id = p.race_p2_driver_id LIMIT 1), 2)
    + public.score_podium_pick((SELECT r.finish_position FROM public.race_results r WHERE r.race_id = p.race_id AND r.driver_id = p.race_p3_driver_id LIMIT 1), 3)
    + CASE WHEN EXISTS (SELECT 1 FROM public.race_results r WHERE r.race_id = p.race_id AND r.driver_id = p.random_position_1_driver_id AND r.finish_position = c.random_position_1) THEN 3 ELSE 0 END
    + CASE WHEN EXISTS (SELECT 1 FROM public.race_results r WHERE r.race_id = p.race_id AND r.driver_id = p.random_position_2_driver_id AND r.finish_position = c.random_position_2) THEN 3 ELSE 0 END
    + CASE WHEN EXISTS (SELECT 1 FROM public.race_results r WHERE r.race_id = p.race_id AND r.driver_id = p.fastest_lap_driver_id AND r.fastest_lap_rank = 1) THEN 3 ELSE 0 END
    + CASE WHEN EXISTS (SELECT 1 FROM public.race_pit_stop_results s WHERE s.race_id = p.race_id AND s.driver_id = p.fastest_pit_stop_driver_id) THEN 3 ELSE 0 END
    + CASE WHEN EXISTS (SELECT 1 FROM public.sprint_results s WHERE s.race_id = p.race_id AND s.driver_id = p.sprint_pole_driver_id AND s.grid_position = 1) THEN 3 ELSE 0 END
    + CASE WHEN EXISTS (SELECT 1 FROM public.sprint_results s WHERE s.race_id = p.race_id AND s.driver_id = p.sprint_winner_driver_id AND s.finish_position = 1) THEN 3 ELSE 0 END
  )::integer AS total_points
FROM public.user_race_picks p
JOIN public.race_pick_challenges c ON c.race_id = p.race_id
WHERE EXISTS (SELECT 1 FROM public.race_results r WHERE r.race_id = p.race_id)
  AND num_nonnulls(
        p.qualifying_p1_driver_id, p.qualifying_p2_driver_id, p.qualifying_p3_driver_id,
        p.race_p1_driver_id, p.race_p2_driver_id, p.race_p3_driver_id,
        p.random_position_1_driver_id, p.random_position_2_driver_id,
        p.fastest_pit_stop_driver_id, p.fastest_lap_driver_id,
        p.sprint_pole_driver_id, p.sprint_winner_driver_id) > 0;
REVOKE ALL ON public.race_pick_scores FROM anon, authenticated;
GRANT SELECT ON public.race_pick_scores TO service_role;

-- Public leaderboard: exposes a display name and totals, never user ids. Default
-- usernames contain part of the email address, so only chosen names are shown.
CREATE OR REPLACE FUNCTION public.pick_leaderboard(target_season integer)
RETURNS TABLE (display_name text, races_entered integer, total_points integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    CASE WHEN u.username_is_custom THEN u.username
         ELSE 'driver_' || substr(md5(s.user_id::text), 1, 6) END,
    count(*)::integer,
    sum(s.total_points)::integer
  FROM public.race_pick_scores s
  LEFT JOIN public.user_profiles u ON u.user_id = s.user_id
  WHERE s.season = target_season
  GROUP BY s.user_id, u.username, u.username_is_custom
  ORDER BY 3 DESC, 2, 1
  LIMIT 50
$$;
REVOKE EXECUTE ON FUNCTION public.pick_leaderboard(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.pick_leaderboard(integer) TO anon, authenticated, service_role;
