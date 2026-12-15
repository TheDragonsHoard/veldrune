import { useDeferredValue, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Page, Select, Spinner, Stack, Tabs } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMomentDateTime, formatMonthDayYear } from '../../lib/dates';
import { useAsyncData } from '../../lib/useAsyncData';
import { useAuth } from '../auth';
import { useHouseholds } from '../households';
import {
    REQUEST_CATEGORIES,
    fetchBoard,
    fetchMyRequests,
    fetchRequestThread,
    fetchSimilarRequests,
    removeScreenshots,
    requestCategoryLabel,
    requestStatusLabel,
    screenshotProblem,
    submitRequest,
    uploadScreenshot,
    voteForRequest,
    type BoardRequest,
    type MyRequest,
} from './requestsApi';

type TabKey = 'board' | 'yours' | 'new';
const TABS: { key: TabKey; label: string }[] = [
    { key: 'board', label: 'Ideas' },
    { key: 'yours', label: 'Yours' },
    { key: 'new', label: 'Request a feature' },
];

function parseTab(value: string | null): TabKey {
    return TABS.some((tab) => tab.key === value) ? (value as TabKey) : 'board';
}

/**
 * Feature requests (stage4_feature_requests): ask for something, see what
 * others asked for, and vote. Other people see a public request's title,
 * status and votes only; the description stays with the author, their
 * household if they chose one, and Veldrune Support.
 */
export function FeatureRequestsPage() {
    const [params, setParams] = useSearchParams();
    const tab = parseTab(params.get('tab'));

    function setParam(key: string, value: string) {
        const next = new URLSearchParams(params);
        if (value) next.set(key, value);
        else next.delete(key);
        setParams(next, { replace: true });
    }

    return (
        <Page
            eyebrow="Your profile"
            title="Feature requests"
            purpose="Ask for something Veldrune doesn't do yet, and vote for what others asked."
            frame="read"
        >
            <Tabs label="Feature requests" items={TABS} value={tab} onChange={(key) => setParam('tab', key === 'board' ? '' : key)}>
                {tab === 'board' && <Board sort={params.get('sort') === 'new' ? 'new' : 'top'} onSort={(s) => setParam('sort', s === 'top' ? '' : s)} />}
                {tab === 'yours' && <YourRequests />}
                {tab === 'new' && <RequestForm onSent={() => setParam('tab', 'yours')} />}
            </Tabs>
        </Page>
    );
}

function VoteButton({ request, onVoted }: { request: Pick<BoardRequest, 'id' | 'my_vote' | 'votes'>; onVoted: () => Promise<void> }) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function toggle() {
        setBusy(true);
        setError(null);
        try {
            await voteForRequest(request.id, !request.my_vote);
            await onVoted();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <>
            <Button size="sm" variant={request.my_vote ? 'primary' : 'secondary'} loading={busy} aria-pressed={request.my_vote} onClick={() => void toggle()}>
                {request.my_vote ? 'Voted' : 'Vote'} · {request.votes}
            </Button>
            {error && <p className="field__error">{error}</p>}
        </>
    );
}

function Board({ sort, onSort }: { sort: 'top' | 'new'; onSort: (sort: 'top' | 'new') => void }) {
    const board = useAsyncData(['feature-board', sort], () => fetchBoard(sort, ''));

    return (
        <Stack>
            <p className="muted">
                Everyone signed in sees these titles, their status and their votes. Who asked, and what they wrote, stay
                private. Voting tells you when the status changes.
            </p>
            <div className="admin-chips" role="group" aria-label="Order">
                <button type="button" className="admin-chip" aria-pressed={sort === 'top'} onClick={() => onSort('top')}>
                    Most votes
                </button>
                <button type="button" className="admin-chip" aria-pressed={sort === 'new'} onClick={() => onSort('new')}>
                    Newest
                </button>
            </div>
            {board.error && <Alert tone="error">{board.error}</Alert>}
            {board.loading && !board.data && <Spinner />}
            {board.data && board.data.length === 0 && (
                <p className="empty-line">No public requests yet. Be the first: choose Request a feature.</p>
            )}
            <ul className="admin-list request-board">
                {(board.data ?? []).map((request) => (
                    <li key={request.id} className="admin-row admin-row--stack">
                        <div>
                            <span className="admin-row__main">{request.title}</span>{' '}
                            <span className="admin-badge">{requestStatusLabel(request.status)}</span>
                        </div>
                        <div className="admin-actions">
                            <VoteButton request={request} onVoted={board.refresh} />
                        </div>
                    </li>
                ))}
            </ul>
        </Stack>
    );
}

function RequestThread({ id }: { id: string }) {
    const thread = useAsyncData(['feature-request-thread', id], () => fetchRequestThread(id));
    if (thread.loading && !thread.data) return <Spinner />;
    if (thread.error) return <Alert tone="error">{thread.error}</Alert>;
    if (!thread.data || thread.data.length === 0) return <p className="muted">No news yet. You'll get a notification when there is.</p>;
    return (
        <ol className="report-replies">
            {thread.data.map((event) => (
                <li key={event.id} className="report-replies__item">
                    <p className="report-replies__label muted">Veldrune Support</p>
                    <p className="report-replies__body">
                        {event.kind === 'status' && event.status ? `Status: ${requestStatusLabel(event.status)}. ` : ''}
                        {event.body}
                    </p>
                    <p className="report-replies__meta muted">{formatMomentDateTime(event.created_at)}</p>
                </li>
            ))}
        </ol>
    );
}

function YourRequestRow({ request }: { request: MyRequest }) {
    const [open, setOpen] = useState(false);
    return (
        <li className="admin-row admin-row--stack">
            <div>
                <span className="admin-row__main">{request.title}</span>{' '}
                <span className="admin-badge">{requestStatusLabel(request.status)}</span>
            </div>
            <span className="admin-row__meta muted">
                {requestCategoryLabel(request.category)} · {request.is_public ? 'Title public' : 'Private'}
                {request.household_name ? ` · Shared with ${request.household_name}` : ''} · {request.votes}{' '}
                {request.votes === 1 ? 'vote' : 'votes'} · {formatMonthDayYear(request.created_at)}
                {request.mine ? '' : ' · Asked by someone in your household'}
            </span>
            {request.merged_into_title && (
                <span className="admin-row__meta">Merged into “{request.merged_into_title}”, with its votes.</span>
            )}
            <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
                {open ? 'Hide details' : 'Details and replies'}
            </Button>
            {open && (
                <div className="request-details">
                    <p className="report-replies__body">{request.description}</p>
                    <RequestThread id={request.id} />
                </div>
            )}
        </li>
    );
}

function YourRequests() {
    const mine = useAsyncData(['my-feature-requests'], fetchMyRequests);
    return (
        <Stack>
            <p className="muted">What you asked for, and what people in your households shared with the household.</p>
            {mine.error && <Alert tone="error">{mine.error}</Alert>}
            {mine.loading && !mine.data && <Spinner />}
            {mine.data && mine.data.length === 0 && <p className="empty-line">Nothing asked for yet.</p>}
            <ul className="admin-list">
                {(mine.data ?? []).map((request) => (
                    <YourRequestRow key={request.id} request={request} />
                ))}
            </ul>
        </Stack>
    );
}

function RequestForm({ onSent }: { onSent: () => void }) {
    const { user } = useAuth();
    const { households, loading: loadingHouses } = useHouseholds();
    const [householdId, setHouseholdId] = useState('');
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [category, setCategory] = useState('other');
    const [isPublic, setIsPublic] = useState(true);
    const [file, setFile] = useState<File | null>(null);
    const [fileError, setFileError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const searchText = useDeferredValue(title.trim());
    const similar = useAsyncData(['similar-feature-requests', searchText], () => fetchSimilarRequests(searchText), undefined, {
        enabled: searchText.length >= 4,
    });

    const ready = title.trim().length >= 3 && description.trim().length >= 10 && !fileError;

    async function send() {
        if (!ready || !user) return;
        setBusy(true);
        setError(null);
        let path: string | null = null;
        try {
            if (file) path = await uploadScreenshot(user.id, file);
            await submitRequest({
                householdId: householdId || null,
                title,
                description,
                category,
                isPublic,
                screenshotPath: path,
            });
            onSent();
        } catch (err) {
            // Don't leave a picture behind for a request that wasn't saved
            if (path) await removeScreenshots([path]).catch(() => undefined);
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <form
            className="section__form"
            onSubmit={(e) => {
                e.preventDefault();
                void send();
            }}
        >
            <Stack>
                {error && <Alert tone="error">{error}</Alert>}
                <Alert tone="info">
                    Please don&rsquo;t include anyone else&rsquo;s private information: their name, health, messages or
                    anything they told you in confidence. Write about what Veldrune should do, not about a person.
                </Alert>
                <FormField label="What would you like?" htmlFor="request-title" hint="A few words, like “Share a shopping list by text”.">
                    <Input id="request-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
                </FormField>

                {searchText.length >= 4 && (similar.data ?? []).length > 0 && (
                    <section className="request-similar" aria-label="Similar requests">
                        <p>Already asked? Vote for it instead, and you&rsquo;ll hear when it changes.</p>
                        <ul className="admin-list">
                            {(similar.data ?? []).map((request) => (
                                <li key={request.id} className="admin-row">
                                    <span className="admin-row__main">
                                        {request.title} <span className="admin-badge">{requestStatusLabel(request.status)}</span>
                                    </span>
                                    <VoteButton request={request} onVoted={similar.refresh} />
                                </li>
                            ))}
                        </ul>
                    </section>
                )}

                <FormField label="Tell us more" htmlFor="request-description" hint="What would it help you do? At least a sentence.">
                    <textarea
                        id="request-description"
                        className="input admin-action__body"
                        rows={5}
                        maxLength={4000}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                    />
                </FormField>
                <FormField label="Part of Veldrune" htmlFor="request-category">
                    <Select id="request-category" value={category} onChange={(e) => setCategory(e.target.value)}>
                        {REQUEST_CATEGORIES.map((option) => (
                            <option key={option.key} value={option.key}>
                                {option.label}
                            </option>
                        ))}
                    </Select>
                </FormField>
                {loadingHouses ? (
                    <Spinner />
                ) : (
                    households.length > 0 && (
                        <FormField
                            label="Share with a household (optional)"
                            htmlFor="request-household"
                            hint="Its members can read this request and the replies."
                        >
                            <Select id="request-household" value={householdId} onChange={(e) => setHouseholdId(e.target.value)}>
                                <option value="">Just me</option>
                                {households.map((house) => (
                                    <option key={house.id} value={house.id}>
                                        {house.name}
                                    </option>
                                ))}
                            </Select>
                        </FormField>
                    )
                )}
                <label className="share-option">
                    <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
                    <span>Show the title on the public board so others can vote for it</span>
                </label>
                <FormField
                    label="Screenshot (optional)"
                    htmlFor="request-screenshot"
                    hint="PNG, JPEG or WebP, up to 2 MB. Only you and Veldrune Support see it, and it is removed after 90 days."
                    error={fileError ?? undefined}
                >
                    <Input
                        id="request-screenshot"
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={(e) => {
                            const chosen = e.target.files?.[0] ?? null;
                            setFile(chosen);
                            setFileError(chosen ? screenshotProblem(chosen) : null);
                        }}
                    />
                </FormField>
                <Button type="submit" loading={busy} disabled={!ready}>
                    Send the request
                </Button>
            </Stack>
        </form>
    );
}
