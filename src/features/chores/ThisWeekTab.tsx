import { useMemo, useState } from 'react';
import { CloseIcon } from '../../components/icons';
import { Alert, Card, Stack, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import { getErrorMessage } from '../../lib/auth';
import { setChoreDone, type ChoreAssignment } from './choreApi';
import { formatDue, shiftDays, todayIso } from './choreUtils';
import { deleteOneOff, setOneOffDone, type OneOffChore } from './oneOffApi';
import { PushChoreForm } from './PushChoreForm';
import type { ChoreBoard } from './useChoreBoard';

interface ThisWeekTabProps {
    householdId: string;
    board: ChoreBoard;
    canManage: boolean;
}

interface Row {
    key: string;
    id: string;
    source: 'schedule' | 'pushed';
    title: string;
    notes: string | null;
    personId: string;
    due: string | null;
    done: boolean;
}

function byDueThenTitle(a: Row, b: Row): number {
    return (
        (a.due ?? '9999-12-31').localeCompare(b.due ?? '9999-12-31') ||
        a.title.localeCompare(b.title)
    );
}

export function ThisWeekTab({ householdId, board, canManage }: ThisWeekTabProps) {
    const confirm = useConfirm();
    const [busyKey, setBusyKey] = useState<string | null>(null);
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

    const rows = useMemo<Row[]>(() => {
        const scheduled: Row[] = board.assignments
            .filter(
                (a) =>
                    (a.status === 'scheduled' || a.status === 'done') &&
                    (a.due_on === null || a.due_on >= from),
            )
            .map((a: ChoreAssignment) => ({
                key: `s-${a.id}`,
                id: a.id,
                source: 'schedule' as const,
                title: titles.get(a.definition_id) ?? 'Chore',
                notes: null,
                personId: a.person_id,
                due: a.due_on,
                done: a.status === 'done',
            }));

        const pushed: Row[] = board.oneOffs
            .filter((o) => o.due_on >= from)
            .map((o: OneOffChore) => ({
                key: `p-${o.id}`,
                id: o.id,
                source: 'pushed' as const,
                title: o.title,
                notes: o.notes,
                personId: o.assigned_to,
                due: o.due_on,
                done: o.status === 'done',
            }));

        return [...scheduled, ...pushed].sort(byDueThenTitle);
    }, [board.assignments, board.oneOffs, titles, from]);

    const mine = rows.filter((r) => r.personId === board.myPersonId);

    const dayGroups = useMemo(() => {
        const map = new Map<string, Row[]>();
        for (const row of rows) {
            const key = row.due ?? 'none';
            map.set(key, [...(map.get(key) ?? []), row]);
        }
        return [...map.entries()];
    }, [rows]);

    async function run(key: string, action: () => Promise<unknown>) {
        setBusyKey(key);
        setError(null);
        try {
            await action();
            await board.refresh();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusyKey(null);
        }
    }

    function toggle(row: Row) {
        const next = !row.done;
        return run(row.key, () =>
            row.source === 'pushed' ? setOneOffDone(row.id, next) : setChoreDone(row.id, next),
        );
    }

    async function remove(row: Row) {
        if (!await confirm(`Remove "${row.title}"?`)) return;
        void run(row.key, () => deleteOneOff(row.id));
    }

    function renderRow(row: Row) {
        const editable = canManage || row.personId === board.myPersonId;

        return (
            <li
                key={row.key}
                className={cn(
                    'chore-row',
                    row.done && 'chore-row--done',
                    row.source === 'pushed' && 'chore-row--pushed',
                )}
            >
                <label className="chore-row__main">
                    <input
                        type="checkbox"
                        checked={row.done}
                        disabled={!editable || busyKey === row.key}
                        onChange={() => void toggle(row)}
                    />
                    <span className="chore-row__text">
            <span className="chore-row__title">
              {row.title}
                {row.source === 'pushed' && <span className="pill pill--pushed">Pushed</span>}
            </span>
                        {row.notes && <span className="muted chore-row__notes">{row.notes}</span>}
          </span>
                </label>

                <span className="chore-row__end">
          <span className="muted chore-row__who">{names.get(row.personId) ?? 'Unassigned'}</span>
                    {row.source === 'pushed' && canManage && (
                        <button
                            type="button"
                            className="store-chip__remove"
                            aria-label={`Remove ${row.title}`}
                            onClick={() => remove(row)}
                        >
                            <CloseIcon />
                        </button>
                    )}
        </span>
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

                {canManage && <PushChoreForm householdId={householdId} board={board} />}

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
