import * as Dialog from '@radix-ui/react-dialog';
import { useMemo, useRef, useState, type FormEvent } from 'react';
import { Alert, Button, Card, FormField, Input, Stack, useConfirm } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { localDay } from '../../lib/dates';
import { deleteRoutine, logCare, saveRoutine, usePlantPeople, type Houseplant } from './houseplantApi';
import type { CareKind } from './houseplantCare';
import { CARE_KINDS, CARE_LABELS, careLabel, describeEveryDays, dueText, plantName, type CareRoutine } from './houseplantMath';

/** A plant's care routines, each with Done, Edit and Remove. */
export function RoutinesCard({ householdId, plant, routines }: { householdId: string; plant: Houseplant; routines: CareRoutine[] }) {
    const confirm = useConfirm();
    const people = usePlantPeople(householdId);
    const names = useMemo(() => new Map(people.map((p) => [p.person_id, p.display_name])), [people]);
    const [editing, setEditing] = useState<CareRoutine | 'new' | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const today = localDay();
    const returnFocus = useRef<HTMLElement | null>(null);

    async function done(r: CareRoutine) {
        setBusy(r.id);
        setError(null);
        try {
            await logCare(householdId, r.id, null, null);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    async function remove(r: CareRoutine) {
        if (!(await confirm(`Remove ${careLabel(r).toLowerCase()} from ${plantName(plant)}'s routines? Its past entries stay in the history.`))) return;
        setBusy(r.id);
        try {
            await deleteRoutine(householdId, r.id);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    function openEditor(r: CareRoutine | 'new', from: HTMLElement) {
        returnFocus.current = from;
        setEditing(r);
    }

    return (
        <Card elevated className="crop-card">
            <Stack gap="sm">
                <div className="today-section__head">
                    <h3>Care routines</h3>
                    <Button size="sm" variant="secondary" onClick={(e) => openEditor('new', e.currentTarget)}>
                        Add a routine
                    </Button>
                </div>
                {routines.length === 0 ? (
                    <p className="muted">No routines yet.</p>
                ) : (
                    <ul className="list-reset care-list">
                        {routines.map((r) => (
                            <li key={r.id} className="care-item">
                                <span className="care-item__text">
                                    <strong className={r.active ? undefined : 'muted'}>{careLabel(r)}</strong>
                                    <span className="care-item__meta">
                                        {describeEveryDays(r.every_days)}
                                        {r.winter_slower ? ', slower in winter' : ''}
                                        {' · '}
                                        {r.active && plant.status === 'growing' ? dueText(r.next_due, today) : 'Paused'}
                                        {r.assigned_to ? ` · ${names.get(r.assigned_to) ?? 'Someone'}` : ''}
                                    </span>
                                </span>
                                <span className="care-item__actions">
                                    {r.active && plant.status === 'growing' && (
                                        <Button size="sm" variant="secondary" loading={busy === r.id} disabled={Boolean(busy)} onClick={() => void done(r)} aria-label={`${careLabel(r)}: done`}>
                                            Done
                                        </Button>
                                    )}
                                    <Button size="sm" variant="ghost" onClick={(e) => openEditor(r, e.currentTarget)} aria-label={`Edit ${careLabel(r).toLowerCase()}`}>
                                        Edit
                                    </Button>
                                    <Button size="sm" variant="ghost" disabled={Boolean(busy)} onClick={() => void remove(r)} aria-label={`Remove ${careLabel(r).toLowerCase()}`}>
                                        Remove
                                    </Button>
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
                {error && <Alert tone="error">{error}</Alert>}
            </Stack>
            <Dialog.Root open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
                <Dialog.Portal>
                    <Dialog.Overlay className="dialog-overlay" />
                    <Dialog.Content
                        className="dialog"
                        onCloseAutoFocus={(e) => {
                            e.preventDefault();
                            returnFocus.current?.focus();
                        }}
                    >
                        <Dialog.Title className="dialog__title">{editing === 'new' ? 'Add a routine' : 'Edit the routine'}</Dialog.Title>
                        <Dialog.Description className="dialog__description">How often {plantName(plant)} needs it, and who does it.</Dialog.Description>
                        {editing !== null && (
                            <RoutineForm
                                householdId={householdId}
                                plantId={plant.id}
                                routine={editing === 'new' ? null : editing}
                                people={people}
                                onDone={() => setEditing(null)}
                            />
                        )}
                    </Dialog.Content>
                </Dialog.Portal>
            </Dialog.Root>
        </Card>
    );
}

function RoutineForm({
    householdId,
    plantId,
    routine,
    people,
    onDone,
}: {
    householdId: string;
    plantId: string;
    routine: CareRoutine | null;
    people: { person_id: string; display_name: string }[];
    onDone: () => void;
}) {
    const [kind, setKind] = useState<CareKind>(routine?.kind ?? 'water');
    const [label, setLabel] = useState(routine?.label ?? '');
    const [every, setEvery] = useState(String(routine?.every_days ?? 7));
    const [winter, setWinter] = useState(routine?.winter_slower ?? false);
    const [nextDue, setNextDue] = useState(routine?.next_due ?? localDay());
    const [who, setWho] = useState(routine?.assigned_to ?? '');
    const [active, setActive] = useState(routine?.active ?? true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const everyDays = Number.parseInt(every, 10);

    async function submit(e: FormEvent) {
        e.preventDefault();
        if (!Number.isFinite(everyDays) || everyDays < 1 || everyDays > 1095) {
            setError('Every how many days? Between 1 and 1095.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await saveRoutine(householdId, plantId, routine?.id ?? null, {
                kind,
                label: kind === 'other' ? label : null,
                everyDays,
                winterSlower: winter,
                nextDue,
                assignedTo: who || null,
                active,
            });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form onSubmit={(e) => void submit(e)}>
            <Stack gap="md">
                <div className="chore-form__grid">
                    <FormField label="What" htmlFor="routineKind">
                        <select id="routineKind" className="input" value={kind} onChange={(e) => setKind(e.target.value as CareKind)}>
                            {CARE_KINDS.map((k) => (
                                <option key={k} value={k}>
                                    {CARE_LABELS[k]}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    {kind === 'other' && (
                        <FormField label="Called" htmlFor="routineLabel">
                            <Input id="routineLabel" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} required />
                        </FormField>
                    )}
                    <FormField label="Every how many days" htmlFor="routineEvery" hint={Number.isFinite(everyDays) && everyDays > 0 ? describeEveryDays(everyDays) : undefined}>
                        <Input id="routineEvery" type="number" min={1} max={1095} inputMode="numeric" value={every} onChange={(e) => setEvery(e.target.value)} required />
                    </FormField>
                    <FormField label="Next due" htmlFor="routineNext">
                        <Input id="routineNext" type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} required />
                    </FormField>
                    <FormField label="Who does it" htmlFor="routineWho" hint="They get a reminder on the day">
                        <select id="routineWho" className="input" value={who} onChange={(e) => setWho(e.target.value)}>
                            <option value="">Anyone (no reminders)</option>
                            {people.map((p) => (
                                <option key={p.person_id} value={p.person_id}>
                                    {p.display_name}
                                </option>
                            ))}
                        </select>
                    </FormField>
                </div>
                <label className="med-check">
                    <input type="checkbox" checked={winter} onChange={(e) => setWinter(e.target.checked)} />
                    Half as often again from November to February, while it rests
                </label>
                <label className="med-check">
                    <input type="checkbox" checked={!active} onChange={(e) => setActive(!e.target.checked)} />
                    Paused
                </label>
                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="ghost">Cancel</Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        Save
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
