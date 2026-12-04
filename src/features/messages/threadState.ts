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

/** Your reaction added or taken back, shown at once; the live update confirms it. */
export function toggledReactions(reactions: Message['reactions'], emoji: string, me: string): Message['reactions'] {
    const people = reactions[emoji] ?? [];
    const next = people.includes(me) ? people.filter((p) => p !== me) : [...people, me];
    return { ...reactions, [emoji]: next };
}
