import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Select, Stack } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { localDay } from '../../../lib/dates';
import { saveSession, type Routine } from './fitnessApi';
import { FELT_LABELS, type Felt } from './workoutMath';

interface SetDraft {
    key: string;
    name: string;
    sets: string;
    reps: string;
    weight: string;
}

function emptySet(): SetDraft {
    return { key: crypto.randomUUID(), name: '', sets: '3', reps: '8', weight: '' };
}

/** Logging a workout, filled from a routine or typed from scratch. */
export function SessionDialog({
    open,
    onOpenChange,
    routines,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    routines: Routine[];
}) {
    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close workout-dialog">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Log a workout</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        What you did, so the week’s progress adds up. Only what you type is recorded.
                    </Dialog.Description>
                    {open && <SessionForm routines={routines} onDone={() => onOpenChange(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function SessionForm({ routines, onDone }: { routines: Routine[]; onDone: () => void }) {
    const [day, setDay] = useState(localDay(new Date()));
    const [name, setName] = useState('');
    const [minutes, setMinutes] = useState('45');
    const [felt, setFelt] = useState<Felt | ''>('good');
    const [notes, setNotes] = useState('');
    const [routineId, setRoutineId] = useState('');
    const [rows, setRows] = useState<SetDraft[]>([emptySet()]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [nameError, setNameError] = useState<string | null>(null);

    function update(key: string, patch: Partial<SetDraft>) {
        setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
    }

    /** Choosing a routine fills the day's exercises in, so nothing is retyped. */
    function fillFromRoutine(id: string) {
        setRoutineId(id);
        const routine = routines.find((item) => item.id === id);
        if (!routine) return;
        const items = routine.items
            .filter((item) => item.exerciseName)
            .slice(0, 12)
            .map((item) => ({
                key: crypto.randomUUID(),
                name: item.exerciseName,
                sets: item.sets?.toString() ?? '3',
                reps: item.reps?.toString() ?? '',
                weight: '',
            }));
        if (items.length > 0) setRows(items);
        if (!name.trim()) setName(routine.name);
        setMinutes(String(routine.minutes));
    }

    async function save() {
        if (!name.trim()) return setNameError('What was the workout called?');
        setNameError(null);
        setBusy(true);
        setError(null);
        try {
            await saveSession({
                day,
                name,
                minutes: Number(minutes) || null,
                felt: felt || null,
                notes,
                routineId: routineId || null,
                sets: rows
                    .filter((row) => row.name.trim())
                    .map((row) => ({
                        exerciseId: null,
                        exerciseName: row.name,
                        sets: row.sets.trim() ? Number(row.sets) : null,
                        reps: row.reps.trim() ? Number(row.reps) : null,
                        weightKg: row.weight.trim() ? Number(row.weight) : null,
                        durationSeconds: null,
                        distanceM: null,
                    })),
            });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <Stack gap="md">
            <div className="fitness-grid">
                <FormField label="Day" htmlFor="sessionDay">
                    <Input id="sessionDay" type="date" value={day} max={localDay(new Date())} onChange={(event) => setDay(event.target.value)} />
                </FormField>
                <FormField label="What it was" htmlFor="sessionName" error={nameError ?? undefined}>
                    <Input
                        id="sessionName"
                        value={name}
                        onChange={(event) => {
                            setName(event.target.value);
                            setNameError(null);
                        }}
                        maxLength={120}
                        required
                    />
                </FormField>
                <FormField label="Minutes" htmlFor="sessionMinutes">
                    <Input id="sessionMinutes" type="number" min="1" max="600" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
                </FormField>
                <FormField label="How it felt" htmlFor="sessionFelt">
                    <Select id="sessionFelt" value={felt} onChange={(event) => setFelt(event.target.value as Felt | '')}>
                        <option value="">Rather not say</option>
                        {Object.entries(FELT_LABELS).map(([key, label]) => (
                            <option key={key} value={key}>
                                {label}
                            </option>
                        ))}
                    </Select>
                </FormField>
            </div>

            {routines.length > 0 && (
                <FormField label="Start from a routine" htmlFor="sessionRoutine" hint="Fills the exercises in; you can change them">
                    <Select id="sessionRoutine" value={routineId} onChange={(event) => fillFromRoutine(event.target.value)}>
                        <option value="">Nothing, I’ll type it</option>
                        {routines.map((routine) => (
                            <option key={routine.id} value={routine.id}>
                                {routine.name}
                            </option>
                        ))}
                    </Select>
                </FormField>
            )}

            <fieldset className="fitness-fieldset">
                <legend>Exercises</legend>
                {rows.map((row, index) => (
                    <div key={row.key} className="session-row">
                        <FormField label={`Exercise ${index + 1}`} htmlFor={`set-name-${row.key}`}>
                            <Input
                                id={`set-name-${row.key}`}
                                value={row.name}
                                onChange={(event) => update(row.key, { name: event.target.value })}
                                maxLength={160}
                                placeholder="Squat"
                            />
                        </FormField>
                        <div className="session-row__figures">
                            <FormField label="Sets" htmlFor={`set-sets-${row.key}`}>
                                <Input
                                    id={`set-sets-${row.key}`}
                                    type="number"
                                    min="1"
                                    inputMode="numeric"
                                    value={row.sets}
                                    onChange={(event) => update(row.key, { sets: event.target.value })}
                                />
                            </FormField>
                            <FormField label="Reps" htmlFor={`set-reps-${row.key}`}>
                                <Input
                                    id={`set-reps-${row.key}`}
                                    type="number"
                                    min="1"
                                    inputMode="numeric"
                                    value={row.reps}
                                    onChange={(event) => update(row.key, { reps: event.target.value })}
                                />
                            </FormField>
                            <FormField label="Weight (kg)" htmlFor={`set-weight-${row.key}`} hint="Blank for bodyweight">
                                <Input
                                    id={`set-weight-${row.key}`}
                                    type="number"
                                    min="0"
                                    step="0.5"
                                    inputMode="decimal"
                                    value={row.weight}
                                    onChange={(event) => update(row.key, { weight: event.target.value })}
                                />
                            </FormField>
                        </div>
                        {rows.length > 1 && (
                            <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                            >
                                Remove exercise
                            </Button>
                        )}
                    </div>
                ))}
                <Button variant="secondary" size="sm" onClick={() => setRows((current) => [...current, emptySet()])}>
                    Add an exercise
                </Button>
            </fieldset>

            <FormField label="Notes" htmlFor="sessionNotes" hint="Optional">
                <Input id="sessionNotes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} />
            </FormField>

            {error && <Alert tone="error">{error}</Alert>}
            <div className="dialog__actions">
                <Dialog.Close asChild>
                    <Button variant="ghost">Cancel</Button>
                </Dialog.Close>
                <Button loading={busy} onClick={() => void save()}>
                    Save the workout
                </Button>
            </div>
        </Stack>
    );
}
