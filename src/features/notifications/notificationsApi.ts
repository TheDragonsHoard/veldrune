import { supabase } from '../../lib/supabase';

export interface AppNotification {
    id: string;
    title: string;
    body: string | null;
    created_at: string;
    read_at: string | null;
    /** Set on message notifications, so clicking one opens the conversation. */
    conversation_id: string | null;
}

export async function fetchNotifications(): Promise<AppNotification[]> {
    const { data, error } = await supabase
        .from('notifications')
        .select('id, title, body, created_at, read_at, conversation_id')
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
