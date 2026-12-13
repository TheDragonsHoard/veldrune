import { useMemo, useState } from 'react';
import { CloseIcon } from '../../components/icons';
import { Alert, Caps, IconButton, Row, RowList, useConfirm } from '../../components/ui';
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

/**
 * Chores > This week: a day-by-day ledger of what's assigned, with today's pet
 * care and the manager's Push a chore. Each chore is one ruled row (Dec 6, 2026,
 * The Estate Ledger); the person's name sits at the end where the figures go on
 * other pages.
 */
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
        const inputId = `pet-task-${task.routine.id}`;
        return (
            <Row
                key={key}
                done={done}
                leading={
                    <input
                        id={inputId}
                        type="checkbox"
                        checked={done}
                        disabled={!editable || busyKey === key}
                        onChange={() => void togglePet(task)}
                    />
                }
                title={<label htmlFor={inputId}>{title}</label>}
                meta={[TIME_LABELS[task.routine.time_of_day], task.routine.detail].filter(Boolean).join(' · ')}
                figure={done ? (names.get(task.log?.done_by ?? '') ?? 'Done') : 'Anyone'}
            />
        );
    }

    function renderRow(row: Row, showWho: boolean) {
        const editable = canManage || row.personId === board.myPersonId;
        const inputId = `chore-${row.key}`;

        return (
            <Row
                key={row.key}
                done={row.done}
                leading={
                    <input
                        id={inputId}
                        type="checkbox"
                        checked={row.done}
                        disabled={!editable || busyKey === row.key}
                        onChange={() => void toggle(row)}
                    />
                }
                title={
                    <label htmlFor={inputId}>
                        {row.title}
                        {row.source === 'pushed' && (
                            <Caps as="span" className="pill pill--pushed">
                                Pushed
                            </Caps>
                        )}
                    </label>
                }
                meta={[row.notes, row.timeOfDay && row.timeOfDay !== 'anytime' ? TIME_LABELS[row.timeOfDay] : null]
                    .filter(Boolean)
                    .join(' · ')}
                figure={showWho ? (names.get(row.personId) ?? 'Unassigned') : undefined}
                actions={
                    row.source === 'pushed' && canManage ? (
                        <IconButton label={`Remove ${row.title}`} icon={<CloseIcon />} size="sm" onClick={() => void remove(row)} />
                    ) : undefined
                }
            />
        );
    }

    return (
        /* A section of the Chores page, which already carries the h1 */
        <section className="section" aria-labelledby="chores-week-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="chores-week-title">
                        This week
                    </h2>
                    <p className="muted">Check off chores as you finish them, day by day.</p>
                </div>
            </div>
            {error && <Alert tone="error">{error}</Alert>}

            {canManage && <PushChoreForm householdId={householdId} board={board} />}

            <section className="section" aria-labelledby="week-mine">
                <div className="section-head">
                    <h2 className="section-head__title" id="week-mine">
                        Yours
                    </h2>
                    {mine.length > 0 && <span className="section-head__figure">{mine.length}</span>}
                </div>
                {mine.length === 0 ? (
                    <p className="empty-line">
                        Nothing assigned to you right now. Chores given to you, pet care and home jobs for this week all show here.
                    </p>
                ) : (
                    <RowList label="Your chores">{mine.map((row) => renderRow(row, false))}</RowList>
                )}
            </section>

            {petTasks.length > 0 && (
                <section className="section" aria-labelledby="week-pets">
                    <div className="section-head">
                        <h2 className="section-head__title" id="week-pets">
                            Pet care today
                        </h2>
                        <span className="section-head__figure">{petTasks.length}</span>
                    </div>
                    <RowList label="Pet care today">{petTasks.map(renderPetTask)}</RowList>
                </section>
            )}

            <section className="section" aria-labelledby="week-everyone">
                <div className="section-head">
                    <h2 className="section-head__title" id="week-everyone">
                        Everyone
                    </h2>
                </div>
                {dayGroups.length === 0 ? (
                    <p className="empty-line">
                        No chores are scheduled yet. Managers can build a schedule from the Schedule tab.
                    </p>
                ) : (
                    dayGroups.map(([key, items]) => {
                        const label = formatDue(key === 'none' ? null : key);
                        return (
                            <section key={key} className="section" aria-label={label}>
                                <div className="section-head section-head--sub">
                                    <h3 className="section-head__title">{label}</h3>
                                    <span className="section-head__figure">{items.length}</span>
                                </div>
                                <RowList label={label}>{items.map((row) => renderRow(row, true))}</RowList>
                            </section>
                        );
                    })
                )}
            </section>
        </section>
    );
}
