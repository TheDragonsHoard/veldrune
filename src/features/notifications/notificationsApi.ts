import { supabase } from '../../lib/supabase';

export interface AppNotification {
    id: string;
    title: string;
    body: string | null;
    created_at: string;
    read_at: string | null;
    /** Set on message notifications, so clicking one opens the conversation. */
    conversation_id: string | null;
    /** Set on recipe comment notifications, so clicking one opens the recipe. */
    recipe_id: string | null;
    household_id: string | null;
    /** What it's about, e.g. 'budget_due' for a bill reminder. */
    kind: string;
}

/** Where clicking a notification goes, or null if it isn't a link. */
export function notificationLink(item: AppNotification): string | null {
    if (item.conversation_id) return `/messages/${item.conversation_id}`;
    if (item.recipe_id && item.household_id) return `/h/${item.household_id}/kitchen/${item.recipe_id}`;
    // Bill reminders (budget_reminders_phase29.sql) open the household's budget
    if (item.kind === 'budget_due' && item.household_id) return `/h/${item.household_id}/budget`;
    // Chores and pet tasks done (chore_overview_phase35.sql), for Hosts who asked
    if (item.kind === 'chores_done' && item.household_id) return `/h/${item.household_id}/chores`;
    // Care logged for a pet by someone else, to its owner (pet_management_phase61.sql)
    if (item.kind === 'pet_care' && item.household_id) return `/h/${item.household_id}/pets`;
    // The daily deals digest (deals_phase38.sql)
    if (item.kind === 'deals' && item.household_id) return `/h/${item.household_id}/shopping?tab=deals`;
    // The Sunday summary of the week ahead (weekly_digest_phase52.sql)
    if (item.kind === 'weekly_digest' && item.household_id) return `/h/${item.household_id}`;
    // Houseplant care due (houseplants_phase51.sql)
    if ((item.kind === 'plant_care' || item.kind === 'garden_plant') && item.household_id) return `/h/${item.household_id}/plants`;
    // Frost warnings and garden jobs (garden_phase39.sql)
    if (item.kind?.startsWith('garden_') && item.household_id) return `/h/${item.household_id}/garden`;
    // Reward requests and answers (allowance_phase49.sql)
    if (item.kind?.startsWith('reward_') && item.household_id) return `/h/${item.household_id}/chores?tab=allowance`;
    // Home jobs due with nobody set to do them (home_maintenance_phase50.sql)
    if (item.kind === 'home_due' && item.household_id) return `/h/${item.household_id}/chores?tab=home`;
    // Medicines due, not marked, or running low (meds_phase48.sql)
    if (item.kind?.startsWith('med_') && item.household_id) return `/h/${item.household_id}/meds`;
    // A health appointment within the day (health_appointment_reminders_phase60.sql)
    if (item.kind === 'health_appointment' && item.household_id)
        return `/h/${item.household_id}/health?tab=journal`;
    return null;
}

export async function fetchNotifications(): Promise<AppNotification[]> {
    const { data, error } = await supabase
        .from('notifications')
        .select('id, title, body, created_at, read_at, conversation_id, recipe_id, household_id, kind')
        .order('created_at', { ascending: false })
        .limit(20);
    if (error) throw error;
    return (data ?? []) as AppNotification[];
}

export async function markNotificationsRead(): Promise<void> {
    const { error } = await supabase.rpc('mark_notifications_read');
    if (error) throw error;
}

/**
 * Calls onChange when one of your notifications is added or changes, for example a
 * new message arriving or a conversation being read. Row-level security limits
 * Realtime to your own notifications. Returns a cleanup function.
 */
export function subscribeToNotifications(onChange: () => void): () => void {
    const channel = supabase
        .channel(`notifications:${crypto.randomUUID()}`)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications' }, onChange)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'notifications' }, onChange)
        .subscribe();

    return () => {
        void supabase.removeChannel(channel);
    };
}
