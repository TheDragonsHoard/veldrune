import type { Json } from '../../lib/database.types';
import { sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import { fetchMyPersonId } from '../calendar/calendarApi';
import { fetchAttachments, removeFiles, uploadFiles, type Attachment } from './attachmentsApi';

export type ConversationKind = 'direct' | 'group' | 'household';

export interface Conversation {
    id: string;
    kind: ConversationKind;
    title: string | null;
    household_id: string | null;
    created_at: string;
}

export interface Participant {
    person_id: string;
    display_name: string;
}

export type SharedKind = 'recipe' | 'list' | 'event';

/** The emoji people can react with (messaging_plus_phase42.sql checks the same list). */
export const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🎉'] as const;

export interface Message {
    id: string;
    conversation_id: string;
    sender_id: string;
    body: string;
    created_at: string;
    /** Set when the sender has changed the text. */
    edited_at: string | null;
    /** The message this one answers, if it's a reply. */
    reply_to_id: string | null;
    pinned_at: string | null;
    pinned_by: string | null;
    /** Who reacted with what: emoji → person ids, oldest first. */
    reactions: Record<string, string[]>;
    /** A recipe, list or event shared as a card, with its title as it was then. */
    shared_kind: SharedKind | null;
    shared_id: string | null;
    shared_household_id: string | null;
    shared_title: string | null;
    shared_detail: string | null;
    /** Files sent with the message. Missing until loaded for messages that arrive live. */
    attachments?: Attachment[];
}

export interface ConnectionRow {
    connection_id: string;
    person_id: string;
    display_name: string;
    status: 'pending' | 'accepted';
    incoming: boolean;
}

export interface Candidate {
    person_id: string;
    display_name: string;
}

export interface InboxItem {
    id: string;
    kind: ConversationKind;
    label: string;
    lastBody: string | null;
    lastAt: string;
    /** Messages from other people since you last opened this conversation. */
    unread: number;
}

/** Fired on window whenever the signed-in user's unread counts may have changed. */
export const UNREAD_CHANGED_EVENT = 'veldrune:unread-changed';

/** Messages per page when a thread opens, and per "load earlier" press. */
export const PAGE_SIZE = 50;

const MESSAGE_COLUMNS =
    'id, conversation_id, sender_id, body, created_at, edited_at, reply_to_id, pinned_at, pinned_by, reactions, shared_kind, shared_id, shared_household_id, shared_title, shared_detail';

/** Messages with their attachments, for loading a thread. */
const MESSAGE_WITH_FILES =
    `${MESSAGE_COLUMNS}, message_attachments(id, storage_path, file_name, mime_type, size_bytes)`;

type MessageRow = Omit<Message, 'attachments'> & { message_attachments?: Attachment[] };

function toMessage(row: MessageRow): Message {
    const { message_attachments, ...rest } = row;
    return { ...normalize(rest), attachments: message_attachments ?? [] };
}

/** Fills what a live row or an older cached copy may lack. */
export function normalize<T extends Partial<Message>>(row: T): T & Pick<Message, 'reactions'> {
    return { ...row, reactions: (row.reactions as Message['reactions'] | undefined) ?? {} };
}

/** What an inbox preview or a quoted reply says about a message. */
export function previewOf(m: Pick<Message, 'body' | 'shared_kind' | 'shared_title'>): string {
    if (m.body) return m.body;
    if (m.shared_kind && m.shared_title) return `Shared ${m.shared_kind === 'event' ? 'an event' : `a ${m.shared_kind}`}: ${m.shared_title}`;
    return 'Sent an attachment';
}

// ---------- Conversations ----------

async function fetchConversations(): Promise<Conversation[]> {
    const { data, error } = await supabase
        .from('conversations')
        .select('id, kind, title, household_id, created_at');
    if (error) throw error;
    return (data ?? []) as Conversation[];
}

export async function fetchParticipants(conversationId: string): Promise<Participant[]> {
    const { data, error } = await supabase.rpc('conversation_people', { cid: conversationId });
    if (error) throw error;
    return (data ?? []) as Participant[];
}

/** Every conversation the signed-in user can see, with labels and last messages. */
export async function loadInbox(householdNames: Map<string, string>): Promise<InboxItem[]> {
    const me = await fetchMyPersonId();
    const conversations = await fetchConversations();
    if (conversations.length === 0) return [];

    const ids = conversations.map((c) => c.id);
    const [participantLists, unreadCounts] = await Promise.all([
        Promise.all(conversations.map((c) => fetchParticipants(c.id))),
        fetchUnreadCounts(),
    ]);

    const { data: latest, error: latestError } = await supabase
        .from('messages')
        .select('conversation_id, body, created_at, shared_kind, shared_title')
        .in('conversation_id', ids)
        .order('created_at', { ascending: false })
        .limit(1000);
    if (latestError) throw latestError;

    // The first row per conversation is the newest, because of the ordering above
    type LatestRow = Pick<Message, 'conversation_id' | 'body' | 'created_at' | 'shared_kind' | 'shared_title'>;
    const lastByConversation = new Map<string, LatestRow>();
    for (const row of (latest ?? []) as LatestRow[]) {
        if (!lastByConversation.has(row.conversation_id)) lastByConversation.set(row.conversation_id, row);
    }

    const items: InboxItem[] = conversations.map((c, index) => {
        const others = participantLists[index]
            .filter((p) => p.person_id !== me)
            .map((p) => p.display_name);

        let label: string;
        if (c.kind === 'household') {
            label = `Household · ${householdNames.get(c.household_id ?? '') ?? 'Household'}`;
        } else if (c.kind === 'group') {
            label = c.title?.trim() || others.join(', ') || 'Group';
        } else {
            label = others[0] ?? 'Direct message';
        }

        const last = lastByConversation.get(c.id);
        return {
            id: c.id,
            kind: c.kind,
            label,
            // A message can be just files, so an empty body still counts as a message
            lastBody: last ? previewOf(last) : null,
            lastAt: last?.created_at ?? c.created_at,
            unread: unreadCounts.get(c.id) ?? 0,
        };
    });

    return items.sort((a, b) => b.lastAt.localeCompare(a.lastAt));
}

export async function createConversation(input: {
    kind: ConversationKind;
    title: string;
    householdId: string | null;
    memberIds: string[];
}): Promise<string> {
    const { data, error } = await supabase.rpc('create_conversation', {
        kind_input: input.kind,
        title_input: input.title,
        household_input: sqlNull(input.householdId),
        member_ids: input.memberIds,
    });
    if (error) throw error;
    return data as string;
}

// ---------- Unread ----------

/** Unread messages per conversation. Conversations with none are left out. */
export async function fetchUnreadCounts(): Promise<Map<string, number>> {
    const { data, error } = await supabase.rpc('my_unread_counts');
    if (error) throw error;
    const rows = (data ?? []) as { conversation_id: string; unread: number }[];
    return new Map(rows.map((r) => [r.conversation_id, r.unread]));
}

/** Records that the signed-in user has read everything in the conversation up to now. */
export async function markConversationRead(conversationId: string): Promise<void> {
    const { error } = await supabase.rpc('mark_conversation_read', { cid: conversationId });
    if (error) throw error;
    window.dispatchEvent(new Event(UNREAD_CHANGED_EVENT));
}

/**
 * Calls onInsert for every new message the signed-in user can read, in any conversation.
 * Row-level security limits which messages arrive. Returns a cleanup function.
 */
export function subscribeToAllMessages(onInsert: (message: Message) => void): () => void {
    // A unique name per subscription, so the header and the inbox can each listen
    const channel = supabase
        .channel(`messages:all:${crypto.randomUUID()}`)
        .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'messages' },
            (payload) => onInsert(normalize(payload.new as Message)),
        )
        .subscribe();

    return () => {
        void supabase.removeChannel(channel);
    };
}

// ---------- Messages ----------

/** The newest messages in a conversation, returned oldest first. */
export async function fetchLatestMessages(conversationId: string): Promise<Message[]> {
    const { data, error } = await supabase
        .from('messages')
        .select(MESSAGE_WITH_FILES)
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE);
    if (error) throw error;
    return ((data ?? []) as MessageRow[]).map(toMessage).reverse();
}

/** The next page of older messages, returned oldest first. */
export async function fetchEarlierMessages(
    conversationId: string,
    before: string,
): Promise<Message[]> {
    const { data, error } = await supabase
        .from('messages')
        .select(MESSAGE_WITH_FILES)
        .eq('conversation_id', conversationId)
        .lt('created_at', before)
        .order('created_at', { ascending: false })
        .limit(PAGE_SIZE);
    if (error) throw error;
    return ((data ?? []) as MessageRow[]).map(toMessage).reverse();
}

/**
 * Uploads any files, then saves the message and its files together.
 * If saving fails, the uploaded files are removed.
 */
export async function sendMessage(
    conversationId: string,
    body: string,
    files: File[] = [],
    extra: { replyToId?: string | null; share?: { kind: SharedKind; id: string } } = {},
): Promise<Message> {
    const uploaded = await uploadFiles(conversationId, files);

    const { data, error } = await supabase.rpc('send_message', {
        conversation_input: conversationId,
        body_input: body,
        // Sent as jsonb; send_message reads path, name, type and size from each item
        files_input: uploaded as unknown as Json,
        reply_to_input: sqlNull(extra.replyToId ?? null),
        share_kind_input: sqlNull(extra.share?.kind ?? null),
        share_id_input: sqlNull(extra.share?.id ?? null),
    });
    if (error) {
        await removeFiles(uploaded.map((u) => u.path));
        throw error;
    }

    const saved = normalize(data as Message);
    const attachments = uploaded.length > 0 ? await fetchAttachments(saved.id) : [];
    return { ...saved, attachments };
}

/** Loads the files for a message that arrived live. */
export async function withAttachments(message: Message): Promise<Message> {
    return { ...message, attachments: await fetchAttachments(message.id) };
}

/** Replaces the text of one of your own messages. The database checks it's yours. */
export async function editMessage(messageId: string, body: string): Promise<Message> {
    const { data, error } = await supabase.rpc('edit_message', {
        message_id_input: messageId,
        body_input: body,
    });
    if (error) throw error;
    return normalize(data as Message);
}

/**
 * You can delete only your own messages. The database enforces this.
 * The message's files are removed from storage first, so none are left behind.
 */
export async function deleteMessage(message: Message): Promise<void> {
    const attachments = message.attachments ?? (await fetchAttachments(message.id));
    await removeFiles(attachments.map((a) => a.storage_path));

    const { error } = await supabase.from('messages').delete().eq('id', message.id);
    if (error) throw error;
}

export interface ThreadListeners {
    onInsert: (message: Message) => void;
    onUpdate: (message: Message) => void;
    /** Receives only the id. Realtime can't filter deletes by conversation, so ignore unknown ids. */
    onDelete: (messageId: string) => void;
}

/** Live changes to one conversation's messages. Returns a cleanup function. */
export function subscribeToMessages(
    conversationId: string,
    listeners: ThreadListeners,
): () => void {
    const filter = `conversation_id=eq.${conversationId}`;
    const channel = supabase
        .channel(`messages:${conversationId}`)
        .on(
            'postgres_changes',
            { event: 'INSERT', schema: 'public', table: 'messages', filter },
            (payload) => listeners.onInsert(normalize(payload.new as Message)),
        )
        .on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'messages', filter },
            // Edits, pins and reactions all arrive as updates
            (payload) => listeners.onUpdate(normalize(payload.new as Message)),
        )
        .on(
            'postgres_changes',
            { event: 'DELETE', schema: 'public', table: 'messages' },
            (payload) => {
                const id = (payload.old as { id?: string }).id;
                if (id) listeners.onDelete(id);
            },
        )
        .subscribe();

    return () => {
        void supabase.removeChannel(channel);
    };
}

// ---------- Connections ----------

export async function fetchConnections(): Promise<ConnectionRow[]> {
    const { data, error } = await supabase.rpc('list_my_connections');
    if (error) throw error;
    return (data ?? []) as ConnectionRow[];
}

/** If the other person already asked, this connects you immediately. */
export async function requestConnection(handle: string): Promise<void> {
    const { error } = await supabase.rpc('request_connection', { target_handle: handle });
    if (error) throw error;
}

export async function respondConnection(connectionId: string, accept: boolean): Promise<void> {
    const { error } = await supabase.rpc('respond_connection', {
        connection_id: connectionId,
        accept,
    });
    if (error) throw error;
}

/** Removes a connection, or cancels a request you sent. */
export async function removeConnection(connectionId: string): Promise<void> {
    const { error } = await supabase.rpc('remove_connection', { connection_id: connectionId });
    if (error) throw error;
}

export async function fetchMyHandle(): Promise<string> {
    const personId = await fetchMyPersonId();
    const { data, error } = await supabase
        .from('people')
        .select('handle')
        .eq('id', personId)
        .single();
    if (error) throw error;
    return (data as { handle: string }).handle;
}
