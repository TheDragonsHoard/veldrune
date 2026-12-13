import { useMemo, useState } from 'react';
import { Alert, Button, Caps, Spinner, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { cn } from '../../../lib/cn';
import { formatCents } from '../../../lib/money';
import type { HouseholdMember } from '../../members/memberApi';
import { deleteHomeJob, undoHomeJob, useHomeJobs, type HomeJob, type HomeLogEntry } from './homeApi';
import { HomeDoneDialog, HomeJobDialog } from './HomeJobDialog';
import { HOME_SUGGESTIONS } from './homeLibrary';
import { describeEvery, dueLabel, dueState, formatDay, localToday, sortJobs, yearlyCost, type DueState } from './homeMath';

interface HomeTabProps {
    householdId: string;
    members: HouseholdMember[];
    myPersonId: string | null;
    canManage: boolean;
    showPoints: boolean;
}

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

const GROUPS: { state: DueState; label: string }[] = [
    { state: 'overdue', label: 'Overdue' },
    { state: 'due', label: 'Due now' },
    { state: 'soon', label: 'In the next 30 days' },
    { state: 'later', label: 'Later' },
    { state: 'paused', label: 'Paused' },
];

/** Chores > Home: jobs that come round every few months or once a year. */
export function HomeTab({ householdId, members, myPersonId, canManage, showPoints }: HomeTabProps) {
    const { jobs, log, loading, error } = useHomeJobs(householdId);
    const confirm = useConfirm();
    const [notice, setNotice] = useState<Notice | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [openHistory, setOpenHistory] = useState<string | null>(null);
    const [showSuggestions, setShowSuggestions] = useState(false);
    const today = localToday();

    const names = useMemo(() => new Map(members.map((m) => [m.person_id, m.display_name])), [members]);
    const logByJob = useMemo(() => {
        const map = new Map<string, HomeLogEntry[]>();
        for (const entry of log) map.set(entry.task_id, [...(map.get(entry.task_id) ?? []), entry]);
        return map;
    }, [log]);
    const sorted = useMemo(() => sortJobs(jobs, today), [jobs, today]);
    const added = new Set(jobs.map((j) => j.library_key).filter(Boolean));
    const suggestions = HOME_SUGGESTIONS.filter((s) => !added.has(s.key));
    const suggestionGroups = [...new Set(suggestions.map((s) => s.category))];
    const spentThisYear = log
        .filter((e) => e.done_on.slice(0, 4) === today.slice(0, 4))
        .reduce((sum, e) => sum + (e.cost_cents ?? 0), 0);

    async function run(key: string, action: () => Promise<void>, success: string) {
        setBusy(key);
        setNotice(null);
        try {
            await action();
            setNotice({ tone: 'success', text: success });
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    async function handleDelete(job: HomeJob) {
        if (!(await confirm(`Delete ${job.title}? Its history goes too, and a chore for it that nobody has done yet is removed.`))) return;
        void run(`delete-${job.id}`, () => deleteHomeJob(householdId, job.id), `${job.title} deleted.`);
    }

    async function handleUndo(job: HomeJob, entry: HomeLogEntry) {
        if (!(await confirm(`Undo ${job.title} on ${formatDay(entry.done_on, today)}? The due date goes back to what it was.`))) return;
        void run(`undo-${entry.id}`, () => undoHomeJob(householdId, entry.id), `${job.title} undone.`);
    }

    if (loading && jobs.length === 0) {
        return (
            <div className="center">
                <Spinner size="lg" />
            </div>
        );
    }

    return (
        /* A section of the Chores page, which already carries the h1 */
        <section className="section" aria-labelledby="home-upkeep-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="home-upkeep-title">
                        Home upkeep
                    </h2>
                    <p className="muted">
                        Filters, alarms, gutters and the other jobs that come round every few months or once a
                        year. Each becomes a chore a few days before it's due.
                    </p>
                </div>
            </div>
                {error && <Alert tone="error">{error}</Alert>}
                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

                {canManage && (
                    <div className="section__actions home-tools">
                        <HomeJobDialog
                            householdId={householdId}
                            members={members}
                            showPoints={showPoints}
                            onSaved={(title) => setNotice({ tone: 'success', text: `Added ${title}.` })}
                        />
                        {suggestions.length > 0 && (
                            <Button variant="secondary" aria-expanded={showSuggestions} onClick={() => setShowSuggestions((v) => !v)}>
                                {showSuggestions ? 'Hide suggestions' : `Suggested jobs (${suggestions.length})`}
                            </Button>
                        )}
                    </div>
                )}

                {canManage && showSuggestions && (
                    <section className="home-suggestions" aria-label="Suggested jobs">
                        {suggestionGroups.map((group) => (
                            <div key={group} className="library-category">
                                <h3 className="section-head__title">{group}</h3>
                                <ul className="home-suggestion-list">
                                    {suggestions
                                        .filter((s) => s.category === group)
                                        .map((s) => (
                                            <li key={s.key} className="library-item">
                                                <div className="library-item__body">
                                                    <span className="library-item__name">{s.title}</span>
                                                    <span className="muted">
                                                        {describeEvery(s.every)}
                                                        {s.minutes ? ` · about ${s.minutes} min` : ''}
                                                    </span>
                                                </div>
                                                <HomeJobDialog
                                                    householdId={householdId}
                                                    members={members}
                                                    showPoints={showPoints}
                                                    suggestion={s}
                                                    onSaved={(title) => setNotice({ tone: 'success', text: `Added ${title}.` })}
                                                />
                                            </li>
                                        ))}
                                </ul>
                            </div>
                        ))}
                    </section>
                )}

                {jobs.length === 0 ? (
                    <p className="empty-line">
                        No home jobs yet.{canManage ? ' Add your own, or start from the suggested jobs.' : ' A manager can add them.'}
                    </p>
                ) : (
                    GROUPS.map(({ state, label }) => {
                        const group = sorted.filter((j) => dueState(j.next_due, today, j.lead_days, j.active) === state);
                        if (group.length === 0) return null;
                        return (
                            <section key={state} className="section" aria-labelledby={`home-${state}`}>
                                <div className="section-head">
                                    <h3 id={`home-${state}`} className="section-head__title">
                                        {label}
                                    </h3>
                                    <span className="section-head__figure">{group.length}</span>
                                </div>
                                <ul className="list-reset home-list">
                                    {group.map((job) => {
                                        const history = logByJob.get(job.id) ?? [];
                                        const lastCost = history.find((e) => e.cost_cents != null)?.cost_cents ?? null;
                                        const perYear = yearlyCost(lastCost, job.every_months);
                                        const who = job.assigned_to ? names.get(job.assigned_to) ?? 'Someone' : null;
                                        const historyOpen = openHistory === job.id;
                                        return (
                                            <li key={job.id} className={cn('home-job', `home-job--${state}`)}>
                                                <div className="home-job__main">
                                                    <span className="chore-row__title">
                                                        {job.title}
                                                        {state === 'overdue' && (
                                                            <Caps as="span" className="pill pill--alert">
                                                                Overdue
                                                            </Caps>
                                                        )}
                                                        {state === 'due' && (
                                                            <Caps as="span" className="pill pill--warn">
                                                                Due
                                                            </Caps>
                                                        )}
                                                        {job.open_chore_id && who && (
                                                            <Caps as="span" className="pill pill--pushed">
                                                                On {who}'s chores
                                                            </Caps>
                                                        )}
                                                    </span>
                                                    <span className="home-job__meta">
                                                        {job.active ? dueLabel(job.next_due, today) : `Was due ${formatDay(job.next_due, today)}`}
                                                        {' · '}
                                                        {describeEvery(job.every_months)}
                                                        {' · '}
                                                        {who ? `${who} does it` : 'Nobody set'}
                                                        {job.minutes ? ` · about ${job.minutes} min` : ''}
                                                    </span>
                                                    <span className="home-job__meta">
                                                        {job.last_done_on ? `Last done ${formatDay(job.last_done_on, today)}` : 'Not done in Veldrune yet'}
                                                        {perYear ? ` · about ${formatCents(perYear)} a year` : ''}
                                                        {showPoints && job.points > 0 ? ` · ${job.points} points` : ''}
                                                    </span>
                                                    {job.notes && <span className="home-job__notes">{job.notes}</span>}
                                                </div>
                                                <div className="home-job__actions">
                                                    {job.active && (
                                                        <HomeDoneDialog
                                                            householdId={householdId}
                                                            job={job}
                                                            lastCost={lastCost}
                                                            onDone={(text) => setNotice({ tone: 'success', text })}
                                                        />
                                                    )}
                                                    {history.length > 0 && (
                                                        <Button
                                                            variant="ghost"
                                                            size="sm"
                                                            aria-expanded={historyOpen}
                                                            aria-controls={`home-history-${job.id}`}
                                                            onClick={() => setOpenHistory(historyOpen ? null : job.id)}
                                                        >
                                                            History ({history.length})
                                                        </Button>
                                                    )}
                                                    {canManage && (
                                                        <>
                                                            <HomeJobDialog
                                                                householdId={householdId}
                                                                members={members}
                                                                showPoints={showPoints}
                                                                job={job}
                                                                onSaved={(title) => setNotice({ tone: 'success', text: `Saved ${title}.` })}
                                                            />
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                loading={busy === `delete-${job.id}`}
                                                                onClick={() => void handleDelete(job)}
                                                            >
                                                                Delete
                                                            </Button>
                                                        </>
                                                    )}
                                                </div>
                                                {historyOpen && (
                                                    <ul id={`home-history-${job.id}`} className="home-history">
                                                        {history.map((entry) => (
                                                            <li key={entry.id} className="home-history__row">
                                                                <span>
                                                                    <strong>{formatDay(entry.done_on, today)}</strong>
                                                                    {entry.done_by ? ` · ${names.get(entry.done_by) ?? 'Former member'}` : ''}
                                                                    {entry.cost_cents != null ? ` · ${formatCents(entry.cost_cents)}` : ''}
                                                                    {entry.note ? ` · ${entry.note}` : ''}
                                                                </span>
                                                                {(canManage || entry.done_by === myPersonId) && (
                                                                    <Button
                                                                        variant="ghost"
                                                                        size="sm"
                                                                        loading={busy === `undo-${entry.id}`}
                                                                        onClick={() => void handleUndo(job, entry)}
                                                                    >
                                                                        Undo
                                                                    </Button>
                                                                )}
                                                            </li>
                                                        ))}
                                                    </ul>
                                                )}
                                            </li>
                                        );
                                    })}
                                </ul>
                            </section>
                        );
                    })
                )}

                {spentThisYear > 0 && (
                    <p className="section__note">Spent on home jobs this year: {formatCents(spentThisYear)}.</p>
                )}
        </section>
    );
}
