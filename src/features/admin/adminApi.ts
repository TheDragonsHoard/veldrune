import { supabase } from '../../lib/supabase';
import { sqlNull } from '../../lib/sql';
import { adminRpc, isMissingFunction } from './adminRpc';

/*
  The admin dashboard's data (admin_dashboard_phase9, Dec 7, 2026).

  Every read is a function that checks is_platform_admin() itself and returns
  nothing for anyone else, so a non-admin sees an empty page rather than an
  error. No function here returns a message body, an event title, a recipe note,
  a pet's health details, a refresh token or an invitation token.

  Writes take a reason and write admin_audit_log first, inside the function.
*/

export interface AdminOverview {
    accounts: number;
    households: number;
    open_issues: number;
    failed_syncs: number;
    recent_signups: { email: string; created_at: string }[];
}

export interface AdminUser {
    user_id: string;
    email: string;
    display_name: string | null;
    created_at: string;
    last_sign_in_at: string | null;
    /** The last day they opened the app (people.last_active), null if never. */
    last_active: string | null;
    confirmed: boolean;
    disabled: boolean;
    household_count: number;
    households: { id: string; name: string; role: string; person_id: string }[];
}

/** One household found by search. No record counts: the list is not a window into it. */
export interface AdminHousehold {
    id: string;
    name: string;
    created_at: string;
    archived_at: string | null;
    host_name: string | null;
    host_email: string | null;
    members: number;
}

export interface AdminMember {
    membership_id: string;
    person_id: string;
    display_name: string;
    email: string | null;
    role_id: string;
    role_name: string;
    has_login: boolean;
    started_on: string;
}

export interface AdminIssue {
    id: string;
    title: string;
    description: string;
    category: string;
    status: 'open' | 'in_progress' | 'resolved';
    created_at: string;
    updated_at: string;
    reporter_name: string;
    reporter_email: string | null;
    household_name: string;
    event_count: number;
    reopened_at: string | null;
}

export interface AdminIssueEvent {
    id: string;
    kind: 'note' | 'reply' | 'status';
    body: string | null;
    status: string | null;
    admin_email: string | null;
    created_at: string;
    delivery: 'sent' | 'failed' | 'skipped' | null;
    delivery_at: string | null;
}

export interface AdminTemplate {
    id: string;
    name: string;
    body: string;
    updated_at: string;
}

export interface AdminCalendarRow {
    household_id: string;
    household_name: string;
    member_name: string | null;
    google_email: string | null;
    connected_at: string | null;
    last_synced_at: string | null;
    last_error: string | null;
    last_error_at: string | null;
    last_error_function: string | null;
    failed_24h: number;
    resync_asked_at: string | null;
}

export interface AdminAuditRow {
    id: number;
    admin_email: string | null;
    action: string;
    target_kind: string;
    target_id: string;
    reason: string;
    detail: Record<string, unknown> | null;
    created_at: string;
}

export interface MyIssue {
    id: string;
    title: string;
    status: 'open' | 'in_progress' | 'resolved';
    created_at: string;
    updated_at: string;
    household_name: string;
}

/**
 * The few actions that need Supabase's Auth admin API (disable a login, resend a
 * sign-up or an invitation). The function checks the caller is a platform admin
 * itself, then uses the service role; nothing here holds that key.
 */
export async function callAdminAction(payload: {
    action:
        | 'disable_user'
        | 'enable_user'
        | 'resend_signup'
        | 'resend_invite'
        | 'send_password_reset'
        | 'send_sign_in_link'
        | 'delete_user';
    userId?: string;
    email?: string;
    reason: string;
}): Promise<void> {
    const { data, error } = await supabase.functions.invoke('admin-actions', { body: payload });
    if (error) throw error;
    const answer = data as { error?: string } | null;
    if (answer?.error) throw new Error(answer.error);
}

export { fetchIsPlatformAdmin } from './platformAdmin';

export interface AdminHealthCounts {
    people_tracking?: number;
    goals_active?: number;
    households_with_health?: number;
    sessions_7d?: number;
    food_entries_7d?: number;
    measurements_7d?: number;
}

/**
 * The health build as totals (health_sharing_export_phase81). The function
 * returns an empty object to anyone who is not a platform admin, so a stale
 * page shows nothing rather than an error.
 */
export async function fetchAdminHealthCounts(): Promise<AdminHealthCounts> {
    const { data, error } = await supabase.rpc('admin_health_counts');
    if (error) throw error;
    return (data ?? {}) as AdminHealthCounts;
}

export async function fetchAdminOverview(): Promise<AdminOverview> {
    const { data, error } = await supabase.rpc('admin_overview');
    if (error) throw error;
    const row = (Array.isArray(data) ? data[0] : data) as AdminOverview | undefined;
    return row ?? { accounts: 0, households: 0, open_issues: 0, failed_syncs: 0, recent_signups: [] };
}

export const ADMIN_USERS_PAGE = 50;

/** One page of accounts, newest first; `before` is the last row's created_at for the next page. */
export async function fetchAdminUsers(search: string, status: string, before: string | null = null): Promise<AdminUser[]> {
    try {
        const rows = await adminRpc<AdminUser[]>('admin_users_page', {
            p_search: search.trim() || null,
            p_status: status || null,
            p_limit: ADMIN_USERS_PAGE,
            p_before: before,
        });
        return (rows ?? []).map((row) => ({ ...row, household_count: Number(row.household_count ?? 0) }));
    } catch (err) {
        // Before stage3b_admin_gaps is applied: the older list, one page, so support still works
        if (!isMissingFunction(err) || before !== null) throw err;
        const { data, error } = await supabase.rpc('admin_users', {
            p_search: search.trim() || undefined,
            p_status: status && status !== 'unconfirmed' ? status : undefined,
            p_limit: ADMIN_USERS_PAGE,
        });
        if (error) throw error;
        return ((data ?? []) as unknown as AdminUser[])
            .filter((row) => status !== 'unconfirmed' || !row.confirmed)
            .map((row) => ({ ...row, last_active: null, household_count: row.households?.length ?? 0 }));
    }
}

/** Households whose name, id or Host's email matches. Nothing comes back for fewer than 2 characters. */
export async function fetchAdminHouseholds(search: string, archived: boolean): Promise<AdminHousehold[]> {
    if (search.trim().length < 2) return [];
    const rows = await adminRpc<AdminHousehold[]>('admin_household_search', {
        p_search: search.trim(),
        p_archived: archived,
        p_limit: 25,
        p_offset: 0,
    });
    return (rows ?? []).map((row) => ({ ...row, members: Number(row.members ?? 0) }));
}

export async function fetchAdminHouseholdMembers(householdId: string): Promise<AdminMember[]> {
    const { data, error } = await supabase.rpc('admin_household_members', { p_household: householdId });
    if (error) throw error;
    return (data ?? []) as AdminMember[];
}

export async function fetchAdminHouseholdRoles(householdId: string): Promise<{ id: string; name: string }[]> {
    const { data, error } = await supabase.rpc('admin_household_roles', { p_household: householdId });
    if (error) throw error;
    return (data ?? []) as { id: string; name: string }[];
}

/* ---- the support desk's account actions (admin_accounts_phase14, Dec 8, 2026) ---- */

export interface AdminInvitation {
    id: string;
    household_id: string;
    household_name: string;
    email: string;
    role_name: string;
    status: string;
    invited_by_name: string | null;
    created_at: string;
    expires_at: string;
}

export interface AdminSchedulePreview {
    shopping_checked: number;
    chores_scheduled: number;
    chores_pushed: number;
    pet_care_today: number;
}

export interface AdminTimelineRow {
    kind: string;
    at: string;
    title: string;
    detail: string | null;
}

export async function adminExportUser(userId: string, reason: string): Promise<Record<string, unknown>> {
    const { data, error } = await supabase.rpc('admin_export_user', { p_user: userId, p_reason: reason.trim() });
    if (error) throw error;
    return (data ?? {}) as Record<string, unknown>;
}

export async function fetchAdminInvitations(householdId: string): Promise<AdminInvitation[]> {
    const { data, error } = await supabase.rpc('admin_invitations', { p_household: householdId });
    if (error) throw error;
    return (data ?? []) as AdminInvitation[];
}

export async function adminCancelInvitation(invitationId: string, reason: string): Promise<void> {
    const { error } = await supabase.rpc('admin_cancel_invitation', {
        p_invitation: invitationId,
        p_reason: reason.trim(),
    });
    if (error) throw error;
}

export async function fetchAdminRolePermissions(roleId: string): Promise<string[]> {
    const { data, error } = await supabase.rpc('admin_role_permissions', { p_role: roleId });
    if (error) throw error;
    return (data ?? []) as string[];
}

export async function setAdminRolePermissions(
    roleId: string,
    permissions: string[],
    reason: string,
): Promise<string[]> {
    const { data, error } = await supabase.rpc('admin_set_role_permissions', {
        p_role: roleId,
        p_permissions: permissions,
        p_reason: reason.trim(),
    });
    if (error) throw error;
    return (data ?? []) as string[];
}

export async function adminGoogleDisconnect(householdId: string, reason: string): Promise<number> {
    const { data, error } = await supabase.rpc('admin_google_disconnect', {
        p_household: householdId,
        p_reason: reason.trim(),
    });
    if (error) throw error;
    return Number(data ?? 0);
}

export async function fetchAdminSchedulePreview(householdId: string): Promise<AdminSchedulePreview> {
    const { data, error } = await supabase.rpc('admin_schedule_preview', { p_household: householdId });
    if (error) throw error;
    return (data ?? {
        shopping_checked: 0,
        chores_scheduled: 0,
        chores_pushed: 0,
        pet_care_today: 0,
    }) as unknown as AdminSchedulePreview;
}

export async function adminResetSchedules(
    householdId: string,
    choice: { shopping: boolean; chores: boolean; pets: boolean },
    reason: string,
): Promise<AdminSchedulePreview> {
    const { data, error } = await supabase.rpc('admin_reset_schedules', {
        p_household: householdId,
        p_shopping: choice.shopping,
        p_chores: choice.chores,
        p_pets: choice.pets,
        p_reason: reason.trim(),
    });
    if (error) throw error;
    return (data ?? {}) as unknown as AdminSchedulePreview;
}

export async function fetchAdminUserTimeline(userId: string): Promise<AdminTimelineRow[]> {
    const { data, error } = await supabase.rpc('admin_user_timeline', { p_user: userId });
    if (error) throw error;
    return (data ?? []) as AdminTimelineRow[];
}

export async function fetchAdminIssues(status: string, search: string, category = ''): Promise<AdminIssue[]> {
    const { data, error } = await supabase.rpc('admin_issues', {
        p_status: status ? status : sqlNull(undefined),
        p_search: search.trim() ? search.trim() : sqlNull(undefined),
        p_category: category ? category : sqlNull(undefined),
    });
    if (error) throw error;
    return (data ?? []) as AdminIssue[];
}

export async function fetchAdminIssueEvents(issueId: string): Promise<AdminIssueEvent[]> {
    const { data, error } = await supabase.rpc('admin_issue_events', { p_issue: issueId });
    if (error) throw error;
    return (data ?? []) as AdminIssueEvent[];
}

export async function fetchAdminCalendar(): Promise<AdminCalendarRow[]> {
    const { data, error } = await supabase.rpc('admin_calendar');
    if (error) throw error;
    return (data ?? []) as AdminCalendarRow[];
}

/* ---- the overview's aggregates (admin_analytics_phase11, Dec 8, 2026) ----
   Counts, sums and time buckets only, computed in the database. No row here is
   a message, an event or a note. */

export interface AdminGrowthPoint {
    bucket_start: string;
    new_users: number;
    total_users: number;
    new_households: number;
    total_households: number;
    active_users: number;
}

export interface AdminFeatureRow {
    feature: string;
    label: string;
    records: number;
    households: number;
}

export interface AdminIssueTrendPoint {
    bucket_start: string;
    category: string;
    status: 'open' | 'in_progress' | 'resolved';
    issues: number;
}

/** Postgres's own estimate of rows (from statistics, not a count) and the table's size with its indexes. */
export interface AdminTableCount {
    table_name: string;
    estimated_rows: number;
    total_bytes: number;
}

export interface AdminErrorRow {
    kind: string;
    source: string;
    function_name: string | null;
    page: string | null;
    message: string;
    occurrences: number;
    last_seen: string;
}

export interface AdminAnalytics {
    growth: AdminGrowthPoint[];
    features: AdminFeatureRow[];
    issueTrends: AdminIssueTrendPoint[];
    tables: AdminTableCount[];
    databaseSize: number | null;
    errors: AdminErrorRow[];
}

/** Every chart on the overview, from the five aggregate functions in one go. */
/**
 * Sizes per table (stage3b_admin_gaps). Before that migration is applied the
 * older exact counts stand in, with no sizes, so the Overview still opens.
 */
async function fetchTableSizes(): Promise<AdminTableCount[]> {
    try {
        return (await adminRpc<AdminTableCount[]>('admin_table_sizes')) ?? [];
    } catch (err) {
        if (!isMissingFunction(err)) throw err;
        const { data, error } = await supabase.rpc('admin_data_used');
        if (error) throw error;
        return (data ?? []).map((row) => ({
            table_name: row.table_name,
            estimated_rows: Number(row.row_count ?? 0),
            total_bytes: 0,
        }));
    }
}

export async function fetchAdminAnalytics(days: number | null): Promise<AdminAnalytics> {
    const p_days = days ?? undefined;
    const [growth, features, issueTrends, tables, size, errors] = await Promise.all([
        supabase.rpc('admin_growth', { p_days }),
        supabase.rpc('admin_feature_use', { p_days }),
        supabase.rpc('admin_issue_trends', { p_days }),
        // Estimates and sizes from Postgres's statistics: no count(*) over every table on each visit
        fetchTableSizes(),
        supabase.rpc('admin_database_size'),
        supabase.rpc('admin_recent_errors', { p_limit: 12 }),
    ]);
    const failure = [growth, features, issueTrends, size, errors].find((answer) => answer.error)?.error;
    if (failure) throw failure;
    return {
        growth: growth.data ?? [],
        features: features.data ?? [],
        // Postgres returns text; the function only ever writes these three.
        issueTrends: (issueTrends.data ?? []) as AdminIssueTrendPoint[],
        tables: tables ?? [],
        databaseSize: size.data ?? null,
        errors: errors.data ?? [],
    };
}

export async function fetchAdminAuditPage(
    group: string,
    search: string,
    before: number | null,
    limit = 50,
    from = '',
    to = '',
    target = '',
): Promise<AdminAuditRow[]> {
    const { data, error } = await supabase.rpc('admin_audit_page', {
        p_group: sqlNull(group),
        p_search: search.trim() ? search.trim() : sqlNull(undefined),
        p_before: sqlNull(before) as unknown as number | undefined,
        p_limit: limit,
        p_from: sqlNull(from),
        p_to: sqlNull(to),
        p_target: sqlNull(target),
    });
    if (error) throw error;
    return (data ?? []) as AdminAuditRow[];
}

export interface MyIssueReply {
    issue_id: string;
    kind: 'reply' | 'reporter';
    body: string | null;
    created_at: string;
    delivery: 'sent' | 'delivered' | 'failed' | 'skipped' | null;
}

export async function fetchMyIssueReplies(): Promise<MyIssueReply[]> {
    const { data, error } = await supabase.rpc('my_issue_replies');
    if (error) throw error;
    return (data ?? []) as MyIssueReply[];
}

export async function replyToMyIssue(issueId: string, body: string): Promise<string> {
    const { data, error } = await supabase.rpc('reply_to_my_issue', {
        p_issue: issueId,
        p_body: body.trim(),
    });
    if (error) throw error;
    return data as string;
}

/**
 * Tells the team by email that the reporter wrote back. The bell copy is written
 * by the database already, so a failure here only loses the email. Answers how
 * many admins were emailed (0 when mail is off, throttled, or they have none).
 */
export async function notifyAdminsOfReporterReply(eventId: string): Promise<number> {
    const { data, error } = await supabase.functions.invoke('admin-actions', {
        body: { action: 'notify_reporter_reply', eventId },
    });
    if (error) throw error;
    const answer = (data ?? {}) as { emailed?: number; error?: string };
    if (answer.error) throw new Error(answer.error);
    return Number(answer.emailed ?? 0);
}

export async function fetchMyIssues(): Promise<MyIssue[]> {
    const { data, error } = await supabase.rpc('my_issues');
    if (error) throw error;
    return (data ?? []) as MyIssue[];
}

export async function reportIssue(
    householdId: string | null,
    title: string,
    description: string,
    category = 'other',
): Promise<void> {
    const { error } = await supabase.rpc('report_issue', {
        p_household: sqlNull(householdId),
        p_title: title.trim(),
        p_description: description.trim(),
        p_category: category,
    });
    if (error) throw error;
}

/* ---- writes: each needs a reason, which the database checks and logs ---- */

export async function adminSetIssueStatus(issueId: string, status: string, reason: string) {
    const { error } = await supabase.rpc('admin_issue_set_status', { p_issue: issueId, p_status: status, p_reason: reason.trim() });
    if (error) throw error;
}

export async function adminAddIssueNote(issueId: string, body: string, reason: string) {
    const { error } = await supabase.rpc('admin_issue_note', { p_issue: issueId, p_body: body.trim(), p_reason: reason.trim() });
    if (error) throw error;
}

export async function adminReplyToIssue(issueId: string, body: string, reason: string): Promise<string> {
    const { data, error } = await supabase.rpc('admin_issue_reply', {
        p_issue: issueId,
        p_body: body.trim(),
        p_reason: reason.trim(),
    });
    if (error) throw error;
    return data as string;
}

/**
 * Sends that reply by email through admin-actions, which decides whether the
 * person asked for email notices and whether the mail key is set. The answer
 * is recorded on the reply itself: sent, failed, or skipped.
 */
export async function emailIssueReply(eventId: string, reason: string): Promise<'sent' | 'failed' | 'skipped' | null> {
    const { data, error } = await supabase.functions.invoke('admin-actions', {
        body: { action: 'email_reply', eventId, reason },
    });
    if (error) throw error;
    return ((data as { delivery?: 'sent' | 'failed' | 'skipped' } | null) ?? {}).delivery ?? null;
}

export async function fetchAdminTemplates(): Promise<AdminTemplate[]> {
    const { data, error } = await supabase.rpc('admin_support_templates');
    if (error) throw error;
    return (data ?? []) as AdminTemplate[];
}

export async function saveAdminTemplate(input: {
    id: string | null;
    name: string;
    body: string;
    reason: string;
}): Promise<void> {
    const { error } = await supabase.rpc('admin_save_support_template', {
        p_id: sqlNull(input.id),
        p_name: input.name.trim(),
        p_body: input.body.trim(),
        p_reason: input.reason.trim(),
    });
    if (error) throw error;
}

/** How many people a notice would reach, shown before the confirmation. */
export async function fetchAdminAudience(householdId: string | null): Promise<number> {
    const { data, error } = await supabase.rpc('admin_broadcast_audience', { p_household: sqlNull(householdId) });
    if (error) throw error;
    return Number(data ?? 0);
}

export async function adminBroadcast(
    householdId: string | null,
    title: string,
    body: string,
    reason: string,
): Promise<number> {
    const { data, error } = await supabase.rpc('admin_broadcast', {
        p_household: sqlNull(householdId),
        p_title: title.trim(),
        p_body: body.trim(),
        p_reason: reason.trim(),
    });
    if (error) throw error;
    return Number(data ?? 0);
}

export async function adminRemoveMember(membershipId: string, reason: string) {
    const { error } = await supabase.rpc('admin_member_remove', { p_membership: membershipId, p_reason: reason.trim() });
    if (error) throw error;
}

export async function adminSetMemberRole(membershipId: string, roleId: string, reason: string) {
    const { error } = await supabase.rpc('admin_member_role', { p_membership: membershipId, p_role: roleId, p_reason: reason.trim() });
    if (error) throw error;
}

export async function adminRenameHousehold(householdId: string, name: string, reason: string) {
    const { error } = await supabase.rpc('admin_household_rename', { p_household: householdId, p_name: name.trim(), p_reason: reason.trim() });
    if (error) throw error;
}

export async function adminArchiveHousehold(householdId: string, archived: boolean, reason: string) {
    const { error } = await supabase.rpc('admin_household_archive', { p_household: householdId, p_archived: archived, p_reason: reason.trim() });
    if (error) throw error;
}

export async function adminDisconnectCalendar(householdId: string, reason: string) {
    // Use the complete path: it clears sync links and notifies the Hosts too.
    const { error } = await supabase.rpc('admin_google_disconnect', { p_household: householdId, p_reason: reason.trim() });
    if (error) throw error;
}

export async function adminQueueResync(householdId: string, reason: string) {
    const { error } = await supabase.rpc('admin_calendar_resync', { p_household: householdId, p_reason: reason.trim() });
    if (error) throw error;
}
