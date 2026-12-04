import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Alert, Button, Card, Spinner, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { Composer } from './Composer';
import { MessageBubble } from './MessageBubble';
import {
    PAGE_SIZE,
    deleteMessage,
    editMessage,
    fetchEarlierMessages,
    fetchLatestMessages,
    fetchParticipants,
    markConversationRead,
    sendMessage,
    subscribeToMessages,
    withAttachments,
    type Message,
} from './messagesApi';
import {
    fetchMessage,
    fetchPinned,
    fetchReadPositions,
    joinTyping,
    seenBy,
    setPinned,
    subscribeToReads,
    toggleReaction,
} from './threadExtras';
import { PinnedBar } from './PinnedBar';
import { toggledReactions, updatePinned, upsertMessage } from './threadState';

interface ThreadViewProps {
    conversationId: string;
    label: string;
    myPersonId: string;
    onActivity: () => Promise<void>;
    /** A message to scroll to and highlight once the thread opens (from search, ?m=). */
    focusMessageId?: string | null;
}

const TYPING_MS = 5000;
const MAX_JUMP_PAGES = 20;

export function ThreadView({ conversationId, label, myPersonId, onActivity, focusMessageId }: ThreadViewProps) {
    const confirm = useConfirm();
    const [messages, setMessages] = useState<Message[]>([]);
    const [names, setNames] = useState<Map<string, string>>(new Map());
    const [hasEarlier, setHasEarlier] = useState(false);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<'earlier' | 'jump' | null>(null);
    const [error, setError] = useState<string | null>(null);
    const endRef = useRef<HTMLDivElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);

    // The message being edited, and its draft text
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editDraft, setEditDraft] = useState('');
    const [savingEdit, setSavingEdit] = useState(false);

    // Replies, pins, read receipts and typing (messaging_plus_phase42.sql)
    const [replyTo, setReplyTo] = useState<Message | null>(null);
    const [pinned, setPinnedList] = useState<Message[]>([]);
    const [reads, setReads] = useState<Map<string, string>>(new Map());
    const [typing, setTyping] = useState<Map<string, number>>(new Map());
    // Quoted messages that aren't on the loaded page: fetched, or gone
    const [quotes, setQuotes] = useState<Map<string, Message | 'gone'>>(new Map());
    const [highlight, setHighlight] = useState<string | null>(null);
    const typingRef = useRef<ReturnType<typeof joinTyping> | null>(null);
    // Follow the newest message unless the reader has jumped back or loaded earlier ones
    const followRef = useRef(true);

    // The latest onActivity, read inside the load effect without reloading when it changes
    const onActivityRef = useRef(onActivity);
    useEffect(() => {
        onActivityRef.current = onActivity;
    }, [onActivity]);

    // Load the latest messages and listen for new ones. MessagesPage gives each conversation
    // its own ThreadView (key={conversationId}), so loading and error start fresh without a reset here.
    useEffect(() => {
        let active = true;
        const timers: number[] = [];

        Promise.all([fetchLatestMessages(conversationId), fetchParticipants(conversationId), fetchPinned(conversationId), fetchReadPositions(conversationId)])
            .then(([list, people, pins, positions]) => {
                if (!active) return;
                setMessages(list);
                setHasEarlier(list.length === PAGE_SIZE);
                setNames(new Map(people.map((p) => [p.person_id, p.display_name])));
                setPinnedList(pins);
                setReads(positions);
                // Opening the conversation reads it; refresh the inbox so its badge clears
                // A failure here only leaves the badge in place, so it isn't shown as an error
                return markConversationRead(conversationId)
                    .then(() => onActivityRef.current())
                    .catch(() => undefined);
            })
            .catch((err) => {
                if (active) setError(getErrorMessage(err));
            })
            .finally(() => {
                if (active) setLoading(false);
            });

        const unsubscribe = subscribeToMessages(conversationId, {
            onInsert: (incoming) => {
                setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
                // Live inserts carry no files; the message and its files were saved together, so load them now
                void withAttachments(incoming)
                    .then((full) => {
                        if (active) setMessages((prev) => upsertMessage(prev, full));
                    })
                    .catch(() => undefined);
                // They've stopped typing once it arrives
                setTyping((prev) => {
                    if (!prev.has(incoming.sender_id)) return prev;
                    const next = new Map(prev);
                    next.delete(incoming.sender_id);
                    return next;
                });
                // Anything that arrives while the conversation is open counts as read
                if (incoming.sender_id !== myPersonId) {
                    void markConversationRead(conversationId).catch(() => undefined);
                }
            },
            // Edits, pins and reactions: show them in place, keeping the message's files
            onUpdate: (changed) => {
                setMessages((prev) => prev.map((m) => (m.id === changed.id ? { ...m, ...changed } : m)));
                setPinnedList((prev) => updatePinned(prev, changed));
            },
            onDelete: (messageId) => {
                setMessages((prev) => prev.filter((m) => m.id !== messageId));
                setPinnedList((prev) => prev.filter((m) => m.id !== messageId));
            },
        });

        const unsubscribeReads = subscribeToReads(conversationId, (personId, at) => {
            setReads((prev) => new Map(prev).set(personId, at));
        });

        const typingChannel = joinTyping(conversationId, (personId) => {
            setTyping((prev) => new Map(prev).set(personId, Date.now() + TYPING_MS));
            // Forget them once they've been quiet for a while
            timers.push(
                window.setTimeout(() => {
                    setTyping((prev) => {
                        const until = prev.get(personId);
                        if (until === undefined || until > Date.now()) return prev;
                        const next = new Map(prev);
                        next.delete(personId);
                        return next;
                    });
                }, TYPING_MS + 100),
            );
        });
        typingRef.current = typingChannel;

        return () => {
            active = false;
            unsubscribe();
            unsubscribeReads();
            typingChannel.leave();
            typingRef.current = null;
            timers.forEach((t) => window.clearTimeout(t));
        };
    }, [conversationId, myPersonId]);

    // Keep the newest message in view, unless the reader has moved back through the thread
    useEffect(() => {
        if (followRef.current) endRef.current?.scrollIntoView({ block: 'end' });
    }, [messages.length]);

    // Load the originals of replies that aren't on the loaded page
    const missingQuotes = messages
        .map((m) => m.reply_to_id)
        .filter((id): id is string => !!id && !messages.some((m) => m.id === id) && !quotes.has(id));
    const missingKey = [...new Set(missingQuotes)].join(',');
    useEffect(() => {
        if (!missingKey) return;
        let active = true;
        void Promise.all(missingKey.split(',').map(async (id) => [id, (await fetchMessage(id).catch(() => null)) ?? 'gone'] as const)).then((found) => {
            if (active) setQuotes((prev) => new Map([...prev, ...found]));
        });
        return () => {
            active = false;
        };
    }, [missingKey]);

    // ---------- Jumping to a message (search results, quotes, pins) ----------

    async function jumpTo(messageId: string) {
        followRef.current = false;
        let list = messages;
        let more = hasEarlier;
        let pages = 0;
        if (!list.some((m) => m.id === messageId)) {
            setBusy('jump');
            try {
                while (!list.some((m) => m.id === messageId) && more && pages < MAX_JUMP_PAGES) {
                    const older = await fetchEarlierMessages(conversationId, list[0]?.created_at ?? new Date().toISOString());
                    list = [...older, ...list];
                    more = older.length === PAGE_SIZE;
                    pages += 1;
                }
                setMessages(list);
                setHasEarlier(more);
            } catch (err) {
                setError(getErrorMessage(err));
            } finally {
                setBusy(null);
            }
        }
        if (!list.some((m) => m.id === messageId)) {
            setError('That message is no longer here.');
            return;
        }
        setHighlight(messageId);
        // After the render that adds it
        window.requestAnimationFrame(() => document.getElementById(`msg-${messageId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
        window.setTimeout(() => setHighlight((h) => (h === messageId ? null : h)), 2500);
    }

    // Opening from a search result: jump to it once the thread has loaded
    const jumpRef = useRef(jumpTo);
    useEffect(() => {
        jumpRef.current = jumpTo;
    });
    useEffect(() => {
        if (loading || !focusMessageId) return;
        followRef.current = false;
        const timer = window.setTimeout(() => void jumpRef.current(focusMessageId), 0);
        return () => window.clearTimeout(timer);
    }, [loading, focusMessageId]);

    // ---------- Sending ----------

    /** Sends what the composer holds; true when it went, so the composer clears. */
    async function send(body: string, files: File[]): Promise<boolean> {
        setError(null);
        try {
            const saved = await sendMessage(conversationId, body, files, { replyToId: replyTo?.id ?? null });
            followRef.current = true;
            setMessages((prev) => upsertMessage(prev, saved));
            setReplyTo(null);
            await onActivity();
            return true;
        } catch (err) {
            setError(getErrorMessage(err));
            return false;
        }
    }

    function startReply(message: Message) {
        setReplyTo(message);
        inputRef.current?.focus();
    }

    // ---------- Earlier messages ----------

    async function loadEarlier() {
        const oldest = messages[0]?.created_at;
        if (!oldest) return;

        followRef.current = false;
        setBusy('earlier');
        setError(null);
        try {
            const older = await fetchEarlierMessages(conversationId, oldest);
            setMessages((prev) => [...older, ...prev]);
            setHasEarlier(older.length === PAGE_SIZE);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    // ---------- Reactions and pins ----------

    async function react(message: Message, emoji: string) {
        setError(null);
        setMessages((prev) => prev.map((m) => (m.id === message.id ? { ...m, reactions: toggledReactions(m.reactions, emoji, myPersonId) } : m)));
        try {
            await toggleReaction(message.id, emoji);
        } catch (err) {
            // Put it back as it was
            setMessages((prev) => prev.map((m) => (m.id === message.id ? { ...m, reactions: message.reactions } : m)));
            setError(getErrorMessage(err));
        }
    }

    async function togglePin(message: Message) {
        setError(null);
        try {
            const saved = await setPinned(message.id, !message.pinned_at);
            setMessages((prev) => prev.map((m) => (m.id === saved.id ? { ...m, ...saved } : m)));
            setPinnedList((prev) => updatePinned(prev, saved));
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    // ---------- Editing and deleting ----------

    function startEdit(message: Message) {
        setError(null);
        setEditingId(message.id);
        setEditDraft(message.body);
    }

    function cancelEdit() {
        setEditingId(null);
        setEditDraft('');
    }

    /** A message with files or a shared card can have its text cleared. One without must keep some text. */
    function canSaveEdit(message: Message): boolean {
        return Boolean(editDraft.trim()) || (message.attachments?.length ?? 0) > 0;
    }

    async function saveEdit(message: Message) {
        const body = editDraft.trim();
        if (!canSaveEdit(message) || savingEdit) return;
        if (body === message.body) {
            cancelEdit();
            return;
        }

        setSavingEdit(true);
        setError(null);
        try {
            const saved = await editMessage(message.id, body);
            setMessages((prev) => prev.map((m) => (m.id === saved.id ? { ...m, ...saved } : m)));
            cancelEdit();
            // The inbox preview may show this message
            await onActivity();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setSavingEdit(false);
        }
    }

    // Enter saves, Shift+Enter adds a line, Escape cancels
    function handleEditKeyDown(e: KeyboardEvent<HTMLTextAreaElement>, message: Message) {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void saveEdit(message);
        } else if (e.key === 'Escape') {
            e.preventDefault();
            cancelEdit();
        }
    }

    async function handleDelete(message: Message) {
        const fileCount = message.attachments?.length ?? 0;
        const detail = fileCount === 0 ? '' : ` Its ${fileCount === 1 ? 'file' : `${fileCount} files`} will be deleted too.`;
        if (!(await confirm(`Delete this message for everyone?${detail}`))) return;
        setError(null);
        try {
            await deleteMessage(message);
            setMessages((prev) => prev.filter((m) => m.id !== message.id));
            setPinnedList((prev) => prev.filter((m) => m.id !== message.id));
            if (replyTo?.id === message.id) setReplyTo(null);
            await onActivity();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    const seen = seenBy(messages, reads, myPersonId);
    const nameOf = (id: string) => (id === myPersonId ? 'You' : (names.get(id) ?? 'Someone'));
    const typingNames = [...typing.keys()].filter((id) => id !== myPersonId).map(nameOf);

    return (
        <Card elevated className="thread">
            <header className="thread__head">
                <h3>{label}</h3>
            </header>

            <PinnedBar pinned={pinned} nameOf={nameOf} onJump={(id) => void jumpTo(id)} />

            {error && <Alert tone="error">{error}</Alert>}

            <div className="thread__body">
                {hasEarlier && (
                    <div className="center">
                        <Button variant="ghost" size="sm" loading={busy === 'earlier' || busy === 'jump'} onClick={() => void loadEarlier()}>
                            Load earlier messages
                        </Button>
                    </div>
                )}

                {loading ? (
                    <div className="center">
                        <Spinner />
                    </div>
                ) : messages.length === 0 ? (
                    <p className="muted center">No messages yet. Say hello.</p>
                ) : (
                    messages.map((message) => {
                        const mine = message.sender_id === myPersonId;
                        const editing = mine && editingId === message.id;
                        const quoted = message.reply_to_id
                            ? (messages.find((m) => m.id === message.reply_to_id) ?? quotes.get(message.reply_to_id))
                            : undefined;
                        return (
                            <MessageBubble
                                key={message.id}
                                message={message}
                                mine={mine}
                                names={names}
                                myPersonId={myPersonId}
                                quoted={quoted}
                                seen={seen.get(message.id) ?? []}
                                highlighted={highlight === message.id}
                                editing={editing}
                                editDraft={editDraft}
                                savingEdit={savingEdit}
                                canSaveEdit={canSaveEdit(message)}
                                onEditDraft={setEditDraft}
                                onEditKeyDown={(e) => handleEditKeyDown(e, message)}
                                onSaveEdit={() => void saveEdit(message)}
                                onCancelEdit={cancelEdit}
                                onStartEdit={() => startEdit(message)}
                                onDelete={() => void handleDelete(message)}
                                onReply={() => startReply(message)}
                                onReact={(emoji) => void react(message, emoji)}
                                onPin={() => void togglePin(message)}
                                onJump={(id) => void jumpTo(id)}
                            />
                        );
                    })
                )}

                <div ref={endRef} />
            </div>

            <p className="thread__typing" aria-live="polite">
                {typingNames.length === 1
                    ? `${typingNames[0]} is typing…`
                    : typingNames.length > 1
                      ? `${typingNames.join(' and ')} are typing…`
                      : ''}
            </p>

            <Composer
                replyTo={replyTo}
                onCancelReply={() => setReplyTo(null)}
                nameOf={nameOf}
                onSend={send}
                onTyping={() => typingRef.current?.typing(myPersonId)}
                onError={setError}
                inputRef={inputRef}
            />
        </Card>
    );
}
