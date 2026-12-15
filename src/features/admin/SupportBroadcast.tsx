import { useState } from 'react';
import { Alert, Button, FormField, Input, Select } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAsyncData } from '../../lib/useAsyncData';
import { adminBroadcast, fetchAdminAudience, fetchAdminHouseholds, type AdminHousehold } from './adminApi';

/**
 * One notice to a household or to everyone with a sign-in
 * (support_inbox_phase13). Nothing is sent until the count is shown and the
 * admin confirms; the send needs a reason and is written to the audit log.
 */
export function SupportBroadcast() {
    // Households are found by search, never listed in full (stage3b_admin_gaps).
    const [find, setFind] = useState('');
    const households = useAsyncData(['admin-households', find, false], () => fetchAdminHouseholds(find, false), undefined, {
        enabled: find.trim().length >= 2,
    });
    const [audience, setAudience] = useState('all');
    const [chosen, setChosen] = useState<AdminHousehold | null>(null);
    const choices = [
        ...(chosen ? [chosen] : []),
        ...(find.trim().length >= 2 ? (households.data ?? []).filter((house) => house.id !== chosen?.id) : []),
    ];
    const [title, setTitle] = useState('');
    const [body, setBody] = useState('');
    const [reason, setReason] = useState('');
    const [reviewing, setReviewing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [sent, setSent] = useState<number | null>(null);

    const household = audience === 'all' ? null : audience;
    const count = useAsyncData(
        ['admin-audience', audience],
        () => fetchAdminAudience(household),
        undefined,
        { staleTime: 30_000 },
    );

    const ready = title.trim().length >= 3 && body.trim().length >= 10 && reason.trim().length >= 10;

    async function send() {
        if (!ready) return;
        setBusy(true);
        setError(null);
        try {
            const reached = await adminBroadcast(household, title, body, reason);
            setSent(reached);
            setReviewing(false);
            setTitle('');
            setBody('');
            setReason('');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="admin-section">
            <h2 className="admin-section__title">Send a notice</h2>
            <p className="muted">
                A message in the bell (and on phones, if they allow it) for one household or for everyone with a
                sign-in. You will see how many people it reaches before anything is sent.
            </p>

            {sent !== null && <Alert tone="success">Sent to {sent} people.</Alert>}
            {error && <Alert tone="error">{error}</Alert>}

            <div className="admin-filters">
                <FormField label="Find a household" htmlFor="broadcast-find" hint="Name, id or Host's email, then pick it under Who.">
                    <Input id="broadcast-find" type="search" value={find} onChange={(e) => setFind(e.target.value)} />
                </FormField>
                <FormField label="Who" htmlFor="broadcast-audience">
                    <Select
                        id="broadcast-audience"
                        value={audience}
                        onChange={(e) => {
                            setAudience(e.target.value);
                            setChosen(choices.find((house) => house.id === e.target.value) ?? null);
                            setReviewing(false);
                            setSent(null);
                        }}
                    >
                        <option value="all">Everyone with a sign-in</option>
                        {choices.map((house: AdminHousehold) => (
                            <option key={house.id} value={house.id}>
                                {house.name}
                            </option>
                        ))}
                    </Select>
                </FormField>
                <p className="admin-meta">
                    {count.loading && !count.data
                        ? 'Counting…'
                        : `${count.data ?? 0} ${(count.data ?? 0) === 1 ? 'person' : 'people'}`}
                </p>
            </div>

            <FormField label="Title" htmlFor="broadcast-title">
                <Input
                    id="broadcast-title"
                    value={title}
                    maxLength={120}
                    placeholder="Short and specific"
                    onChange={(e) => {
                        setTitle(e.target.value);
                        setReviewing(false);
                    }}
                />
            </FormField>
            <FormField label="Message" htmlFor="broadcast-body">
                <textarea
                    id="broadcast-body"
                    className="input admin-action__body"
                    rows={4}
                    maxLength={2000}
                    value={body}
                    onChange={(e) => {
                        setBody(e.target.value);
                        setReviewing(false);
                    }}
                />
            </FormField>
            <label className="admin-action__field">
                <span className="admin-action__label">Reason (kept in the audit log)</span>
                <Input
                    value={reason}
                    placeholder="At least 10 characters"
                    onChange={(e) => {
                        setReason(e.target.value);
                        setReviewing(false);
                    }}
                />
            </label>

            {reviewing ? (
                <div className="admin-action">
                    <p className="admin-action__note">
                        This will send “{title.trim()}” to {count.data ?? 0}{' '}
                        {(count.data ?? 0) === 1 ? 'person' : 'people'}. It cannot be taken back.
                    </p>
                    <div className="admin-action__buttons">
                        <Button size="sm" loading={busy} disabled={!ready || (count.data ?? 0) === 0} onClick={() => void send()}>
                            Send to {count.data ?? 0}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setReviewing(false)}>
                            Cancel
                        </Button>
                    </div>
                </div>
            ) : (
                <Button
                    size="sm"
                    variant="secondary"
                    disabled={!ready || (count.data ?? 0) === 0}
                    onClick={() => setReviewing(true)}
                >
                    Review and send…
                </Button>
            )}
        </section>
    );
}
