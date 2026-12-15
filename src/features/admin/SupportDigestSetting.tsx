import { useState, type FormEvent } from 'react';
import { Button, Input, Select } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMomentDateTime } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import {
    fetchMySupportDigest,
    fetchSupportDigestPreview,
    fetchSupportDigestStatus,
    checkSupportEmail,
    saveSupportWeeklyDay,
    sendSupportDigestNow,
    sendSupportRecapNow,
    sendTestSupportEmail,
    setMySupportDigest,
    type SupportDigestStatus,
} from '../notifications/supportDigestApi';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/**
 * The support summaries (support_digest_email_phase19): one choice per platform
 * admin, for the bell where they have a household and for the email where they
 * don't. On by default; turning it off stops the daily summary and the weekly
 * resolved recap alike.
 *
 * `manage` adds the admin-only controls (the Issues page): the last daily and
 * weekly runs, the weekday the recap goes out, a preview of the words, and the
 * channel choice for Send it now. `frame="profile"` uses Your profile's styles.
 */
export function SupportDigestSetting({
    manage = false,
    frame = 'admin',
}: {
    manage?: boolean;
    frame?: 'admin' | 'profile';
}) {
    const digest = useAsyncData(['my-support-digest'], fetchMySupportDigest, undefined, { staleTime: 5 * 60_000 });
    const status = useAsyncData(['support-digest-status'], fetchSupportDigestStatus, undefined, {
        staleTime: 0,
        enabled: manage,
    });
    const preview = useAsyncData(['support-digest-preview'], fetchSupportDigestPreview, undefined, {
        staleTime: 0,
        enabled: manage,
    });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const [reason, setReason] = useState('');
    const [bell, setBell] = useState(true);
    const [email, setEmail] = useState(true);
    const [sending, setSending] = useState(false);
    const [sendError, setSendError] = useState<string | null>(null);
    const [previewOpen, setPreviewOpen] = useState(false);
    const [dayReason, setDayReason] = useState('');
    const [dayNote, setDayNote] = useState<string | null>(null);
    const [dayError, setDayError] = useState<string | null>(null);
    const [savingDay, setSavingDay] = useState(false);
    const [recapReason, setRecapReason] = useState('');
    const [recapNote, setRecapNote] = useState<string | null>(null);
    const [recapError, setRecapError] = useState<string | null>(null);
    const [sendingRecap, setSendingRecap] = useState(false);
    const on = digest.data ?? true;

    async function toggle() {
        setBusy(true);
        setError(null);
        try {
            await setMySupportDigest(!on);
            await digest.refresh();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function sendNow() {
        if (reason.trim().length < 10 || (!bell && !email)) return;
        setSending(true);
        setSendError(null);
        try {
            const sent = await sendSupportDigestNow(reason, { bell, email });
            const parts: string[] = [];
            if (bell) parts.push(`${sent.bell} admin${sent.bell === 1 ? '' : 's'} told in the bell`);
            if (email) parts.push('the email sent to admins without a household');
            setNote(`Sent: ${parts.join('; ')}.`);
            setReason('');
            await Promise.all([digest.refresh(), status.refresh()]);
        } catch (err) {
            setSendError(getErrorMessage(err));
        } finally {
            setSending(false);
        }
    }

    async function sendRecap(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (recapReason.trim().length < 10) {
            setRecapError('Give a reason of at least 10 characters.');
            return;
        }
        setSendingRecap(true);
        setRecapError(null);
        try {
            const sent = await sendSupportRecapNow(recapReason);
            setRecapNote(`Sent: ${sent} admin${sent === 1 ? '' : 's'} told in the bell.`);
            setRecapReason('');
            await status.refresh();
        } catch (err) {
            setRecapError(getErrorMessage(err));
        } finally {
            setSendingRecap(false);
        }
    }

    async function saveDay(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const day = Number(new FormData(event.currentTarget).get('day'));
        if (dayReason.trim().length < 10) {
            setDayError('Give a reason of at least 10 characters.');
            return;
        }
        setSavingDay(true);
        setDayError(null);
        try {
            await saveSupportWeeklyDay(day, dayReason);
            setDayNote(`The recap now goes out on ${DAYS[day - 1]}.`);
            setDayReason('');
            await status.refresh();
        } catch (err) {
            setDayError(getErrorMessage(err));
        } finally {
            setSavingDay(false);
        }
    }

    return (
        <section className={frame === 'admin' ? 'admin-subsection' : 'section'}>
            <header className={frame === 'profile' ? 'section-head' : undefined}>
                <h2 className={frame === 'profile' ? 'section-head__title' : 'admin-subsection__title'}>
                    Daily summary
                </h2>
            </header>
            <p className={frame === 'admin' ? 'admin-action__note' : 'muted'}>
                Once a day, tell me how many support reports are waiting, and once a week what was resolved: in the
                bell where I belong to a household, by email to my sign-in address where I don&rsquo;t.
            </p>
            {manage && <Runs status={status.data} loading={status.loading} error={status.error} />}
            {manage && status.data && <EmailLine status={status.data} refresh={status.refresh} />}
            {note && <p className="admin-action__done">{note}</p>}
            {error && <p className={frame === 'admin' ? 'admin-action__error' : 'field__error'}>{error}</p>}
            <label className="share-option">
                <input type="checkbox" checked={on} disabled={busy || digest.loading} onChange={() => void toggle()} />
                <span>Send me the support summaries</span>
            </label>

            {manage && status.data && (
                <form className="admin-action" key={status.data.weekly_day} onSubmit={(e) => void saveDay(e)}>
                    <p className="admin-action__note">
                        The resolved recap goes out on this weekday, at 13:50 UTC.
                    </p>
                    <label className="admin-action__field">
                        <span className="admin-action__label">Weekday</span>
                        <Select name="day" defaultValue={String(status.data.weekly_day)}>
                            {DAYS.map((day, index) => (
                                <option key={day} value={index + 1}>
                                    {day}
                                </option>
                            ))}
                        </Select>
                    </label>
                    <label className="admin-action__field">
                        <span className="admin-action__label">Reason (kept in the audit log)</span>
                        <Input
                            value={dayReason}
                            placeholder="At least 10 characters"
                            onChange={(e) => setDayReason(e.target.value)}
                        />
                    </label>
                    {dayNote && <p className="admin-action__done">{dayNote}</p>}
                    {dayError && <p className="admin-action__error">{dayError}</p>}
                    <div className="admin-action__buttons">
                        <Button size="sm" variant="secondary" loading={savingDay} disabled={dayReason.trim().length < 10}>
                            Save the day
                        </Button>
                    </div>
                </form>
            )}

            {manage && (
                <div className="admin-action">
                    <p className="admin-action__note">
                        Run today&rsquo;s summary now, even if one already went out today. Choose where it goes.
                    </p>
                    {preview.data && (
                        <>
                            <Button
                                size="sm"
                                variant="ghost"
                                aria-expanded={previewOpen}
                                onClick={() => setPreviewOpen((open) => !open)}
                            >
                                {previewOpen ? 'Hide the preview' : 'Preview the words'}
                            </Button>
                            {previewOpen && (
                                <div className="admin-preview" role="region" aria-label="What the summary will say">
                                    <p className="admin-row__main">{preview.data.title}</p>
                                    <p className="admin-meta">{preview.data.body}</p>
                                    {preview.data.waiting === 0 && (
                                        <p className="admin-meta">Nothing is waiting, so a send would go out empty.</p>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                    <label className="share-option">
                        <input type="checkbox" checked={bell} onChange={(e) => setBell(e.target.checked)} />
                        <span>Bell notification for admins in a household</span>
                    </label>
                    <label className="share-option">
                        <input type="checkbox" checked={email} onChange={(e) => setEmail(e.target.checked)} />
                        <span>Email for admins without a household</span>
                    </label>
                    <label className="admin-action__field">
                        <span className="admin-action__label">Reason (kept in the audit log)</span>
                        <Input
                            value={reason}
                            placeholder="At least 10 characters"
                            onChange={(e) => setReason(e.target.value)}
                        />
                    </label>
                    {sendError && <p className="admin-action__error">{sendError}</p>}
                    <div className="admin-action__buttons">
                        <Button size="sm" loading={sending} disabled={reason.trim().length < 10 || (!bell && !email)}
                            onClick={() => void sendNow()}
                        >
                            Send it now
                        </Button>
                    </div>
                </div>
            )}

            {manage && (
                <form className="admin-action" onSubmit={(e) => void sendRecap(e)}>
                    <p className="admin-action__note">
                        Send the weekly resolved recap now, even off its day, to the bell and to admins without a household.
                    </p>
                    <label className="admin-action__field">
                        <span className="admin-action__label">Reason (kept in the audit log)</span>
                        <Input
                            value={recapReason}
                            placeholder="At least 10 characters"
                            onChange={(e) => setRecapReason(e.target.value)}
                        />
                    </label>
                    {recapNote && <p className="admin-action__done">{recapNote}</p>}
                    {recapError && <p className="admin-action__error">{recapError}</p>}
                    <div className="admin-action__buttons">
                        <Button
                            size="sm"
                            variant="secondary"
                            loading={sendingRecap}
                            disabled={recapReason.trim().length < 10}
                        >
                            Send the recap now
                        </Button>
                    </div>
                </form>
            )}
        </section>
    );
}

/** The last support email and its delivery, from support_settings and Resend. */
function EmailLine({
    status,
    refresh,
}: {
    status: SupportDigestStatus;
    refresh: () => Promise<unknown>;
}) {
    const [busy, setBusy] = useState<'test' | 'check' | null>(null);
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('');
    const [note, setNote] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function test() {
        if (reason.trim().length < 10) return;
        setBusy('test');
        setError(null);
        try {
            const to = await sendTestSupportEmail(reason);
            setNote(to ? `Test email sent to ${to}.` : 'Test email sent.');
            setOpen(false);
            setReason('');
            await refresh();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    async function check() {
        setBusy('check');
        setError(null);
        try {
            const answer = await checkSupportEmail();
            setNote(`The mail service says: ${answer.status ?? 'no record'}${answer.to ? ` to ${answer.to}` : ''}.`);
            await refresh();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    const at = status.last_email_at ? formatMomentDateTime(status.last_email_at) : null;
    return (
        <div className="admin-action">
            <p className="admin-meta">
                {at
                    ? `Last support email ${at} · ${status.last_email_kind ?? 'unknown'} · ${status.last_email_status ?? 'unknown'}${status.last_email_to ? ` · ${status.last_email_to}` : ''}.`
                    : 'No support email has gone out yet.'}
            </p>
            {status.last_email_detail && <p className="admin-meta">{status.last_email_detail}</p>}
            {note && <p className="admin-action__done">{note}</p>}
            {error && <p className="admin-action__error">{error}</p>}
            {open ? (
                <>
                    <p className="admin-action__note">Sends a test email to your own address.</p>
                    <label className="admin-action__field">
                        <span className="admin-action__label">Reason (kept in the audit log)</span>
                        <Input
                            value={reason}
                            placeholder="At least 10 characters"
                            onChange={(e) => setReason(e.target.value)}
                            autoFocus
                        />
                    </label>
                    <div className="admin-action__buttons">
                        <Button
                            size="sm"
                            variant="secondary"
                            loading={busy === 'test'}
                            disabled={reason.trim().length < 10}
                            onClick={() => void test()}
                        >
                            Send
                        </Button>
                        <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                                setOpen(false);
                                setReason('');
                                setError(null);
                            }}
                        >
                            Cancel
                        </Button>
                    </div>
                </>
            ) : (
                <div className="admin-action__buttons">
                    <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
                        Send a test email to me
                    </Button>
                    {at && (
                        <Button size="sm" variant="ghost" loading={busy === 'check'} onClick={() => void check()}>
                            Check delivery
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
}

/** The last daily and weekly runs, from the audit log. */
function Runs({
    status,
    loading,
    error,
}: {
    status: SupportDigestStatus | null;
    loading: boolean;
    error: string | null;
}) {
    if (error) return <p className="admin-action__error">{error}</p>;
    if (loading && !status) return <p className="admin-meta">Checking the last runs…</p>;
    if (!status) return <p className="admin-meta">Neither summary has run yet.</p>;

    const at = formatMomentDateTime(status.last_run_at);
    const who = status.last_run_by === 'System' ? 'by the morning job' : `by ${status.last_run_by}`;
    const told = status.last_bell > 0 ? ` · ${status.last_bell} told in the bell` : '';
    const manual = status.last_manual ? ' · sent by hand' : '';

    const weeklyAt = status.weekly_run_at ? formatMomentDateTime(status.weekly_run_at) : null;
    const weeklyWho =
        status.weekly_run_by === 'System' || !status.weekly_run_by ? 'by the weekly job' : `by ${status.weekly_run_by}`;
    const nextDaily = formatMomentDateTime(status.next_daily_at);
    const nextWeekly = formatMomentDateTime(status.next_weekly_at);

    return (
        <>
            <p className="admin-meta">Last daily run {at} {who}{told}{manual} · next {nextDaily}.</p>
            <p className="admin-meta">
                {weeklyAt
                    ? `Last weekly recap ${weeklyAt} ${weeklyWho} · ${status.weekly_resolved} resolved · ${status.weekly_bell} bell item${status.weekly_bell === 1 ? '' : 's'}`
                    : 'No weekly recap yet'}
                {' · next '}{nextWeekly}.
            </p>
        </>
    );
}
