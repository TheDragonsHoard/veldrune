import { Fragment, useState } from 'react';
import { Alert, Button, Card, FormField, Input, Stack, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import { revealRow } from '../../lib/listReveal';
import { todayIso } from '../chores/choreUtils';
import { pushOneOff } from '../chores/oneOffApi';
import {
    EXTRA_FEED_LABELS,
    KIND_LABELS,
    SPECIES_LABELS,
    TIME_LABELS,
    TIME_ORDER,
    logExtraFeeding,
    logRoutine,
    messageOf,
    undoLog,
    type ExtraFeedLabel,
    type Pet,
    type PetLog,
    type Routine,
} from './petsApi';
import type { PetsData } from './usePets';
import { PetMedicalSection } from './PetMedical';
import type { PetMedicalData } from './petMedicalApi';

interface PetsBoardProps {
    householdId: string;
    data: PetsData;
    /** Conditions, medicines and caregivers, already filtered by who may see them. */
    medical: PetMedicalData;
    canManage: boolean;
}

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

interface ExtraDraft {
    label: ExtraFeedLabel;
    /** HH:MM. Empty means "now" at the moment of logging. */
    time: string;
    note: string;
}

/** Small allowance for clocks that don't quite agree. */
const CLOCK_TOLERANCE_MS = 5 * 60 * 1000;

function blankDraft(): ExtraDraft {
    return { label: 'Extra feeding', time: '', note: '' };
}

/** Current local time as HH:MM. */
function nowTime(): string {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${hh}:${mm}`;
}

/** True when the time is later than now, allowing for clocks that don't quite agree. */
function isInTheFuture(time: Date): boolean {
    return time.getTime() > Date.now() + CLOCK_TOLERANCE_MS;
}

function formatTime(iso: string): string {
    return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** The chore name used when a pet task is pushed, like "Luna: Morning pill". */
function choreTitleFor(pet: Pet | undefined, routine: Routine): string {
    const title = pet ? `${pet.name}: ${routine.title}` : routine.title;
    return title.slice(0, 120);
}

function isDueToday(routine: Routine, weekday: number): boolean {
    if (!routine.active) return false;
    if (routine.frequency === 'daily') return true;
    return (routine.weekdays ?? []).includes(weekday);
}

export function PetsBoard({ householdId, data, medical, canManage }: PetsBoardProps) {
    const confirm = useConfirm();
    const [busy, setBusy] = useState<string | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);
    const [drafts, setDrafts] = useState<Record<string, ExtraDraft>>({});
    /** The task whose "push as chore" picker is open. */
    const [pushingId, setPushingId] = useState<string | null>(null);
    const [pushPerson, setPushPerson] = useState('');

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

    const petOf = (routine: Routine) => data.pets.find((p) => p.id === routine.pet_id);

    /** An open chore already pushed today for this task, if any. */
    const pushedFor = (routine: Routine) =>
        data.pushedToday.find((o) => o.pet_routine_id === routine.id && o.status === 'open');

    function openPush(routine: Routine) {
        setNotice(null);
        // A pet chore starts with the pet's owner, so it lands with the right person
        setPushPerson(petOf(routine)?.owner_id ?? '');
        setPushingId(routine.id);
    }

    async function submitPush(routine: Routine) {
        if (!pushPerson) {
            setNotice({ tone: 'error', text: "Choose who it's for." });
            return;
        }
        const title = choreTitleFor(petOf(routine), routine);
        const who =
            pushPerson === data.myPersonId
                ? 'Added to your chores.'
                : `Sent to ${nameOf(pushPerson)}, who has been notified.`;

        const ok = await finish(
            `push-${routine.id}`,
            () =>
                pushOneOff({
                    householdId,
                    personId: pushPerson,
                    title,
                    notes: routine.detail ?? '',
                    dueOn: day,
                    petRoutineId: routine.id,
                }),
            `${title} is a chore for today. ${who}`,
        );
        if (ok) setPushingId(null);
    }

    function draftFor(petId: string): ExtraDraft {
        return drafts[petId] ?? blankDraft();
    }

    function updateDraft(petId: string, patch: Partial<ExtraDraft>) {
        setDrafts((prev) => ({ ...prev, [petId]: { ...draftFor(petId), ...patch } }));
    }

    /** Runs a change and reports whether it worked. */
    async function finish(
        key: string,
        action: () => Promise<unknown>,
        success?: string,
    ): Promise<boolean> {
        setBusy(key);
        setNotice(null);
        try {
            await action();
            if (success) setNotice({ tone: 'success', text: success });
            await data.refresh();
            return true;
        } catch (err) {
            setNotice({ tone: 'error', text: messageOf(err) });
            return false;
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
            const again = await confirm(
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

    async function submitExtra(pet: Pet) {
        const draft = draftFor(pet.id);
        const time = draft.time || nowTime();
        const doneAt = new Date(`${day}T${time}:00`);

        if (Number.isNaN(doneAt.getTime())) {
            setNotice({ tone: 'error', text: 'Choose a valid time.' });
            return;
        }
        if (isInTheFuture(doneAt)) {
            setNotice({
                tone: 'error',
                text: "That time hasn't happened yet. Choose the current time or earlier.",
            });
            return;
        }

        const ok = await finish(
            `extra-${pet.id}`,
            () =>
                logExtraFeeding({
                    petId: pet.id,
                    day,
                    doneAt: doneAt.toISOString(),
                    label: draft.label,
                    note: draft.note.trim() || null,
                }),
            `${draft.label} logged for ${pet.name} at ${formatTime(doneAt.toISOString())}.`,
        );

        if (ok) setDrafts((prev) => ({ ...prev, [pet.id]: blankDraft() }));
    }

    /** "Uses 1 cup of Dog food · 2 cup left", for routines linked to the pantry. */
    function usesLine(routine: Routine): string | null {
        const item = routine.pantry_item_id ? data.pantry.find((p) => p.id === routine.pantry_item_id) : undefined;
        if (!item || !routine.pantry_amount) return null;
        const amount = Number(routine.pantry_amount);
        const left = Number(item.quantity);
        // Counted items read naturally: "Uses 2 Puppy pads · 14 left"
        if (item.unit === 'each') return `Uses ${amount} ${item.name} · ${left} left`;
        return `Uses ${amount} ${item.unit} of ${item.name} · ${left} ${item.unit} left`;
    }

    function renderRoutine(routine: Routine) {
        const latest = latestFor(routine.id);
        const canUndo = latest && (latest.done_by === data.myPersonId || canManage);
        const pushed = latest ? undefined : pushedFor(routine);
        const canPush = canManage && !latest && !pushed;
        const pushOpen = pushingId === routine.id && canPush;

        return (
            <Fragment key={routine.id}>
                <li ref={revealRow} className={cn('routine-row', latest && 'routine-row--done')}>
                    <div className="routine-row__body">
          <span className="routine-row__title">
            {routine.title}
              <span className="pill pill--kind">{KIND_LABELS[routine.kind]}</span>
          </span>
                        {routine.detail && <span className="muted routine-row__detail">{routine.detail}</span>}
                        {usesLine(routine) && <span className="muted routine-row__detail">{usesLine(routine)}</span>}
                        {latest && (
                            <span className="muted routine-row__status">
              Done by {nameOf(latest.done_by)} at {formatTime(latest.done_at)}
            </span>
                        )}
                        {pushed && (
                            <span className="muted routine-row__status">
                                Pushed to {nameOf(pushed.assigned_to)} as a chore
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
                            <>
                                {canPush && (
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        aria-expanded={pushOpen}
                                        onClick={() => (pushOpen ? setPushingId(null) : openPush(routine))}
                                    >
                                        {pushOpen ? 'Cancel' : 'Push as chore'}
                                    </Button>
                                )}
                                <Button size="sm" loading={busy === routine.id} onClick={() => markDone(routine)}>
                                    Mark done
                                </Button>
                            </>
                        )}
                    </div>
                </li>

                {pushOpen && (
                    <li className="routine-push">
                        <FormField label={`Who should do "${routine.title}" today?`} htmlFor={`push-${routine.id}`}>
                            <select
                                id={`push-${routine.id}`}
                                className="input"
                                value={pushPerson}
                                onChange={(e) => setPushPerson(e.target.value)}
                            >
                                <option value="">Choose someone</option>
                                {data.members.map((m) => (
                                    <option key={m.person_id} value={m.person_id}>
                                        {m.display_name}
                                        {m.person_id === data.myPersonId ? ' (you)' : ''}
                                        {m.person_id === petOf(routine)?.owner_id ? ' (owner)' : ''}
                                    </option>
                                ))}
                            </select>
                        </FormField>
                        <Button
                            size="sm"
                            loading={busy === `push-${routine.id}`}
                            onClick={() => submitPush(routine)}
                        >
                            Push chore
                        </Button>
                    </li>
                )}
            </Fragment>
        );
    }

    function renderExtraForm(pet: Pet) {
        const draft = draftFor(pet.id);

        return (
            <div className="extra-feed">
                <FormField label="What" htmlFor={`extra-label-${pet.id}`}>
                    <select
                        id={`extra-label-${pet.id}`}
                        className="input"
                        value={draft.label}
                        onChange={(e) => updateDraft(pet.id, { label: e.target.value as ExtraFeedLabel })}
                    >
                        {EXTRA_FEED_LABELS.map((label) => (
                            <option key={label} value={label}>
                                {label}
                            </option>
                        ))}
                    </select>
                </FormField>

                <FormField label="Time" htmlFor={`extra-time-${pet.id}`}>
                    <Input
                        id={`extra-time-${pet.id}`}
                        type="time"
                        value={draft.time || nowTime()}
                        max={nowTime()}
                        onChange={(e) => updateDraft(pet.id, { time: e.target.value })}
                    />
                </FormField>

                <FormField label="Note" htmlFor={`extra-note-${pet.id}`}>
                    <Input
                        id={`extra-note-${pet.id}`}
                        maxLength={300}
                        placeholder="Optional"
                        value={draft.note}
                        onChange={(e) => updateDraft(pet.id, { note: e.target.value })}
                    />
                </FormField>

                <Button
                    variant="secondary"
                    size="sm"
                    loading={busy === `extra-${pet.id}`}
                    onClick={() => submitExtra(pet)}
                >
                    Log feeding
                </Button>
            </div>
        );
    }

    function renderPet(pet: Pet) {
        const feeds = data.logs
            .filter((l) => l.pet_id === pet.id && l.kind === 'feed')
            .sort((a, b) => a.done_at.localeCompare(b.done_at));
        const petTasks = dueToday.filter((r) => r.pet_id === pet.id);
        const doneCount = petTasks.filter((r) => latestFor(r.id)).length;
        const petConditions = medical.conditions.filter((c) => c.pet_id === pet.id);
        const petMedications = medical.medications.filter((m) => m.pet_id === pet.id);
        // Only what this viewer may see comes back at all, so an empty list says nothing about the pet.
        const medicalNames = [
            ...petConditions.map((condition) => condition.name),
            ...petMedications.map((medication) =>
                medication.dose ? `${medication.name} ${medication.dose}` : medication.name,
            ),
        ];
        const shownNames = medicalNames.slice(0, 4);
        const moreNames = medicalNames.length - shownNames.length;

        return (
            <Card key={pet.id} elevated>
                <Stack gap="md">
                    <header className="pet-head">
                        <div className="page-heading">
                            <p className="eyebrow">{SPECIES_LABELS[pet.species]}</p>
                            <h2>{pet.name}</h2>
                            {pet.owner_id && <p className="muted">Belongs to {nameOf(pet.owner_id)}</p>}
                        </div>
                        <span className="muted">
              {doneCount} of {petTasks.length} done today
            </span>
                    </header>

                    {pet.notes && <p className="muted">{pet.notes}</p>}

                    {medicalNames.length > 0 && (
                        <p className="pet-medical__summary">
                            <strong>Medical:</strong> {shownNames.join(' · ')}
                            {moreNames > 0 ? ` · and ${moreNames} more` : ''}
                        </p>
                    )}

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

                        <div className="pet-extra-block">
                            <h4 className="pet-label">Log an extra feeding</h4>
                            {renderExtraForm(pet)}
                        </div>
                    </section>

                    <PetMedicalSection
                        householdId={householdId}
                        pet={pet}
                        conditions={petConditions}
                        medications={petMedications}
                        caregivers={medical.caregivers}
                        members={data.members}
                        myPersonId={data.myPersonId}
                        canManage={canManage}
                    />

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
            {data.pets.map((pet) => renderPet(pet))}
        </Stack>
    );
}
