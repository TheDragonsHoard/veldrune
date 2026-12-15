import { supabase } from '../../lib/supabase';

/*
  The daily support summary (support_digest_email_phase19, Dec 9, 2026): one
  choice per platform admin, for the bell where they have a household and the
  email where they don't. Kept out of adminApi.ts so Your profile can offer the
  switch without carrying the dashboard's code.
*/

export async function fetchMySupportDigest(): Promise<boolean> {
    const { data, error } = await supabase.rpc('my_support_digest');
    if (error) throw error;
    return Boolean(data);
}

export async function setMySupportDigest(on: boolean): Promise<void> {
    const { error } = await supabase.rpc('set_support_digest', { p_on: on });
    if (error) throw error;
}

export interface SupportDigestStatus {
    last_run_at: string;
    last_run_by: string;
    last_bell: number;
    last_manual: boolean;
    weekly_day: number;
    weekly_run_at: string | null;
    weekly_run_by: string | null;
    weekly_resolved: number;
    weekly_bell: number;
    next_daily_at: string;
    next_weekly_at: string;
    last_email_at: string | null;
    last_email_kind: string | null;
    last_email_to: string | null;
    last_email_status: string | null;
    last_email_detail: string | null;
}

/** Sends a test email to the signed-in admin (admin-actions). */
export async function sendTestSupportEmail(reason: string): Promise<string> {
    const { data, error } = await supabase.functions.invoke('admin-actions', {
        body: { action: 'test_support_email', reason: reason.trim() },
    });
    if (error) throw error;
    const answer = (data ?? {}) as { error?: string; to?: string };
    if (answer.error) throw new Error(answer.error);
    return answer.to ?? '';
}

/** Asks the mail service what became of the last support email (admin-actions). */
export async function checkSupportEmail(): Promise<{ status: string | null; to: string | null; kind: string | null }> {
    const { data, error } = await supabase.functions.invoke('admin-actions', {
        body: { action: 'email_status' },
    });
    if (error) throw error;
    const answer = (data ?? {}) as { error?: string; status?: string | null; to?: string | null; kind?: string | null };
    if (answer.error) throw new Error(answer.error);
    return { status: answer.status ?? null, to: answer.to ?? null, kind: answer.kind ?? null };
}

export interface SupportDigestPreview {
    waiting: number;
    title: string;
    body: string;
}

/** The exact words a send would use, before it is sent (admin only). */
export async function fetchSupportDigestPreview(): Promise<SupportDigestPreview | null> {
    const { data, error } = await supabase.rpc('admin_support_digest_preview');
    if (error) throw error;
    const rows = (data ?? []) as SupportDigestPreview[];
    return rows[0] ?? null;
}

/** Sends the weekly resolved recap now (admin only, audited). */
export async function sendSupportRecapNow(reason: string): Promise<number> {
    const { data, error } = await supabase.rpc('admin_send_support_resolved_weekly', { p_reason: reason.trim() });
    if (error) throw error;
    return Number(data ?? 0);
}

/** Which weekday the resolved recap goes out (1 = Monday ... 7 = Sunday). */
export async function saveSupportWeeklyDay(day: number, reason: string): Promise<void> {
    const { error } = await supabase.rpc('admin_set_support_weekly_day', { p_day: day, p_reason: reason.trim() });
    if (error) throw error;
}

/** The last send, from the audit log (admin only). Null when it has never run. */
export async function fetchSupportDigestStatus(): Promise<SupportDigestStatus | null> {
    const { data, error } = await supabase.rpc('admin_support_digest_status');
    if (error) throw error;
    const rows = (data ?? []) as SupportDigestStatus[];
    return rows[0] ?? null;
}

/** Sends today's summary now (admin only, audited with the reason and channels). */
export async function sendSupportDigestNow(
    reason: string,
    channels: { bell: boolean; email: boolean },
): Promise<{ bell: number; email: boolean }> {
    const { data, error } = await supabase.rpc('admin_send_support_digest', {
        p_reason: reason.trim(),
        p_bell: channels.bell,
        p_email: channels.email,
    });
    if (error) throw error;
    const answer = (data ?? {}) as { bell?: number; email?: boolean };
    return { bell: Number(answer.bell ?? 0), email: Boolean(answer.email) };
}
