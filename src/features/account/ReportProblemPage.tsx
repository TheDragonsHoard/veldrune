import { useState } from 'react';
import { Alert, Button, FormField, Input, Page, Select, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMomentDateTime, formatMonthDayYear } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { useHouseholds } from '../households';
import {
    fetchMyIssueReplies,
    fetchMyIssues,
    notifyAdminsOfReporterReply,
    replyToMyIssue,
    reportIssue,
    type MyIssue,
    type MyIssueReply,
} from '../admin/adminApi';

function deliveryLabel(delivery: MyIssueReply['delivery']): string {
    if (delivery === 'delivered') return 'Delivered';
    if (delivery === 'sent') return 'Sent';
    if (delivery === 'failed') return 'Email failed';
    if (delivery === 'skipped') return 'In the app only';
    return '';
}

function ReportThread({
    issueId,
    replies,
    status,
    onReplied,
}: {
    issueId: string;
    replies: MyIssueReply[];
    status: MyIssue['status'];
    onReplied: () => Promise<void>;
}) {
    const [open, setOpen] = useState(false);
    const [body, setBody] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    async function send() {
        if (body.trim().length === 0) return;
        setBusy(true);
        setError(null);
        try {
            const eventId = await replyToMyIssue(issueId, body);
            setBody('');
            setOpen(false);
            setNotice(
                status === 'resolved'
                    ? 'Sent. This report is back in the team’s queue.'
                    : 'Sent to the team.',
            );
            await onReplied();
            try {
                const emailed = await notifyAdminsOfReporterReply(eventId);
                if (emailed > 0) setNotice('Sent. The team was emailed as well.');
            } catch {
                // The message is in the queue already; the email is a courtesy.
            }
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
            {notice && <p className="report-replies__meta muted">{notice}</p>}
            {replies.length > 0 && (
                <ol className="report-replies">
                    {replies.map((reply, index) => (
                        <li key={`${reply.created_at}-${index}`} className="report-replies__item">
                            <p className="report-replies__label muted">
                                {reply.kind === 'reporter' ? 'You' : 'Veldrune Support'}
                            </p>
                            <p className="report-replies__body">{reply.body}</p>
                            <p className="report-replies__meta muted">
                                {formatMomentDateTime(reply.created_at)}
                                {reply.kind === 'reply' && reply.delivery && <> · {deliveryLabel(reply.delivery)}</>}
                            </p>
                        </li>
                    ))}
                </ol>
            )}

            {open ? (
                <div className="report-reply-form">
                    <label className="admin-action__field">
                        <span className="admin-action__label">Add to this report</span>
                        <textarea
                            className="input admin-action__body"
                            rows={3}
                            maxLength={4000}
                            value={body}
                            onChange={(e) => setBody(e.target.value)}
                        />
                    </label>
                    {error && <p className="admin-action__error">{error}</p>}
                    <div className="admin-action__buttons">
                        <Button size="sm" loading={busy} disabled={body.trim().length === 0} onClick={() => void send()}>
                            Send message
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                            Cancel
                        </Button>
                    </div>
                </div>
            ) : (
                <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
                    Reply
                </Button>
            )}
        </>
    );
}

/**
 * "Report a problem" (admin_dashboard_phase9, Dec 7, 2026): the person's side of
 * the support queue. A report carries their household and a short description,
 * and its status is theirs to watch: open, in progress, resolved. Replies arrive
 * as notifications, not by reading the internal thread.
 */
export function ReportProblemPage() {
    const { households, loading: loadingHouses } = useHouseholds();
    const issues = useAsyncData(['my-issues'], fetchMyIssues);
    const replies = useAsyncData(['my-issue-replies'], fetchMyIssueReplies);

    // Null means "not chosen yet": default to their first household, while an
    // empty string means they deliberately chose "No household".
    const [householdId, setHouseholdId] = useState<string | null>(null);
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [category, setCategory] = useState('bug');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [sent, setSent] = useState(false);

    const household = householdId === null ? (households[0]?.id ?? '') : householdId;
    const ready = title.trim().length >= 3 && description.trim().length >= 10;

    async function send() {
        if (!ready) return;
        setBusy(true);
        setError(null);
        try {
            await reportIssue(household || null, title, description, category);
            setTitle('');
            setDescription('');
            setSent(true);
            await issues.refresh();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Page
            eyebrow="Your profile"
            title="Report a problem"
            purpose="Tell us what went wrong. We'll reply in your notifications."
            frame="read"
        >
            {sent && <Alert tone="success">Thank you. Your report is in the queue.</Alert>}
            {error && <Alert tone="error">{error}</Alert>}

            <form
                className="section__form"
                onSubmit={(e) => {
                    e.preventDefault();
                    void send();
                }}
            >
                <Stack>
                    {loadingHouses ? (
                        <Spinner />
                    ) : households.length > 0 ? (
                        <FormField label="Household (optional)" htmlFor="report-household">
                            <Select
                                id="report-household"
                                value={household}
                                onChange={(e) => setHouseholdId(e.target.value)}
                            >
                                <option value="">No household (account only)</option>
                                {households.map((house) => (
                                    <option key={house.id} value={house.id}>
                                        {house.name}
                                    </option>
                                ))}
                            </Select>
                        </FormField>
                    ) : (
                        <p className="muted">You are not in a household, so this goes to Veldrune Support from your account alone.</p>
                    )}
                    <FormField label="What is it about?" htmlFor="report-category">
                        <Select
                            id="report-category"
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                        >
                            <option value="bug">Something is broken</option>
                            <option value="account">Sign-in and account</option>
                            <option value="calendar">Calendar</option>
                            <option value="billing">Budget and billing</option>
                            <option value="data">Missing or wrong data</option>
                            <option value="other">Something else</option>
                        </Select>
                    </FormField>
                    <FormField label="What went wrong?" htmlFor="report-title" hint="A few words, like “Shopping total is wrong”.">
                        <Input id="report-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
                    </FormField>
                    <FormField label="What happened?" htmlFor="report-description" hint="At least a sentence. Don't paste passwords or anything private you don't want read.">
                        <textarea
                            id="report-description"
                            className="input admin-action__body"
                            rows={5}
                            maxLength={4000}
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                        />
                    </FormField>
                    <Button type="submit" loading={busy} disabled={!ready}>
                        Send the report
                    </Button>
                    <p className="muted">
                        {household
                            ? 'Your household’s name and your words go to the people who run Veldrune. Nothing else from your household is attached.'
                            : 'Your words go to the people who run Veldrune. Nothing else from your account is attached.'}
                    </p>
                </Stack>
            </form>

            <section className="admin-section">
                <h2 className="admin-section__title">Your reports</h2>
                {issues.error && <Alert tone="error">{issues.error}</Alert>}
                {issues.loading && !issues.data && <Spinner />}
                {issues.data && issues.data.length === 0 && <p className="muted">You haven&rsquo;t reported anything.</p>}
                {replies.error && <Alert tone="error">{replies.error}</Alert>}
                <ul className="admin-list">
                    {(issues.data ?? []).map((issue) => (
                        <li key={issue.id} className="admin-row admin-row--stack">
                            <span className="admin-row__main">{issue.title}</span>
                            <span className="admin-row__meta muted">
                                {issue.status.replace('_', ' ')} · {formatMonthDayYear(issue.created_at)}
                            </span>
                            <ReportThread
                                issueId={issue.id}
                                status={issue.status}
                                replies={(replies.data ?? []).filter((r) => r.issue_id === issue.id)}
                                onReplied={async () => {
                                    await replies.refresh();
                                    await issues.refresh();
                                }}
                            />
                        </li>
                    ))}
                </ul>
            </section>
        </Page>
    );
}
