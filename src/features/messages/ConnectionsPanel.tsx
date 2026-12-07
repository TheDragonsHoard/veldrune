import { useEffect, useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Row, RowList, useConfirm } from '../../components/ui';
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
        <>
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            <section className="section">
                <div className="section-head">
                    <h2 className="section-head__title">Your code</h2>
                    <span className="section-head__figure">Share it</span>
                </div>
                <p className="section__note">
                    Your email stays private. People only see your name, and only after you connect.
                </p>
                <div className="connect-row">
                    <span className="connect-code">{handle ?? '…'}</span>
                    <Button variant="secondary" size="sm" disabled={!handle} onClick={() => void copyCode()}>
                        {copied ? 'Copied' : 'Copy code'}
                    </Button>
                </div>

                <form className="section__form invite-form" onSubmit={(e) => void handleRequest(e)}>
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
            </section>

            {incoming.length > 0 && (
                <section className="section">
                    <div className="section-head">
                        <h2 className="section-head__title">Requests for you</h2>
                        <span className="section-head__figure">{incoming.length}</span>
                    </div>
                    <RowList label="Connection requests">
                        {incoming.map((row) => (
                            <Row
                                key={row.connection_id}
                                title={row.display_name}
                                actions={
                                    <>
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            loading={busy === row.connection_id}
                                            onClick={() => void respond(row.connection_id, false)}
                                        >
                                            Decline
                                        </Button>
                                        <Button
                                            size="sm"
                                            loading={busy === row.connection_id}
                                            onClick={() => void respond(row.connection_id, true)}
                                        >
                                            Accept
                                        </Button>
                                    </>
                                }
                            />
                        ))}
                    </RowList>
                </section>
            )}

            <section className="section">
                <div className="section-head">
                    <h2 className="section-head__title">Connected</h2>
                    <span className="section-head__figure">{accepted.length}</span>
                </div>
                {accepted.length === 0 ? (
                    <p className="empty-line">No connections yet. Share your code, or enter someone else's.</p>
                ) : (
                    <RowList label="Connections">
                        {accepted.map((row) => (
                            <Row
                                key={row.connection_id}
                                title={row.display_name}
                                actions={
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        loading={busy === row.connection_id}
                                        onClick={() => void remove(row)}
                                    >
                                        Remove
                                    </Button>
                                }
                            />
                        ))}
                    </RowList>
                )}

                {outgoing.length > 0 && (
                    <>
                        <div className="section-head section-head--sub">
                            <h3 className="section-head__title">Waiting for a reply</h3>
                        </div>
                        <RowList label="Requests waiting for a reply">
                            {outgoing.map((row) => (
                                <Row
                                    key={row.connection_id}
                                    title={row.display_name}
                                    actions={
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            loading={busy === row.connection_id}
                                            onClick={() => void remove(row)}
                                        >
                                            Cancel request
                                        </Button>
                                    }
                                />
                            ))}
                        </RowList>
                    </>
                )}
            </section>
        </>
    );
}
