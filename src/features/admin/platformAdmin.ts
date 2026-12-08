import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';

/*
  Whether the signed-in account is a platform admin (admin_dashboard_phase9).
  Kept apart from adminApi.ts so the header and the overview can ask without
  carrying the dashboard's code into the first download.

  The answer only decides whether the Admin link shows. The real check is the
  database's: is_platform_admin() reads platform_admins, RequirePlatformAdmin
  guards /admin, and every admin_* function checks again.
*/

/** True when this signed-in account is a platform admin. */
export async function fetchIsPlatformAdmin(): Promise<boolean> {
    const { data, error } = await supabase.rpc('is_platform_admin');
    if (error) throw error;
    return Boolean(data);
}

/** One cached answer per sign-in (['is-platform-admin']), shared with the /admin gate. */
export function useIsPlatformAdmin() {
    return useAsyncData(['is-platform-admin'], fetchIsPlatformAdmin, undefined, { staleTime: 5 * 60_000 });
}
