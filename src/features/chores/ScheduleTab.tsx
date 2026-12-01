import { useMemo, useState } from 'react';
import { Alert, Button, Card, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import {
    approveProposal,
    discardProposal,
    generateProposal,
    updateProposedAssignment,
} from './choreApi';
import { compareAssignments } from './choreUtils';
import type { ChoreBoard } from './useChoreBoard';

interface ScheduleTabProps {
    householdId: string;
    board: ChoreBoard;
}

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

export function ScheduleTab({ householdId, board }: ScheduleTabProps) {
    const confirm = useConfirm();
    const [days, setDays] = useState(14);
    const [busy, setBusy] = useState<string | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);

    const titles = useMemo(
        () => new Map(board.definitions.map((d) => [d.id, d.title])),
        [board.definitions],
    );

    const proposalId = board.proposal?.id ?? null;

    const proposed = useMemo(
        () =>
            proposalId
                ? board.assignments
                    .filter((a) => a.schedule_id === proposalId && a.status === 'proposed')
                    .sort(compareAssignments(titles))
                : [],
        [board.assignments, proposalId, titles],
    );

    const peopleCount = new Set(proposed.map((a) => a.person_id)).size;

    async function run(key: string, action: () => Promise<unknown>, success?: string) {
        setBusy(key);
        setNotice(null);
        try {
            await action();
            if (success) setNotice({ tone: 'success', text: success });
            await board.refresh();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    async function handleGenerate() {
        if (proposalId && !await confirm('Replace the schedule that is waiting for approval?')) {
            return;
        }
        void run(
            'generate',
            () => generateProposal(householdId, days),
            'New schedule ready for review. Change anything that doesn\'t fit, then approve.',
        );
    }

    async function handleApprove() {
        if (!proposalId) return;
        const message = `Approve this schedule? ${peopleCount} ${
            peopleCount === 1 ? 'person' : 'people'
        } will be notified of their chores.`;
        if (!await confirm(message)) return;

        setBusy('approve');
        setNotice(null);
        try {
            const notified = await approveProposal(proposalId);
            setNotice({
                tone: 'success',
                text: `Schedule approved. ${notified} ${notified === 1 ? 'person was' : 'people were'} notified.`,
            });
            await board.refresh();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        } finally {
            setBusy(null);
        }
    }

    async function handleDiscard() {
        if (!proposalId) return;
        if (!await confirm('Discard this schedule? Nothing will be sent.')) return;
        void run('discard', () => discardProposal(proposalId), 'Schedule discarded.');
    }

    return (
        <Card elevated>
            <Stack gap="lg">
                <header className="page-heading">
                    <p className="eyebrow">Managers</p>
                    <h2>Schedule</h2>
                    <p className="muted">
                        Build a schedule, review who has what, then approve it. Members are only notified
                        after you approve.
                    </p>
                </header>

                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

                <div className="schedule-toolbar">
                    <label className="field">
                        <span className="field__label">Plan for</span>
                        <select
                            className="input input--compact"
                            value={days}
                            onChange={(e) => setDays(Number(e.target.value))}
                        >
                            <option value={7}>7 days</option>
                            <option value={14}>14 days</option>
                            <option value={28}>28 days</option>
                        </select>
                    </label>
                    <Button loading={busy === 'generate'} onClick={handleGenerate}>
                        {proposalId ? 'Rebuild schedule' : 'Build schedule'}
                    </Button>
                </div>

                {!proposalId ? (
                    <p className="muted">
                        No schedule is waiting for approval. Build one to spread the active chores across
                        members.
                    </p>
                ) : (
                    <Stack gap="md">
                        <p className="muted">
                            {proposed.length} chore{proposed.length === 1 ? '' : 's'} for {peopleCount}{' '}
                            {peopleCount === 1 ? 'person' : 'people'}.
                        </p>

                        <ul className="list-reset schedule-list">
                            {proposed.map((a) => (
                                <li key={a.id} className="schedule-row">
                  <span className="schedule-row__title">
                    {titles.get(a.definition_id) ?? 'Chore'}
                  </span>

                                    <select
                                        className="input input--compact"
                                        aria-label={`Person for ${titles.get(a.definition_id) ?? 'chore'}`}
                                        value={a.person_id}
                                        disabled={busy !== null}
                                        onChange={(e) =>
                                            void run(`row-${a.id}`, () =>
                                                updateProposedAssignment(a.id, e.target.value, a.due_on),
                                            )
                                        }
                                    >
                                        {board.members.map((m) => (
                                            <option key={m.person_id} value={m.person_id}>
                                                {m.display_name}
                                            </option>
                                        ))}
                                    </select>

                                    <div className="schedule-row__day">
                                        <input
                                            type="date"
                                            className="input input--compact"
                                            aria-label={`Day for ${titles.get(a.definition_id) ?? 'chore'}`}
                                            value={a.due_on ?? ''}
                                            disabled={busy !== null}
                                            onChange={(e) =>
                                                void run(`row-${a.id}`, () =>
                                                    updateProposedAssignment(a.id, a.person_id, e.target.value || null),
                                                )
                                            }
                                        />
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            disabled={!a.due_on || busy !== null}
                                            onClick={() =>
                                                void run(`row-${a.id}`, () =>
                                                    updateProposedAssignment(a.id, a.person_id, null),
                                                )
                                            }
                                        >
                                            No set day
                                        </Button>
                                    </div>
                                </li>
                            ))}
                        </ul>

                        <div className="row">
                            <Button loading={busy === 'approve'} onClick={handleApprove} disabled={peopleCount === 0}>
                                Approve and notify
                            </Button>
                            <Button variant="ghost" loading={busy === 'discard'} onClick={handleDiscard}>
                                Discard
                            </Button>
                        </div>
                    </Stack>
                )}
            </Stack>
        </Card>
    );
}
