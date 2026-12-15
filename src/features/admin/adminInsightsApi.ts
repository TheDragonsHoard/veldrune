import { adminRpc } from './adminRpc';

/*
  Stage 3 of the admin dashboard (stage3b_admin_gaps): usage by week, screens,
  retention, the household summary and error triage. Aggregates only; a group
  of households under the platform minimum (10) is hidden or answered as null
  by the database itself.
*/

export interface FeatureWeekRow {
    week_start: string;
    feature: string;
    label: string;
    records: number;
    households: number;
}

export interface ScreenRow {
    screen: string;
    views: number;
    days_seen: number;
}

export interface ActivityWeekRow {
    week_start: string;
    active_households: number;
    new_households: number;
    total_households: number;
    total_users: number;
}

export interface RetentionRow {
    cohort_week: string;
    households: number;
    week_offset: number;
    active: number;
}

export interface AdminUsage {
    features: FeatureWeekRow[];
    screens: ScreenRow[];
    activity: ActivityWeekRow[];
    retention: RetentionRow[];
}

/** Everything the Usage page draws, over the last `weeks` weeks. */
export async function fetchAdminUsage(weeks: number): Promise<AdminUsage> {
    const [features, screens, activity, retention] = await Promise.all([
        adminRpc<FeatureWeekRow[]>('admin_feature_use_weekly', { p_weeks: weeks }),
        adminRpc<ScreenRow[]>('admin_screen_views', { p_days: weeks * 7 }),
        adminRpc<ActivityWeekRow[]>('admin_activity_weekly', { p_weeks: weeks }),
        adminRpc<RetentionRow[]>('admin_retention', { p_weeks: Math.min(weeks, 52) }),
    ]);
    return {
        features: features ?? [],
        screens: screens ?? [],
        activity: activity ?? [],
        retention: retention ?? [],
    };
}

export interface HouseholdSummaryRow {
    grp: 'size' | 'age' | 'activity' | 'status';
    label: string;
    /** Null when the group holds fewer households than the platform minimum. */
    households: number | null;
}

export async function fetchAdminHouseholdSummary(): Promise<HouseholdSummaryRow[]> {
    return (await adminRpc<HouseholdSummaryRow[]>('admin_household_summary')) ?? [];
}

export type ErrorStatus = 'new' | 'investigating' | 'fixed' | 'wont_fix';
export type ErrorPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface ErrorGroup {
    group_key: string;
    source: 'app' | 'function';
    kind: string;
    function_name: string | null;
    page: string | null;
    message: string;
    occurrences: number;
    variants: number;
    first_seen: string;
    last_seen: string;
    status: ErrorStatus;
    priority: ErrorPriority;
    note: string | null;
    triaged_at: string | null;
    seen_again: boolean;
}

export async function fetchAdminErrors(status: string, search: string): Promise<ErrorGroup[]> {
    return (
        (await adminRpc<ErrorGroup[]>('admin_errors', {
            p_status: status || null,
            p_search: search.trim() || null,
            p_limit: 100,
        })) ?? []
    );
}

export async function triageAdminError(input: {
    group: string;
    status: ErrorStatus;
    priority: ErrorPriority;
    note: string;
    reason: string;
}): Promise<void> {
    await adminRpc<null>('admin_error_triage', {
        p_group: input.group,
        p_status: input.status,
        p_priority: input.priority,
        p_note: input.note.trim() || null,
        p_reason: input.reason.trim(),
    });
}
