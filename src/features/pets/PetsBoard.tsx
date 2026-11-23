import { useState } from 'react';
import { Alert, Button, Card, Stack } from '../../components/ui';
import { cn } from '../../lib/cn';
import { todayIso } from '../chores/choreUtils';
import {
    KIND_LABELS,
    TIME_LABELS,
    TIME_ORDER,
    logExtraFeeding,
    logRoutine,
    messageOf,
    SPECIES_LABELS,
    undoLog,
    type PetLog,
    type Routine,
} from './petsApi';
import type { PetsData } from './usePets';

interface PetsBoardProps {
    data: PetsData;
    canManage: boolean;
}

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

function formatTime(iso: string): string {
    return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

function isDueToday(routine: Routine, weekday: number): boolean {
    if (!routine.active) return false;
    if (routine.frequency === 'daily') return true;
    return (routine.weekdays ?? []).includes(weekday);
}

export function PetsBoard({ data, canManage }: PetsBoardProps) {
    const [busy, setBusy] = useState<string | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);
    const [extraNotes, setExtraNotes] = useState<Record<string, string>>({});

    const day = todayIso();
    const weekday = new Date().getDay();
    const dueToday = data.routines.filter((r) => isDueToday(r, weekday));

    const nameOf = (personId: string | null) =>
        data.members.find((m) => m.person_id === personId)?.display_name ?? 'someone';

    /** The most recent log for a task today. */
    const latestFor = (routineId: string): PetLog | undefined =>
        data.logs
            .filter((l) => l.routine_id === routineId)
            .sort((a, b) => b.done_at.localeCompare(a.done_at))[0];

    async function finish(key: string, action: () => Promise<unknown>, success?: string) {
        setBusy(key);
        setNotice(null);
        try {
            await action();
            if (success) setNotice({ tone: 'success', text: success });
            await data.refresh();
        } catch (err) {
            setNotice({ tone: 'error', text: messageOf(err) });
        } finally {
            setBusy(null);
        }
    }

    async function markDone(routine: Routine) {
        setBusy(routine.id);
        setNotice(null);
        try {
            await logRoutine(routine.id, day, null, false);
            await data.refresh();
            setBusy(null);
        } catch (err) {
            setBusy(null);
            if (!messageOf(err).includes('ALREADY_LOGGED')) {
                setNotice({ tone: 'error', text: messageOf(err) });
                return;
            }

            const prior = latestFor(routine.id);
            const who = nameOf(prior?.done_by ?? null);
            const when = prior ? ` at ${formatTime(prior.done_at)}` : '';
            const again = window.confirm(
                `${routine.title} was already logged today by ${who}${when}. Log it again anyway?`,
            );
            if (again) {
                await finish(
                    routine.id,
                    () => logRoutine(routine.id, day, null, true),
                    `${routine.title} logged.`,
                );
            }
        }
    }

    function renderRoutine(routine: Routine) {
        const latest = latestFor(routine.id);
        const canUndo = latest && (latest.done_by === data.myPersonId || canManage);

        return (
            <li key={routine.id} className={cn('routine-row', latest && 'routine-row--done')}>
                <div className="routine-row__body">
          <span className="routine-row__title">
            {routine.title}
              <span className="pill pill--kind">{KIND_LABELS[routine.kind]}</span>
          </span>
                    {routine.detail && <span className="muted routine-row__detail">{routine.detail}</span>}
                    {latest && (
                        <span className="muted routine-row__status">
              Done by {nameOf(latest.done_by)} at {formatTime(latest.done_at)}
            </span>
                    )}
                </div>

                <div className="routine-row__actions">
                    {latest ? (
                        canUndo && (
                            <Button
                                variant="ghost"
                                size="sm"
                                loading={busy === `undo-${latest.id}`}
                                onClick={() =>
                                    finish(`undo-${latest.id}`, () => undoLog(latest.id), 'Entry removed.')
                                }
                            >
                                Undo
                            </Button>
                        )
                    ) : (
                        <Button size="sm" loading={busy === routine.id} onClick={() => markDone(routine)}>
                            Mark done
                        </Button>
                    )}
                </div>
            </li>
        );
    }

    function renderPet(petId: string) {
        const pet = data.pets.find((p) => p.id === petId);
        if (!pet) return null;

        const feeds = data.logs
            .filter((l) => l.pet_id === pet.id && l.kind === 'feed')
            .sort((a, b) => a.done_at.localeCompare(b.done_at));
        const petTasks = dueToday.filter((r) => r.pet_id === pet.id);
        const doneCount = petTasks.filter((r) => latestFor(r.id)).length;

        return (
            <Card key={pet.id} elevated>
                <Stack gap="md">
                    <header className="pet-head">
                        <div className="page-heading">
                            <p className="eyebrow">{SPECIES_LABELS[pet.species]}</p>
                            <h2>{pet.name}</h2>
                        </div>
                        <span className="muted">
              {doneCount} of {petTasks.length} done today
            </span>
                    </header>

                    {pet.notes && <p className="muted">{pet.notes}</p>}

                    <section className="pet-feeds">
                        <h3 className="pet-label">Fed today</h3>
                        {feeds.length === 0 ? (
                            <p className="muted">No feedings logged yet today.</p>
                        ) : (
                            <ul className="list-reset feed-list">
                                {feeds.map((log) => (
                                    <li key={log.id} className="feed-item">
                                        <span className="feed-item__time">{formatTime(log.done_at)}</span>
                                        <span className="feed-item__title">{log.title}</span>
                                        <span className="muted">by {nameOf(log.done_by)}</span>
                                        {log.note && <span className="muted">· {log.note}</span>}
                                        {(log.done_by === data.myPersonId || canManage) && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                loading={busy === `undo-${log.id}`}
                                                onClick={() =>
                                                    finish(`undo-${log.id}`, () => undoLog(log.id), 'Entry removed.')
                                                }
                                            >
                                                Undo
                                            </Button>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}

                        <div className="pet-extra">
                            <input
                                className="input input--compact"
                                placeholder="Note (optional)"
                                maxLength={300}
                                aria-label={`Note for an extra feeding of ${pet.name}`}
                                value={extraNotes[pet.id] ?? ''}
                                onChange={(e) =>
                                    setExtraNotes((prev) => ({ ...prev, [pet.id]: e.target.value }))
                                }
                            />
                            <Button
                                variant="secondary"
                                size="sm"
                                loading={busy === `extra-${pet.id}`}
                                onClick={() =>
                                    finish(
                                        `extra-${pet.id}`,
                                        async () => {
                                            await logExtraFeeding(pet.id, day, (extraNotes[pet.id] ?? '').trim() || null);
                                            setExtraNotes((prev) => ({ ...prev, [pet.id]: '' }));
                                        },
                                        `Extra feeding logged for ${pet.name}.`,
                                    )
                                }
                            >
                                Log extra feeding
                            </Button>
                        </div>
                    </section>

                    {TIME_ORDER.map((time) => {
                        const items = petTasks
                            .filter((r) => r.time_of_day === time)
                            .sort((a, b) => a.sort_order - b.sort_order);
                        if (items.length === 0) return null;

                        return (
                            <section key={time} className="pet-group">
                                <h3 className="pet-label">{TIME_LABELS[time]}</h3>
                                <ul className="list-reset routine-list">{items.map(renderRoutine)}</ul>
                            </section>
                        );
                    })}

                    {petTasks.length === 0 && (
                        <p className="muted">Nothing scheduled for {pet.name} today.</p>
                    )}
                </Stack>
            </Card>
        );
    }

    if (data.pets.length === 0) {
        return (
            <Card elevated>
                <p className="muted">No pets yet. A manager can set them up from the Routines tab.</p>
            </Card>
        );
    }

    return (
        <Stack gap="lg">
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
            {data.pets.map((pet) => renderPet(pet.id))}
        </Stack>
    );
}
