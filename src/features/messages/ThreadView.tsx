import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Alert, Button, Card, Spinner } from '../../components/ui';
import { cn } from '../../lib/cn';
import { getErrorMessage } from '../../lib/auth';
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
    type Message,
} from './messagesApi';

interface ThreadViewProps {
    conversationId: string;
    label: string;
    myPersonId: string;
    onActivity: () => Promise<void>;
}

function formatWhen(iso: string): string {
    return new Date(iso).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
    });
}

export function ThreadView({ conversationId, label, myPersonId, onActivity }: ThreadViewProps) {
    const [messages, setMessages] = useState<Message[]>([]);
    const [names, setNames] = useState<Map<string, string>>(new Map());
    const [hasEarlier, setHasEarlier] = useState(false);
    const [draft, setDraft] = useState('');
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<'send' | 'earlier' | null>(null);
    const [error, setError] = useState<string | null>(null);
    const endRef = useRef<HTMLDivElement>(null);

    // The message being edited, and its draft text
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editDraft, setEditDraft] = useState('');
    const [savingEdit, setSavingEdit] = useState(false);

    // The latest onActivity, read inside the load effect without reloading when it changes
    const onActivityRef = useRef(onActivity);
    useEffect(() => {
        onActivityRef.current = onActivity;
    }, [onActivity]);

    // Load the latest messages and listen for new ones
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError(null);

        Promise.all([fetchLatestMessages(conversationId), fetchParticipants(conversationId)])
            .then(([list, people]) => {
                if (!active) return;
                setMessages(list);
                setHasEarlier(list.length === PAGE_SIZE);
                setNames(new Map(people.map((p) => [p.person_id, p.display_name])));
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
                setMessages((prev) =>
                    prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming],
                );
                // Anything that arrives while the conversation is open counts as read
                if (incoming.sender_id !== myPersonId) {
                    void markConversationRead(conversationId).catch(() => undefined);
                }
            },
            // Someone edited a message: show the new text in place
            onUpdate: (changed) => {
                setMessages((prev) => prev.map((m) => (m.id === changed.id ? { ...m, ...changed } : m)));
            },
            onDelete: (messageId) => {
                setMessages((prev) => prev.filter((m) => m.id !== messageId));
            },
        });

        return () => {
            active = false;
            unsubscribe();
        };
    }, [conversationId, myPersonId]);

    // Keep the newest message in view
    useEffect(() => {
        endRef.current?.scrollIntoView({ block: 'end' });
    }, [messages.length]);

    async function send() {
        const body = draft.trim();
        if (!body || busy) return;

        setBusy('send');
        setError(null);
        try {
            const saved = await sendMessage(conversationId, body);
            setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
            setDraft('');
            await onActivity();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        void send();
    }

    // Enter sends. Shift+Enter starts a new line.
    function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void send();
        }
    }

    async function loadEarlier() {
        const oldest = messages[0]?.created_at;
        if (!oldest) return;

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

    function startEdit(message: Message) {
        setError(null);
        setEditingId(message.id);
        setEditDraft(message.body);
    }

    function cancelEdit() {
        setEditingId(null);
        setEditDraft('');
    }

    async function saveEdit(message: Message) {
        const body = editDraft.trim();
        if (!body || savingEdit) return;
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
        if (!window.confirm('Delete this message for everyone?')) return;
        setError(null);
        try {
            await deleteMessage(message.id);
            setMessages((prev) => prev.filter((m) => m.id !== message.id));
            await onActivity();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    return (
        <Card elevated className="thread">
            <header className="thread__head">
                <h3>{label}</h3>
            </header>

            {error && <Alert tone="error">{error}</Alert>}

            <div className="thread__body">
                {hasEarlier && (
                    <div className="center">
                        <Button
                            variant="ghost"
                            size="sm"
                            loading={busy === 'earlier'}
                            onClick={() => void loadEarlier()}
                        >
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

                        return (
                            <div
                                key={message.id}
                                className={cn('bubble', mine && 'bubble--mine', editing && 'bubble--editing')}
                            >
                                {!mine && (
                                    <span className="bubble__name">
                    {names.get(message.sender_id) ?? 'Someone'}
                  </span>
                                )}

                                {editing ? (
                                    <textarea
                                        className="input bubble__edit"
                                        rows={3}
                                        maxLength={4000}
                                        aria-label="Edit message. Enter saves, Escape cancels."
                                        autoFocus
                                        value={editDraft}
                                        onChange={(e) => setEditDraft(e.target.value)}
                                        onKeyDown={(e) => handleEditKeyDown(e, message)}
                                    />
                                ) : (
                                    <p className="bubble__text">{message.body}</p>
                                )}

                                <span className="bubble__meta">
                  {formatWhen(message.created_at)}
                                    {message.edited_at && (
                                        <span title={`Edited ${formatWhen(message.edited_at)}`}>(edited)</span>
                                    )}
                                    {editing ? (
                                        <>
                                            <button
                                                type="button"
                                                className="bubble__delete"
                                                disabled={savingEdit || !editDraft.trim()}
                                                onClick={() => void saveEdit(message)}
                                            >
                                                {savingEdit ? 'Saving…' : 'Save'}
                                            </button>
                                            <button
                                                type="button"
                                                className="bubble__delete"
                                                disabled={savingEdit}
                                                onClick={cancelEdit}
                                            >
                                                Cancel
                                            </button>
                                        </>
                                    ) : (
                                        mine && (
                                            <>
                                                <button
                                                    type="button"
                                                    className="bubble__delete"
                                                    onClick={() => startEdit(message)}
                                                >
                                                    Edit
                                                </button>
                                                <button
                                                    type="button"
                                                    className="bubble__delete"
                                                    onClick={() => void handleDelete(message)}
                                                >
                                                    Delete
                                                </button>
                                            </>
                                        )
                                    )}
                </span>
                            </div>
                        );
                    })
                )}

                <div ref={endRef} />
            </div>

            <form className="thread__compose" onSubmit={handleSubmit}>
        <textarea
            className="input thread__input"
            rows={2}
            maxLength={4000}
            placeholder="Write a message. Enter sends, Shift+Enter adds a line."
            aria-label="Message"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleKeyDown}
        />
                <Button type="submit" loading={busy === 'send'} disabled={!draft.trim()}>
                    Send
                </Button>
            </form>
        </Card>
    );
}
