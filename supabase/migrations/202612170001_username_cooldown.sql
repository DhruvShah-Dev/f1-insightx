-- Make the database, not the browser, own the username cooldown.
--
-- The earlier trigger only blocked a rename while `username_is_custom` was true,
-- and clients could write that flag and the lock date themselves. For API roles
-- the cooldown columns are now always derived here and client values are ignored.
-- Trusted roles (service_role, postgres) can still correct rows by hand.

CREATE OR REPLACE FUNCTION public.check_user_profile_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  next_lock timestamptz;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.username_is_custom := false;
    NEW.username_last_changed_at := NULL;
    NEW.username_locked_until := NULL;
    NEW.profile_last_changed_at := NULL;
    NEW.profile_locked_until := NULL;
    RETURN NEW;
  END IF;

  NEW.username_is_custom := OLD.username_is_custom;
  NEW.username_last_changed_at := OLD.username_last_changed_at;
  NEW.username_locked_until := OLD.username_locked_until;
  NEW.profile_last_changed_at := OLD.profile_last_changed_at;
  NEW.profile_locked_until := OLD.profile_locked_until;

  IF NEW.username IS DISTINCT FROM OLD.username THEN
    IF OLD.username_locked_until > now() THEN
      RAISE EXCEPTION 'Username is locked. You cannot change your username until the cooldown period expires.';
    END IF;

    -- Lock until the first session of the next race. No lock if that session
    -- has already started or the season has no race left.
    SELECT coalesce(
             (SELECT min(s.scheduled_at) FROM public.sessions s WHERE s.race_id = r.id),
             r.scheduled_at)
      INTO next_lock
      FROM public.races r
     WHERE r.scheduled_at > now()
     ORDER BY r.scheduled_at
     LIMIT 1;

    NEW.username_is_custom := true;
    NEW.username_last_changed_at := now();
    NEW.username_locked_until := CASE WHEN next_lock > now() THEN next_lock END;
  END IF;

  IF OLD.profile_locked_until > now()
     AND (NEW.favorite_constructor_id IS DISTINCT FROM OLD.favorite_constructor_id
          OR NEW.avatar_type IS DISTINCT FROM OLD.avatar_type) THEN
    RAISE EXCEPTION 'Profile settings are locked until the cooldown period expires.';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.check_user_profile_mutation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trig_check_user_profile_mutation ON public.user_profiles;
CREATE TRIGGER trig_check_user_profile_mutation
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.check_user_profile_mutation();
