import { useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent, type RefObject } from 'react';
import { CloseIcon } from '../../components/icons';
import { Button } from '../../components/ui';
import { ACCEPT, MAX_FILES, checkFiles, formatSize } from './attachmentsApi';
import { previewOf, type Message } from './messagesApi';

interface Props {
    /** The message being replied to, shown above the box. */
    replyTo: Message | null;
    onCancelReply: () => void;
    nameOf: (personId: string) => string;
    /** Sends; resolves true when it went, so the box clears. */
    onSend: (body: string, files: File[]) => Promise<boolean>;
    /** Called as someone types, for "is typing". */
    onTyping: () => void;
    onError: (message: string | null) => void;
    /** The text box, so Reply can focus it. */
    inputRef: RefObject<HTMLTextAreaElement | null>;
}

/** Writing a message: the reply being made, files to send, and the text box. Enter sends. */
export function Composer({ replyTo, onCancelReply, nameOf, onSend, onTyping, onError, inputRef }: Props) {
    const [draft, setDraft] = useState('');
    const [files, setFiles] = useState<File[]>([]);
    const [sending, setSending] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const canSend = Boolean(draft.trim()) || files.length > 0;

    async function send() {
        const body = draft.trim();
        if ((!body && files.length === 0) || sending) return;
        const problem = checkFiles(files);
        if (problem) {
            onError(problem);
            return;
        }
        setSending(true);
        const sent = await onSend(body, files);
        setSending(false);
        if (sent) {
            setDraft('');
            setFiles([]);
        }
    }

    function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        void send();
    }

    // Enter sends. Shift+Enter starts a new line. Escape drops the reply.
    function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            void send();
        } else if (e.key === 'Escape' && replyTo) {
            e.preventDefault();
            onCancelReply();
        }
    }

    function handleDraft(text: string) {
        setDraft(text);
        if (text.trim()) onTyping();
    }

    function handlePick(e: ChangeEvent<HTMLInputElement>) {
        const picked = Array.from(e.target.files ?? []);
        e.target.value = ''; // so picking the same file again still fires
        if (picked.length === 0) return;
        const next = [...files, ...picked];
        const problem = checkFiles(next);
        if (problem) {
            onError(problem);
            return;
        }
        onError(null);
        setFiles(next);
    }

    return (
        <form className="thread__compose-wrap" onSubmit={handleSubmit}>
            {replyTo && (
                <div className="reply-bar">
                    <span className="reply-bar__text">
                        Replying to <strong>{nameOf(replyTo.sender_id)}</strong>: {previewOf(replyTo)}
                    </span>
                    <button type="button" className="store-chip__remove" aria-label="Don't reply to that message" onClick={onCancelReply}>
                        <CloseIcon />
                    </button>
                </div>
            )}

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
                                disabled={sending}
                                onClick={() => setFiles((prev) => prev.filter((_, i) => i !== index))}
                            >
                                <CloseIcon />
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <div className="thread__compose">
                <input ref={fileInputRef} type="file" multiple accept={ACCEPT} hidden onChange={handlePick} />
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={sending || files.length >= MAX_FILES}
                    aria-label={`Attach files, up to ${MAX_FILES}`}
                    onClick={() => fileInputRef.current?.click()}
                >
                    Attach
                </Button>
                <textarea
                    ref={inputRef}
                    className="input thread__input"
                    rows={2}
                    maxLength={4000}
                    placeholder="Write a message. Enter sends, Shift+Enter adds a line."
                    aria-label={replyTo ? `Reply to ${nameOf(replyTo.sender_id)}` : 'Message'}
                    value={draft}
                    onChange={(e) => handleDraft(e.target.value)}
                    onKeyDown={handleKeyDown}
                />
                <Button type="submit" loading={sending} disabled={!canSend}>
                    Send
                </Button>
            </div>
        </form>
    );
}
