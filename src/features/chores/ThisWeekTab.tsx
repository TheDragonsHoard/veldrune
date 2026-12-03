import { useMemo, useState } from 'react';
import { CloseIcon } from '../../components/icons';
import { Alert, Card, Stack, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import { getErrorMessage } from '../../lib/auth';
import { logRoutine, TIME_LABELS, undoLog } from '../pets/petsApi';
import { usePets } from '../pets/usePets';
import { setChoreDone, type ChoreAssignment } from './choreApi';
import { formatDue, shiftDays, todayIso } from './choreUtils';
import { petTasksForDay, timeRank, type PetTask } from './myChores';
import type { TimeOfDay } from '../pets/petsApi';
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
    /** A pet task pushed as a chore keeps its routine's part of the day. */
    timeOfDay: TimeOfDay | null;
}

/** Day by day, each day in the order of the day (morning first), then by name. */
function byDueThenTitle(a: Row, b: Row): number {
    return (
        (a.due ?? '9999-12-31').localeCompare(b.due ?? '9999-12-31') ||
        timeRank(a.timeOfDay) - timeRank(b.timeOfDay) ||
        a.title.localeCompare(b.title)
    );
}

export function ThisWeekTab({ householdId, board, canManage }: ThisWeekTabProps) {
    const confirm = useConfirm();
    const [busyKey, setBusyKey] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    // Today's pet care sits with the chores (owner, Dec 2, 2026); same cached data as the Pets page
    const pets = usePets(householdId);
    const routineTimes = useMemo(() => new Map(pets.routines.map((r) => [r.id, r.time_of_day])), [pets.routines]);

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
                timeOfDay: null,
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
                timeOfDay: (o.pet_routine_id && routineTimes.get(o.pet_routine_id)) || null,
            }));

        return [...scheduled, ...pushed].sort(byDueThenTitle);
    }, [board.assignments, board.oneOffs, titles, from, routineTimes]);

    const mine = rows.filter((r) => r.personId === board.myPersonId);

    // Pet tasks pushed to someone already show above as their chore
    const petTasks = useMemo(
        () =>
            petTasksForDay(pets.routines, pets.pets, pets.logs, pets.pushedToday, new Date().getDay()).filter(
                (task) => !task.pushed,
            ),
        [pets.routines, pets.pets, pets.logs, pets.pushedToday],
    );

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
            // A pet task and a pushed chore can finish each other
            await Promise.all([board.refresh(), pets.refresh()]);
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

    function togglePet(task: PetTask) {
        const key = `r-${task.routine.id}`;
        return run(key, () => (task.log ? undoLog(task.log.id) : logRoutine(task.routine.id, todayIso(), null, false)));
    }

    function renderPetTask(task: PetTask) {
        const key = `r-${task.routine.id}`;
        const done = !!task.log;
        // Anyone can do a pet task; undoing is for whoever did it, or a manager
        const editable = !done || canManage || task.log?.done_by === board.myPersonId;
        const title = task.pet ? `${task.pet.name}: ${task.routine.title}` : task.routine.title;
        return (
            <li key={key} className={cn('chore-row', 'chore-row--pet', done && 'chore-row--done')}>
                <label className="chore-row__main">
                    <input
                        type="checkbox"
                        checked={done}
                        disabled={!editable || busyKey === key}
                        onChange={() => void togglePet(task)}
                    />
                    <span className="chore-row__text">
                        <span className="chore-row__title">{title}</span>
                        <span className="muted chore-row__notes">
                            {TIME_LABELS[task.routine.time_of_day]}
                            {task.routine.detail ? ` · ${task.routine.detail}` : ''}
                        </span>
                    </span>
                </label>
                <span className="chore-row__end">
                    <span className="muted chore-row__who">
                        {done ? (names.get(task.log?.done_by ?? '') ?? 'Done') : 'Anyone'}
                    </span>
                </span>
            </li>
        );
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
                        {row.timeOfDay && row.timeOfDay !== 'anytime' && (
                            <span className="muted chore-row__notes">{TIME_LABELS[row.timeOfDay]}</span>
                        )}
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

                {petTasks.length > 0 && (
                    <Stack gap="sm">
                        <h3 className="chore-group__label">Pet care today</h3>
                        <ul className="list-reset chore-list">{petTasks.map(renderPetTask)}</ul>
                    </Stack>
                )}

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
