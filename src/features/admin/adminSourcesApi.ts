import { asRows } from '../../lib/sql';
import { supabase } from '../../lib/supabase';

/*
  The admin Sources page's data (data_sources_phase87, Dec 11, 2026).

  One read of admin_data_sources(): every registered outside source, its
  license, attribution, caching cap and display rules, and its live facts. The
  function checks is_platform_admin() and answers nothing to anyone else, and it
  holds household counts to the platform's 10-household minimum, so no row here
  describes a single household. Nothing on this page is an upload's contents.
*/

export type DataSourceKind = 'store_locator' | 'geocode' | 'offers' | 'deals';

export interface AdminDataSource {
    key: string;
    kind: DataSourceKind;
    label: string;
    provider: string;
    used_for: string;
    license: string;
    license_url: string | null;
    attribution_text: string | null;
    attribution_url: string | null;
    /** The cap the terms state. Null: no stated cap (see display_rules). */
    caching_max_days: number | null;
    display_rules: string;
    leaves_veldrune: string;
    requires_key: boolean;
    secret_names: string[];
    paid: boolean;
    approved: boolean;
    approved_on: string | null;
    notes: string | null;
    last_run_at: string | null;
    last_finished_at: string | null;
    last_offers_found: number | null;
    last_error: string | null;
    runs_7d: number;
    failed_7d: number;
    /** Null when fewer than the minimum number of households ran it. */
    households_7d: number | null;
    households_suppressed: boolean;
    offers_current: number;
    /** Store answers kept for this source; null when it keeps none. */
    areas_kept: number | null;
    last_fetched_at: string | null;
}

export async function fetchAdminSources(): Promise<AdminDataSource[]> {
    const { data, error } = await supabase.rpc('admin_data_sources');
    if (error) throw error;
    return asRows<AdminDataSource>(data);
}
