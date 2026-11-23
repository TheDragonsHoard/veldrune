import { supabase } from '../../lib/supabase';

export interface AppNotification {
    id: string;
    title: string;
    body: string | null;
    created_at: string;
    read_at: string | null;
}

export async function fetchNotifications(): Promise<AppNotification[]> {
    const { data, error } = await supabase
        .from('notifications')
        .select('id, title, body, created_at, read_at')
        .order('created_at', { ascending: false })
        .limit(20);
    if (error) throw error;
    return (data ?? []) as AppNotification[];
}

export async function markNotificationsRead(): Promise<void> {
    const { error } = await supabase.rpc('mark_notifications_read');
    if (error) throw error;
}
