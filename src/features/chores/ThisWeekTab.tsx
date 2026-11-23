import { useMemo, useState } from 'react';
import { Alert, Card, Stack } from '../../components/ui';
import { cn } from '../../lib/cn';
import { getErrorMessage } from '../../lib/auth';
import { setChoreDone, type ChoreAssignment } from './choreApi';
import { compareAssignments, formatDue, shiftDays, todayIso } from './choreUtils';
import type { ChoreBoard } from './useChoreBoard';

interface ThisWeekTabProps {
    board: ChoreBoard;
    canManage: boolean;
}

export function ThisWeekTab({ board, canManage }: ThisWeekTabProps) {
    const [busyId, setBusyId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const titles = useMemo(
        () => new Map(board.definitions.map((d) => [d.id, d.title])),
        [board.definitions],
    );
    const names = useMemo(
        () => new Map(board.members.map((m) => [m.person_id, m.display_name])),
        [board.members],
    );

    // Show yesterday onward, so a chore finished late still shows
    const from = shiftDays(todayIso(), -1);

    const visible = useMemo(
        () =>
            board.assignments
                .filter(
                    (a) =>
                        (a.status === 'scheduled' || a.status === 'done') &&
                        (a.due_on === null || a.due_on >= from),
                )
                .sort(compareAssignments(titles)),
        [board.assignments, from, titles],
    );

    const mine = visible.filter((a) => a.person_id === board.myPersonId);

    const dayGroups = useMemo(() => {
        const map = new Map<string, ChoreAssignment[]>();
        for (const a of visible) {
            const key = a.due_on ?? 'none';
            map.set(key, [...(map.get(key) ?? []), a]);
        }
        return [...map.entries()];
    }, [visible]);

    async function toggle(a: ChoreAssignment) {
        setBusyId(a.id);
        setError(null);
        try {
            await setChoreDone(a.id, a.status !== 'done');
            await board.refresh();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusyId(null);
        }
    }

    function renderRow(a: ChoreAssignment) {
        const done = a.status === 'done';
        const editable = canManage || a.person_id === board.myPersonId;

        return (
            <li key={a.id} className={cn('chore-row', done && 'chore-row--done')}>
                <label className="chore-row__main">
                    <input
                        type="checkbox"
                        checked={done}
                        disabled={!editable || busyId === a.id}
                        onChange={() => void toggle(a)}
                    />
                    <span className="chore-row__title">{titles.get(a.definition_id) ?? 'Chore'}</span>
                </label>
                <span className="muted chore-row__who">{names.get(a.person_id) ?? 'Unassigned'}</span>
            </li>
        );
    }

    return (
        <Card elevated>
            <Stack gap="lg">
                <header className="page-heading">
                    <p className="eyebrow">Shared</p>
                    <h2>This week</h2>
                    <p className="muted">Check off chores as you finish them.</p>
                </header>

                {error && <Alert tone="error">{error}</Alert>}

                <Stack gap="sm">
                    <h3 className="chore-group__label">Yours</h3>
                    {mine.length === 0 ? (
                        <p className="muted">Nothing assigned to you right now.</p>
                    ) : (
                        <ul className="list-reset chore-list">{mine.map(renderRow)}</ul>
                    )}
                </Stack>

                <Stack gap="sm">
                    <h3 className="chore-group__label">Everyone</h3>
                    {dayGroups.length === 0 ? (
                        <p className="muted">
                            No chores are scheduled yet. Managers can build a schedule from the Schedule tab.
                        </p>
                    ) : (
                        dayGroups.map(([key, items]) => (
                            <section key={key} className="chore-day">
                                <h4 className="chore-day__label">{formatDue(key === 'none' ? null : key)}</h4>
                                <ul className="list-reset chore-list">{items.map(renderRow)}</ul>
                            </section>
                        ))
                    )}
                </Stack>
            </Stack>
        </Card>
    );
}
