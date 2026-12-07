import * as Dialog from '@radix-ui/react-dialog';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShareIcon } from '../../components/icons';
import { Alert, Button, DialogCloseButton, FormField, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAsyncData } from '../../lib/useAsyncData';
import { useHouseholds } from '../households/useHouseholds';
import { loadInbox, sendMessage, type SharedKind } from './messagesApi';

const KIND_WORDS: Record<SharedKind, string> = { recipe: 'recipe', list: 'list', event: 'event' };

interface Props {
    kind: SharedKind;
    id: string;
    title: string;
    /** A smaller button, for rows of actions. */
    size?: 'sm' | 'md';
}

/**
 * Share a recipe, list or event into a conversation as a card that opens it
 * (messaging_plus_phase42.sql: the database checks you can see it and reads
 * its title itself). Whoever opens the card still needs access to the item.
 */
export function ShareDialog({ kind, id, title, size = 'sm' }: Props) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button variant="ghost" size={size}>
                    <ShareIcon /> Share
                </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Share {title}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Sends the {KIND_WORDS[kind]} as a card that opens it. People outside this household see the name but can't open it.
                    </Dialog.Description>
                    {open && <ShareForm kind={kind} id={id} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function ShareForm({ kind, id }: { kind: SharedKind; id: string }) {
    const { households, loading: householdsLoading } = useHouseholds();
    const load = useCallback(
        () => (householdsLoading ? Promise.resolve(null) : loadInbox(new Map(households.map((h) => [h.id, h.name])))),
        [households, householdsLoading],
    );
    const inbox = useAsyncData(['share-inbox', householdsLoading, households.map((h) => h.id).join(',')], load);
    const [conversationId, setConversationId] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [sentTo, setSentTo] = useState<{ id: string; label: string } | null>(null);
    const items = inbox.data ?? [];

    async function send() {
        if (!conversationId) return;
        setBusy(true);
        setError(null);
        try {
            await sendMessage(conversationId, note.trim(), [], { share: { kind, id } });
            setSentTo({ id: conversationId, label: items.find((i) => i.id === conversationId)?.label ?? 'the conversation' });
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    if (sentTo) {
        return (
            <Stack gap="md">
                <Alert tone="success">Shared in {sentTo.label}.</Alert>
                <div className="dialog__actions">
                    <Link to={`/messages/${sentTo.id}`} className="btn btn--secondary btn--md">
                        Open the conversation
                    </Link>
                    <Dialog.Close asChild>
                        <Button>Done</Button>
                    </Dialog.Close>
                </div>
            </Stack>
        );
    }

    return (
        <Stack gap="md">
            {inbox.error && <Alert tone="error">{inbox.error}</Alert>}
            {!inbox.data ? (
                <Spinner />
            ) : items.length === 0 ? (
                <p className="muted">You have no conversations yet. Start one on the Messages page.</p>
            ) : (
                <fieldset className="share-to">
                    <legend className="field__label">Send to</legend>
                    <div className="share-to__list">
                        {items.map((item) => (
                            <label key={item.id} className="share-option">
                                <input type="radio" name="shareTo" value={item.id} checked={conversationId === item.id} onChange={() => setConversationId(item.id)} />
                                <span>{item.label}</span>
                            </label>
                        ))}
                    </div>
                </fieldset>
            )}
            <FormField label="Add a note (optional)" htmlFor="shareNote">
                <textarea id="shareNote" className="input" rows={2} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} />
            </FormField>
            {error && <Alert tone="error">{error}</Alert>}
            <div className="dialog__actions">
                <Dialog.Close asChild>
                    <Button variant="secondary">Cancel</Button>
                </Dialog.Close>
                <Button loading={busy} disabled={!conversationId} onClick={() => void send()}>
                    Send
                </Button>
            </div>
        </Stack>
    );
}
