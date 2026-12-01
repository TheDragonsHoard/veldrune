import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, Card, FormField, Input, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import {
    fetchMyHandle,
    removeConnection,
    requestConnection,
    respondConnection,
    type ConnectionRow,
} from './messagesApi';

interface ConnectionsPanelProps {
    connections: ConnectionRow[];
    onChanged: () => Promise<void>;
}

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

export function ConnectionsPanel({ connections, onChanged }: ConnectionsPanelProps) {
    const confirm = useConfirm();
    const [handle, setHandle] = useState<string | null>(null);
    const [code, setCode] = useState('');
    const [copied, setCopied] = useState(false);
    const [busy, setBusy] = useState<string | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);

    useEffect(() => {
        fetchMyHandle()
            .then(setHandle)
            .catch((err) => setNotice({ tone: 'error', text: getErrorMessage(err) }));
    }, []);

    const incoming = connections.filter((c) => c.status === 'pending' && c.incoming);
    const outgoing = connections.filter((c) => c.status === 'pending' && !c.incoming);
    const accepted = connections.filter((c) => c.status === 'accepted');

    async function copyCode() {
        if (!handle) return;
        try {
            await navigator.clipboard.writeText(handle);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            setNotice({ tone: 'error', text: 'Could not copy. Select the code and copy it another way.' });
        }
    }

    async function handleRequest(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const trimmed = code.trim().toLowerCase();
        if (!trimmed) return;

        setBusy('request');
        setNotice(null);
        try {
            await requestConnection(trimmed);
            setCode('');
            setNotice({
                tone: 'success',
                text: "Request sent. If they already asked you, you're connected now.",
            });
            await onChanged();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    async function respond(id: string, accept: boolean) {
        setBusy(id);
        setNotice(null);
        try {
            await respondConnection(id, accept);
            await onChanged();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    async function remove(row: ConnectionRow) {
        const message =
            row.status === 'accepted'
                ? `Remove ${row.display_name}? You won't be able to message each other unless you share a household.`
                : 'Cancel this request?';
        if (!await confirm(message)) return;

        setBusy(row.connection_id);
        setNotice(null);
        try {
            await removeConnection(row.connection_id);
            await onChanged();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    return (
        <Stack gap="lg">
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            <Card elevated>
                <Stack gap="md">
                    <header className="page-heading">
                        <p className="eyebrow">Your code</p>
                        <h3>Share this so people can connect with you</h3>
                    </header>
                    <div className="row">
                        <span className="connect-code">{handle ?? '…'}</span>
                        <Button variant="secondary" size="sm" disabled={!handle} onClick={copyCode}>
                            {copied ? 'Copied' : 'Copy code'}
                        </Button>
                    </div>
                    <p className="muted">
                        Your email stays private. People only see your name, and only after you connect.
                    </p>

                    <form className="invite-form" onSubmit={handleRequest}>
                        <FormField label="Connect with a code" htmlFor="connectCode">
                            <Input
                                id="connectCode"
                                placeholder="vr-1a2b3c4d"
                                maxLength={20}
                                value={code}
                                onChange={(e) => setCode(e.target.value)}
                            />
                        </FormField>
                        <Button type="submit" loading={busy === 'request'} disabled={!code.trim()}>
                            Send request
                        </Button>
                    </form>
                </Stack>
            </Card>

            {incoming.length > 0 && (
                <Card>
                    <Stack gap="sm">
                        <p className="eyebrow">Requests for you</p>
                        <ul className="list-reset member-list">
                            {incoming.map((row) => (
                                <li key={row.connection_id} className="member-item">
                                    <span className="member-item__name">{row.display_name}</span>
                                    <span className="connect-actions">
                    <Button
                        variant="ghost"
                        size="sm"
                        loading={busy === row.connection_id}
                        onClick={() => respond(row.connection_id, false)}
                    >
                      Decline
                    </Button>
                    <Button
                        size="sm"
                        loading={busy === row.connection_id}
                        onClick={() => respond(row.connection_id, true)}
                    >
                      Accept
                    </Button>
                  </span>
                                </li>
                            ))}
                        </ul>
                    </Stack>
                </Card>
            )}

            <Card>
                <Stack gap="sm">
                    <p className="eyebrow">Connected</p>
                    {accepted.length === 0 ? (
                        <p className="muted">No connections yet. Share your code, or enter someone else's.</p>
                    ) : (
                        <ul className="list-reset member-list">
                            {accepted.map((row) => (
                                <li key={row.connection_id} className="member-item">
                                    <span className="member-item__name">{row.display_name}</span>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        loading={busy === row.connection_id}
                                        onClick={() => remove(row)}
                                    >
                                        Remove
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    )}

                    {outgoing.length > 0 && (
                        <>
                            <p className="eyebrow">Waiting for a reply</p>
                            <ul className="list-reset member-list">
                                {outgoing.map((row) => (
                                    <li key={row.connection_id} className="member-item">
                                        <span className="member-item__name">{row.display_name}</span>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            loading={busy === row.connection_id}
                                            onClick={() => remove(row)}
                                        >
                                            Cancel request
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        </>
                    )}
                </Stack>
            </Card>
        </Stack>
    );
}
