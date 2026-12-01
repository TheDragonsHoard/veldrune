import {
    useEffect,
    useRef,
    useState,
    type ChangeEvent,
    type FormEvent,
    type KeyboardEvent,
} from 'react';
import { CloseIcon } from '../../components/icons';
import { Alert, Button, Card, Spinner, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import { getErrorMessage } from '../../lib/auth';
import { AttachmentList } from './AttachmentList';
import { ACCEPT, MAX_FILES, checkFiles, formatSize } from './attachmentsApi';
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

/** Adds a message, or replaces it if it's already there (it may have arrived live first). */
function upsertMessage(list: Message[], message: Message): Message[] {
    return list.some((m) => m.id === message.id)
        ? list.map((m) => (m.id === message.id ? { ...m, ...message } : m))
        : [...list, message];
}

export function ThreadView({ conversationId, label, myPersonId, onActivity }: ThreadViewProps) {
    const confirm = useConfirm();
    const [messages, setMessages] = useState<Message[]>([]);
    const [names, setNames] = useState<Map<string, string>>(new Map());
    const [hasEarlier, setHasEarlier] = useState(false);
    const [draft, setDraft] = useState('');
    const [files, setFiles] = useState<File[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState<'send' | 'earlier' | null>(null);
    const [error, setError] = useState<string | null>(null);
    const endRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // The message being edited, and its draft text
    const [editingId, setEditingId] = useState<string | null>(null);
    const [editDraft, setEditDraft] = useState('');
    const [savingEdit, setSavingEdit] = useState(false);

    // The latest onActivity, read inside the load effect without reloading when it changes
    const onActivityRef = useRef(onActivity);
    useEffect(() => {
        onActivityRef.current = onActivity;
    }, [onActivity]);

    // Load the latest messages and listen for new ones. MessagesPage gives each conversation
    // its own ThreadView (key={conversationId}), so loading and error start fresh without a reset here.
    useEffect(() => {
        let active = true;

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
                // Live inserts carry no files; the message and its files were saved together, so load them now
                void withAttachments(incoming)
                    .then((full) => {
                        if (active) setMessages((prev) => upsertMessage(prev, full));
                    })
                    .catch(() => undefined);
                // Anything that arrives while the conversation is open counts as read
                if (incoming.sender_id !== myPersonId) {
                    void markConversationRead(conversationId).catch(() => undefined);
                }
            },
            // Someone edited a message: show the new text in place, keeping its files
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

    // ---------- Sending ----------

    async function send() {
        const body = draft.trim();
        if ((!body && files.length === 0) || busy) return;

        const problem = checkFiles(files);
        if (problem) {
            setError(problem);
            return;
        }

        setBusy('send');
        setError(null);
        try {
            const saved = await sendMessage(conversationId, body, files);
            setMessages((prev) => upsertMessage(prev, saved));
            setDraft('');
            setFiles([]);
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

    function handlePick(e: ChangeEvent<HTMLInputElement>) {
        const picked = Array.from(e.target.files ?? []);
        e.target.value = ''; // so picking the same file again still fires
        if (picked.length === 0) return;

        const next = [...files, ...picked];
        const problem = checkFiles(next);
        if (problem) {
            setError(problem);
            return;
        }
        setError(null);
        setFiles(next);
    }

    function removePicked(index: number) {
        setFiles((prev) => prev.filter((_, i) => i !== index));
    }

    // ---------- Earlier messages ----------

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

    /** A message with files can have its text cleared. One without must keep some text. */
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
        if (!await confirm(`Delete this message for everyone?${detail}`)) return;
        setError(null);
        try {
            await deleteMessage(message);
            setMessages((prev) => prev.filter((m) => m.id !== message.id));
            await onActivity();
        } catch (err) {
            setError(getErrorMessage(err));
        }
    }

    const canSend = Boolean(draft.trim()) || files.length > 0;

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
                        const attachments = message.attachments ?? [];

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

                                {attachments.length > 0 && <AttachmentList attachments={attachments} />}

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
                                    message.body && <p className="bubble__text">{message.body}</p>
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
                                                disabled={savingEdit || !canSaveEdit(message)}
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

            <form className="thread__compose-wrap" onSubmit={handleSubmit}>
                {files.length > 0 && (
                    <ul className="list-reset picked-files" aria-label="Files to send">
                        {files.map((file, index) => (
                            <li key={`${file.name}-${index}`} className="picked-file">
                                <span className="picked-file__name">{file.name}</span>
                                <span className="muted">{formatSize(file.size)}</span>
                                <button
                                    type="button"
                                    className="store-chip__remove"
                                    aria-label={`Remove ${file.name}`}
                                    disabled={busy === 'send'}
                                    onClick={() => removePicked(index)}
                                >
                                    <CloseIcon />
                                </button>
                            </li>
                        ))}
                    </ul>
                )}

                <div className="thread__compose">
                    <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept={ACCEPT}
                        hidden
                        onChange={handlePick}
                    />
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy === 'send' || files.length >= MAX_FILES}
                        aria-label={`Attach files, up to ${MAX_FILES}`}
                        onClick={() => fileInputRef.current?.click()}
                    >
                        Attach
                    </Button>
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
                    <Button type="submit" loading={busy === 'send'} disabled={!canSend}>
                        Send
                    </Button>
                </div>
            </form>
        </Card>
    );
}
