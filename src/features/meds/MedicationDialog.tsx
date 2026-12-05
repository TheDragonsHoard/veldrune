import * as Dialog from '@radix-ui/react-dialog';
import { useState, type FormEvent } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { inputTime, isoDay, WEEKDAYS } from './medMath';
import { saveMedication, type Medication, type MedPerson } from './medsApi';

interface MedicationDialogProps {
    householdId: string;
    /** The people the viewer may add medicines for. */
    people: MedPerson[];
    /** Editing this one; adding when left out. */
    item?: Medication;
}

/** Adding or editing a medicine: who, what, when, and the supply. */
export function MedicationDialog({ householdId, people, item }: MedicationDialogProps) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                {item ? (
                    <Button variant="ghost" size="sm">
                        Edit
                    </Button>
                ) : (
                    <Button>Add a medicine</Button>
                )}
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">{item ? `Edit ${item.name}` : 'Add a medicine'}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Reminders go to the person and the caregivers they chose, at these times in the household's time zone.
                    </Dialog.Description>
                    {open && <MedicationForm householdId={householdId} people={people} item={item} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function numberOrNull(value: string): number | null {
    const n = Number.parseInt(value, 10);
    return Number.isFinite(n) && n >= 0 ? n : null;
}

function MedicationForm({ householdId, people, item, onDone }: MedicationDialogProps & { onDone: () => void }) {
    const [personId, setPersonId] = useState(item?.person_id ?? people[0]?.person_id ?? '');
    const [name, setName] = useState(item?.name ?? '');
    const [dose, setDose] = useState(item?.dose ?? '');
    const [instructions, setInstructions] = useState(item?.instructions ?? '');
    const [asNeeded, setAsNeeded] = useState(item ? item.times.length === 0 : false);
    const [times, setTimes] = useState<string[]>(item && item.times.length ? item.times.map(inputTime) : ['08:00']);
    const [everyDay, setEveryDay] = useState(!item?.days || item.days.length === 0);
    const [days, setDays] = useState<number[]>(item?.days ?? [1, 2, 3, 4, 5]);
    const [startsOn, setStartsOn] = useState(item?.starts_on ?? isoDay());
    const [endsOn, setEndsOn] = useState(item?.ends_on ?? '');
    const [supply, setSupply] = useState(item?.supply?.toString() ?? '');
    const [refillAt, setRefillAt] = useState(item?.refill_at?.toString() ?? '');
    const [active, setActive] = useState(item?.active ?? true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function toggleDay(day: number) {
        setDays((current) => (current.includes(day) ? current.filter((d) => d !== day) : [...current, day]));
    }

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        const cleanTimes = asNeeded ? [] : times.filter(Boolean);
        if (!name.trim()) return setError('What is the medicine called?');
        if (!asNeeded && cleanTimes.length === 0) return setError('Add a time, or choose As needed.');
        if (!asNeeded && !everyDay && days.length === 0) return setError('Pick at least one day.');
        setBusy(true);
        setError(null);
        try {
            await saveMedication(householdId, item?.id ?? null, {
                personId,
                name,
                dose,
                instructions,
                times: cleanTimes,
                days: asNeeded || everyDay ? null : days,
                startsOn,
                endsOn: endsOn || null,
                supply: numberOrNull(supply),
                refillAt: numberOrNull(refillAt),
                active,
            });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form onSubmit={(event) => void handleSubmit(event)}>
            <Stack gap="md">
                <FormField label="For" htmlFor="medPerson">
                    <select id="medPerson" className="input" value={personId} onChange={(e) => setPersonId(e.target.value)}>
                        {people.map((p) => (
                            <option key={p.person_id} value={p.person_id}>
                                {p.display_name}
                            </option>
                        ))}
                    </select>
                </FormField>
                <div className="chore-form__grid">
                    <FormField label="Medicine" htmlFor="medName">
                        <Input id="medName" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
                    </FormField>
                    <FormField label="Dose" htmlFor="medDose" hint="For example 1 tablet, 5 ml, 500 mg">
                        <Input id="medDose" value={dose} onChange={(e) => setDose(e.target.value)} maxLength={120} />
                    </FormField>
                </div>

                <fieldset className="med-fieldset">
                    <legend>When</legend>
                    <label className="med-check">
                        <input type="checkbox" checked={asNeeded} onChange={(e) => setAsNeeded(e.target.checked)} />
                        As needed (no reminders)
                    </label>
                    {!asNeeded && (
                        <>
                            <div className="med-times">
                                {times.map((time, i) => (
                                    <div key={i} className="med-time">
                                        <Input
                                            type="time"
                                            aria-label={`Time ${i + 1}`}
                                            value={time}
                                            onChange={(e) => setTimes((all) => all.map((t, j) => (j === i ? e.target.value : t)))}
                                        />
                                        {times.length > 1 && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => setTimes((all) => all.filter((_, j) => j !== i))}
                                            >
                                                Remove
                                            </Button>
                                        )}
                                    </div>
                                ))}
                                {times.length < 8 && (
                                    <Button variant="secondary" size="sm" onClick={() => setTimes((all) => [...all, '20:00'])}>
                                        Add a time
                                    </Button>
                                )}
                            </div>
                            <label className="med-check">
                                <input type="checkbox" checked={everyDay} onChange={(e) => setEveryDay(e.target.checked)} />
                                Every day
                            </label>
                            {!everyDay && (
                                <div className="med-days" role="group" aria-label="Days">
                                    {WEEKDAYS.map((label, day) => (
                                        <label key={label} className="med-check">
                                            <input type="checkbox" checked={days.includes(day)} onChange={() => toggleDay(day)} />
                                            {label}
                                        </label>
                                    ))}
                                </div>
                            )}
                        </>
                    )}
                </fieldset>

                <FormField label="Instructions" htmlFor="medInstructions" hint="For example: with food, not with milk">
                    <Input id="medInstructions" value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={500} />
                </FormField>

                <div className="chore-form__grid">
                    <FormField label="Starts" htmlFor="medStarts">
                        <Input id="medStarts" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} required />
                    </FormField>
                    <FormField label="Ends" htmlFor="medEnds" hint="Leave empty if it's ongoing">
                        <Input id="medEnds" type="date" value={endsOn} min={startsOn} onChange={(e) => setEndsOn(e.target.value)} />
                    </FormField>
                    <FormField label="Doses on hand" htmlFor="medSupply" hint="Counts down as doses are taken">
                        <Input id="medSupply" type="number" min={0} inputMode="numeric" value={supply} onChange={(e) => setSupply(e.target.value)} />
                    </FormField>
                    <FormField label="Remind to refill at" htmlFor="medRefill">
                        <Input id="medRefill" type="number" min={0} inputMode="numeric" value={refillAt} onChange={(e) => setRefillAt(e.target.value)} />
                    </FormField>
                </div>

                {item && (
                    <label className="med-check">
                        <input type="checkbox" checked={!active} onChange={(e) => setActive(!e.target.checked)} />
                        Paused (no reminders)
                    </label>
                )}

                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="ghost">Cancel</Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        {item ? 'Save' : 'Add'}
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
