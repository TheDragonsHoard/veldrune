import type { Message } from './messagesApi';

/* Pure updates to a thread's message lists, used by ThreadView. */

/** Adds a message, or replaces it if it's already there (it may have arrived live first). */
export function upsertMessage(list: Message[], message: Message): Message[] {
    return list.some((m) => m.id === message.id) ? list.map((m) => (m.id === message.id ? { ...m, ...message } : m)) : [...list, message];
}

/** Pinned messages, newest pin first. */
export function updatePinned(list: Message[], message: Message): Message[] {
    const rest = list.filter((m) => m.id !== message.id);
    return message.pinned_at ? [message, ...rest].sort((a, b) => (b.pinned_at ?? '').localeCompare(a.pinned_at ?? '')) : rest;
}

/**
 * Whether an edit may be saved. A message with files or a shared card can have
 * its text cleared; one without must keep some text.
 */
export function canSaveEdit(message: Pick<Message, 'attachments'>, draft: string): boolean {
    return Boolean(draft.trim()) || (message.attachments?.length ?? 0) > 0;
}

/**
 * The reply ids whose originals are neither on the loaded page nor fetched yet,
 * each once, so ThreadView can ask for them together.
 */
export function missingQuoteIds(messages: Message[], fetched: ReadonlyMap<string, unknown>): string[] {
    const onPage = new Set(messages.map((m) => m.id));
    const missing = messages
        .map((m) => m.reply_to_id)
        .filter((id): id is string => !!id && !onPage.has(id) && !fetched.has(id));
    return [...new Set(missing)];
}

/** Everyone typing, by name, without you. */
export function typingNames(typing: ReadonlyMap<string, number>, me: string, nameOf: (id: string) => string): string[] {
    return [...typing.keys()].filter((id) => id !== me).map(nameOf);
}

/** Your reaction added or taken back, shown at once; the live update confirms it. */
export function toggledReactions(reactions: Message['reactions'], emoji: string, me: string): Message['reactions'] {
    const people = reactions[emoji] ?? [];
    const next = people.includes(me) ? people.filter((p) => p !== me) : [...people, me];
    return { ...reactions, [emoji]: next };
}
