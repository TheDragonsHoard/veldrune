import { asRow, asRows } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { normalize, type Message } from './messagesApi';

/**
 * Reactions, pins, read receipts, typing and search (messaging_plus_phase42.sql).
 * Every check is in the database; these only call it.
 */

const COLUMNS =
    'id, conversation_id, sender_id, body, created_at, edited_at, reply_to_id, pinned_at, pinned_by, reactions, shared_kind, shared_id, shared_household_id, shared_title, shared_detail';

// ---------- Reactions and pins ----------

/** Adds your reaction, or takes it back. The message's summary updates for everyone live. */
export async function toggleReaction(messageId: string, emoji: string): Promise<void> {
    const { error } = await supabase.rpc('toggle_reaction', { message_id_input: messageId, emoji_input: emoji });
    if (error) throw error;
}

export async function setPinned(messageId: string, pinned: boolean): Promise<Message> {
    const { data, error } = await supabase.rpc('set_message_pinned', { message_id_input: messageId, pinned_input: pinned });
    if (error) throw error;
    return normalize(asRow<Message>(data));
}

/** A conversation's pinned messages, newest pin first (they may be older than the loaded page). */
export async function fetchPinned(conversationId: string): Promise<Message[]> {
    const { data, error } = await supabase
        .from('messages')
        .select(COLUMNS)
        .eq('conversation_id', conversationId)
        .not('pinned_at', 'is', null)
        .order('pinned_at', { ascending: false });
    if (error) throw error;
    return asRows<Message>(data).map(normalize);
}

/** One message, for a quoted reply whose original isn't on the loaded page. */
export async function fetchMessage(messageId: string): Promise<Message | null> {
    const { data, error } = await supabase.from('messages').select(COLUMNS).eq('id', messageId).maybeSingle();
    if (error) throw error;
    return data ? normalize(asRow<Message>(data)) : null;
}

// ---------- Read receipts ----------

/** How far each person in the conversation has read: person id → time. */
export async function fetchReadPositions(conversationId: string): Promise<Map<string, string>> {
    const { data, error } = await supabase
        .from('conversation_reads')
        .select('person_id, last_read_at')
        .eq('conversation_id', conversationId);
    if (error) throw error;
    return new Map((data ?? []).map((r) => [r.person_id, r.last_read_at]));
}

/** Live read positions. Returns a cleanup function. */
export function subscribeToReads(conversationId: string, onRead: (personId: string, at: string) => void): () => void {
    const channel = supabase
        .channel(`reads:${conversationId}:${crypto.randomUUID()}`)
        .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'conversation_reads', filter: `conversation_id=eq.${conversationId}` },
            (payload) => {
                const row = payload.new as { person_id?: string; last_read_at?: string };
                if (row.person_id && row.last_read_at) onRead(row.person_id, row.last_read_at);
            },
        )
        .subscribe();
    return () => {
        void supabase.removeChannel(channel);
    };
}

/**
 * Who has read up to each message: for everyone but you, the latest message
 * from someone else they've read (sent at or before their read position;
 * their own messages say nothing). Message id → person ids.
 */
export function seenBy(messages: Pick<Message, 'id' | 'created_at' | 'sender_id'>[], reads: Map<string, string>, me: string): Map<string, string[]> {
    const out = new Map<string, string[]>();
    for (const [personId, at] of reads) {
        if (personId === me) continue;
        // Compared as times: live rows and fetched rows may format them differently
        const readAt = Date.parse(at);
        let last: string | null = null;
        for (const m of messages) {
            if (Date.parse(m.created_at) > readAt) break;
            if (m.sender_id !== personId) last = m.id;
        }
        if (last) out.set(last, [...(out.get(last) ?? []), personId]);
    }
    return out;
}

// ---------- Typing ----------

/**
 * "Ana is typing…": a Realtime broadcast on the conversation's own channel.
 * Nothing is stored; only the person's id is sent, and only while they type.
 */
export function joinTyping(conversationId: string, onTyping: (personId: string) => void) {
    const channel = supabase
        .channel(`typing:${conversationId}`, { config: { broadcast: { self: false } } })
        .on('broadcast', { event: 'typing' }, ({ payload }) => {
            const personId = (payload as { personId?: string }).personId;
            if (personId) onTyping(personId);
        })
        .subscribe();
    let lastSent = 0;
    return {
        /** Says you're typing, at most every 3 seconds. */
        typing(personId: string) {
            const now = Date.now();
            if (now - lastSent < 3000) return;
            lastSent = now;
            void channel.send({ type: 'broadcast', event: 'typing', payload: { personId } });
        },
        leave() {
            void supabase.removeChannel(channel);
        },
    };
}

// ---------- Search ----------

export interface SearchHit {
    id: string;
    conversation_id: string;
    sender_id: string;
    body: string;
    created_at: string;
}

/** Messages you can read containing every word, newest first (up to 50). */
export async function searchMessages(query: string): Promise<SearchHit[]> {
    const { data, error } = await supabase.rpc('search_messages', { query_input: query });
    if (error) throw error;
    return (data ?? []) as SearchHit[];
}
