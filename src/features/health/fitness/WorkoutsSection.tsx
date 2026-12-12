import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import {
    Alert,
    Button,
    DialogCloseButton,
    FormField,
    Input,
    Spinner,
    Stack,
    useConfirm,
} from '../../../components/ui';
import { ChevronDownIcon } from '../../../components/icons';
import { getErrorMessage } from '../../../lib/auth';
import { formatMonthDay, localDay } from '../../../lib/dates';
import { throwFunctionError } from '../../../lib/functionError';
import { supabase } from '../../../lib/supabase';
import {
    deleteRoutine,
    deleteSession,
    saveRoutine,
    saveSession,
    useGoals,
    useRoutines,
    useSessions,
    type Routine,
    type RoutineItem,
    type Session,
} from './fitnessApi';
import { useFoodWeek } from '../food/foodApi';
import { useMyProfile } from '../healthApi';
import { useHealthSettings } from '../healthSettingsApi';
import { showTargets } from '../safety';
import { MeasurementsPanel } from './MeasurementsPanel';
import { ProgressChart } from './ProgressChart';
import {
    describeSet,
    FELT_LABELS,
    formatMinutes,
    formatVolume,
    routineDays,
    sessionVolume,
    weekStart,
    type Felt,
} from './workoutMath';
import { proteinLine, workoutNotes } from './workoutNotes';
import { weekAverages } from '../food/suggestFoods';
import type { WorkoutPlan } from '../../../../supabase/functions/_shared/workoutPlan.ts';

const GOALS = [
    ['build_strength', 'Build strength'],
    ['lose_weight', 'Lose weight'],
    ['improve_endurance', 'Improve endurance'],
    ['stay_active', 'Stay active'],
    ['custom', 'A balanced week'],
] as const;

const EQUIPMENT = ['dumbbells', 'barbell', 'kettlebell', 'bands', 'machine', 'bench'];

/**
 * Workouts (health_fitness_phase80).
 *
 * A week can come from GymFit's catalog through health-workouts, or be written
 * by hand. The composed week is Veldrune's own `_shared/workoutPlan.ts`; GymFit
 * supplies exercises, instructions and the credit their terms require.
 *
 * With no GymFit key the Suggest step says so plainly and the by-hand routine
 * still works, so the section is never a dead end.
 */
export function WorkoutsSection() {
    const { routines, loading, error } = useRoutines();
    const { sessions } = useSessions();
    const { goals } = useGoals();
    const { data: profile } = useMyProfile();
    const [suggestOpen, setSuggestOpen] = useState(false);
    const [sessionOpen, setSessionOpen] = useState(false);

    // The week's lines (part 4): a clinician note, a plant-based diet note and the
    // sessions done so far. The protein line needs the food week, so it waits for
    // the suggestion dialog rather than adding a request to this page.
    const weekFrom = weekStart(localDay(new Date()));
    const sessionsThisWeek = sessions.filter((session) => session.day >= weekFrom).length;
    const notes = profile
        ? workoutNotes({ conditions: profile.conditions, diets: profile.diets, goals, sessionsThisWeek })
        : [];

    return (
        <section className="fitness-section" aria-labelledby="workouts-title">
            <div className="fitness-head">
                <div>
                    <h2 id="workouts-title" className="fitness-head__title">
                        Workouts
                    </h2>
                    <p className="muted">A week to follow, and the sessions you actually did. Only you see them.</p>
                </div>
                <div className="fitness-head__actions">
                    <Button variant="secondary" onClick={() => setSuggestOpen(true)}>
                        Suggest a week
                    </Button>
                    <Button onClick={() => setSessionOpen(true)}>Log a workout</Button>
                </div>
            </div>

            {error && <Alert tone="error">{error}</Alert>}

            {notes.length > 0 && (
                <ul className="list-reset fitness-notes" aria-label="Worth knowing">
                    {notes.map((note) => (
                        <li key={note} className="fitness-notes__line">
                            {note}
                        </li>
                    ))}
                </ul>
            )}

            <section className="fitness-panel" aria-labelledby="routines-title">
                <h3 id="routines-title" className="fitness-panel__title">
                    My routines
                </h3>
                {loading && routines.length === 0 && <Spinner />}
                {!loading && routines.length === 0 && (
                    <p className="muted">No routine saved yet. Suggest a week, or build one by hand.</p>
                )}
                <ul className="list-reset fitness-route-list">
                    {routines.map((routine) => (
                        <RoutineCard key={routine.id} routine={routine} />
                    ))}
                </ul>
            </section>

            <section className="fitness-panel" aria-labelledby="sessions-title">
                <h3 id="sessions-title" className="fitness-panel__title">
                    Recent workouts
                </h3>
                {sessions.length === 0 ? (
                    <p className="muted">Nothing logged yet.</p>
                ) : (
                    <ul className="list-reset session-list">
                        {sessions.slice(0, 6).map((session) => (
                            <SessionRow key={session.id} session={session} />
                        ))}
                    </ul>
                )}
            </section>

            <section className="fitness-panel" aria-labelledby="progress-title">
                <h3 id="progress-title" className="fitness-panel__title">
                    Progress
                </h3>
                <ProgressChart
                    sessions={sessions.map((session) => ({
                        day: session.day,
                        minutes: session.minutes,
                        volume: sessionVolume(session.sets),
                    }))}
                />
            </section>

            <MeasurementsPanel />

            <SuggestDialog open={suggestOpen} onOpenChange={setSuggestOpen} />
            <SessionDialog open={sessionOpen} onOpenChange={setSessionOpen} routines={routines} />
        </section>
    );
}

function RoutineCard({ routine }: { routine: Routine }) {
    const confirm = useConfirm();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const days = routineDays(routine.items);

    async function remove() {
        if (!(await confirm(`Delete the routine “${routine.name}”? Workouts you logged stay.`))) return;
        setBusy(true);
        try {
            await deleteRoutine(routine.id);
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <li className="routine">
            <details>
                <summary className="routine__summary">
                    <ChevronDownIcon className="routine__caret" />
                    <span className="routine__name">{routine.name}</span>
                    <span className="muted routine__meta">
                        {routine.daysPerWeek} {routine.daysPerWeek === 1 ? 'day' : 'days'} a week · {formatMinutes(routine.minutes)} a
                        session
                    </span>
                </summary>
                <div className="routine__body">
                    {days.length === 0 && <p className="muted">This routine has no exercises yet.</p>}
                    {days.map((day) => (
                        <div key={day.day} className="routine__day">
                            <p className="routine__day-title">Day {day.day + 1}</p>
                            <ul className="list-reset routine__items">
                                {day.items.map((item) => (
                                    <li key={item.id ?? `${day.day}-${item.position}`} className="routine__item">
                                        <span>{item.exerciseName}</span>
                                        <span className="muted">{describeSet(item)}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                    <div className="routine__actions">
                        {routine.source === 'gymfit' && (
                            <p className="muted routine__credit">
                                Exercise data by{' '}
                                <a className="link" href="https://gymfit-api.com" target="_blank" rel="noreferrer">
                                    GymFit
                                </a>
                            </p>
                        )}
                        <Button variant="ghost" size="sm" loading={busy} onClick={() => void remove()}>
                            Delete routine
                        </Button>
                    </div>
                    {error && <Alert tone="error">{error}</Alert>}
                </div>
            </details>
        </li>
    );
}

function SessionRow({ session }: { session: Session }) {
    const confirm = useConfirm();
    const [error, setError] = useState<string | null>(null);
    const volume = sessionVolume(session.sets);

    return (
        <li className="session">
            <div>
                <p className="session__name">{session.name}</p>
                <p className="muted session__meta">
                    {formatMonthDay(session.day)} · {formatMinutes(session.minutes)}
                    {volume > 0 ? ` · ${formatVolume(volume)}` : ''}
                    {session.felt ? ` · ${FELT_LABELS[session.felt]}` : ''}
                </p>
            </div>
            <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                    void (async () => {
                        if (!(await confirm('Delete this workout?'))) return;
                        try {
                            await deleteSession(session.id);
                        } catch (err) {
                            setError(getErrorMessage(err));
                        }
                    })()
                }
            >
                Delete
            </Button>
            {error && <Alert tone="error">{error}</Alert>}
        </li>
    );
}

// ---------- Suggest a week ----------

function SuggestDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close workout-dialog">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Suggest a week</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        A week of exercises from GymFit’s catalog, arranged by Veldrune. Save it as a routine and follow it, or change it
                        as you go.
                    </Dialog.Description>
                    {open && <SuggestForm onDone={() => onOpenChange(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function SuggestForm({ onDone }: { onDone: () => void }) {
    const [goal, setGoal] = useState<string>('stay_active');
    const [experience, setExperience] = useState('beginner');
    const [equipment, setEquipment] = useState<string[]>([]);
    const [minutes, setMinutes] = useState('45');
    const [days, setDays] = useState('3');
    const [plan, setPlan] = useState<WorkoutPlan | null>(null);
    const [credit, setCredit] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const { data: profile } = useMyProfile();
    const { settings } = useHealthSettings();
    const { goals } = useGoals();
    const { days: foodDays } = useFoodWeek(weekStart(localDay(new Date())));

    // The protein line, only against a target the person set and still shows
    const entries = [...foodDays.values()].flat().map((row) => ({
        day: row.day,
        meal: row.meal,
        description: row.description,
        brand: row.brand,
        amount: row.amount,
        unit: row.unit,
        source: row.source,
        fdcId: row.fdcId,
        customFoodId: row.customFoodId,
        customRecipeId: row.customRecipeId,
        values: { kcal: row.values.kcal, protein: row.values.protein, fiber: row.values.fiber },
    }));
    const week = weekAverages(entries);
    const protein = profile
        ? proteinLine({
              goals: [{ kind: goal, status: 'active' }, ...goals],
              proteinPerDay: week.perDay.protein,
              proteinTargetG: showTargets(settings) ? (settings?.targets.proteinG ?? null) : null,
          })
        : null;

    function toggleEquipment(item: string) {
        setEquipment((current) => (current.includes(item) ? current.filter((x) => x !== item) : [...current, item]));
    }

    async function build() {
        setBusy(true);
        setError(null);
        setPlan(null);
        try {
            const { data, error: fnError } = await supabase.functions.invoke('health-workouts', {
                body: {
                    action: 'suggest',
                    goal,
                    experience,
                    equipment,
                    minutes: Number(minutes) || 45,
                    daysPerWeek: Number(days) || 3,
                },
            });
            if (fnError) await throwFunctionError(fnError);
            const answer = data as { plan?: WorkoutPlan; credit?: { text?: string } } | null;
            if (!answer?.plan) throw new Error('The exercise library gave no week.');
            setPlan(answer.plan);
            setCredit(answer.credit?.text ?? null);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function save() {
        if (!plan) return;
        setSaving(true);
        setError(null);
        try {
            const items: RoutineItem[] = plan.days.flatMap((day, dayIndex) =>
                day.items.map((item, position) => ({
                    dayIndex,
                    position,
                    exerciseId: item.exerciseId,
                    exerciseName: item.name,
                    sets: item.sets,
                    reps: item.reps,
                    restSeconds: item.restSeconds,
                    minutes: item.durationSeconds ? Math.max(1, Math.round(item.durationSeconds / 60)) : null,
                    notes: item.why,
                })),
            );
            await saveRoutine({
                name: `Suggested week (${GOALS.find(([key]) => key === goal)?.[1] ?? 'balanced'})`,
                goalKind: goal,
                daysPerWeek: plan.days.length,
                minutes: Number(minutes) || 45,
                experience,
                equipment,
                source: 'gymfit',
                items,
            });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setSaving(false);
        }
    }

    return (
        <Stack gap="md">
            <div className="fitness-grid">
                <FormField label="What for" htmlFor="suggestGoal">
                    <select id="suggestGoal" className="input" value={goal} onChange={(event) => setGoal(event.target.value)}>
                        {GOALS.map(([key, label]) => (
                            <option key={key} value={key}>
                                {label}
                            </option>
                        ))}
                    </select>
                </FormField>
                <FormField label="How much experience" htmlFor="suggestExperience">
                    <select id="suggestExperience" className="input" value={experience} onChange={(event) => setExperience(event.target.value)}>
                        <option value="beginner">Beginner</option>
                        <option value="intermediate">Intermediate</option>
                        <option value="advanced">Advanced</option>
                    </select>
                </FormField>
                <FormField label="Minutes a session" htmlFor="suggestMinutes">
                    <Input id="suggestMinutes" type="number" min="10" max="180" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
                </FormField>
                <FormField label="Days a week" htmlFor="suggestDays">
                    <Input id="suggestDays" type="number" min="1" max="6" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
                </FormField>
            </div>

            <fieldset className="fitness-fieldset">
                <legend>What you have</legend>
                <div className="fitness-checks">
                    {EQUIPMENT.map((item) => (
                        <label key={item} className="med-check">
                            <input type="checkbox" checked={equipment.includes(item)} onChange={() => toggleEquipment(item)} />
                            {item}
                        </label>
                    ))}
                </div>
                <p className="muted">Leave them all unticked for a week that needs nothing but you and the floor.</p>
            </fieldset>

            {error && <Alert tone="error">{error}</Alert>}

            {!plan ? (
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="ghost">Cancel</Button>
                    </Dialog.Close>
                    <Button loading={busy} onClick={() => void build()}>
                        Build my week
                    </Button>
                </div>
            ) : (
                <div className="workout-plan">
                    {protein && <p className="fitness-notes__line">{protein}</p>}
                    {plan.reasons.length > 0 && (
                        <ul className="list-reset workout-plan__reasons">
                            {plan.reasons.map((reason) => (
                                <li key={reason} className="muted">
                                    {reason}
                                </li>
                            ))}
                        </ul>
                    )}
                    {plan.days.map((day, index) => (
                        <div key={`${day.name}-${index}`} className="workout-plan__day">
                            <p className="workout-plan__day-title">
                                Day {index + 1} · {day.name}
                            </p>
                            <ul className="list-reset routine__items">
                                {day.items.map((item) => (
                                    <li key={item.exerciseId} className="routine__item">
                                        <span>{item.name}</span>
                                        <span className="muted">
                                            {item.sets} × {item.reps ?? `${Math.round((item.durationSeconds ?? 0) / 60)} min`}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                    {plan.note && <p className="muted">{plan.note}</p>}
                    {credit && <p className="muted workout-plan__credit">{credit}</p>}
                    <div className="dialog__actions">
                        <Button variant="ghost" onClick={() => setPlan(null)}>
                            Change the settings
                        </Button>
                        <Button loading={saving} onClick={() => void save()}>
                            Save as my routine
                        </Button>
                    </div>
                </div>
            )}
        </Stack>
    );
}

// ---------- Log a workout ----------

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

function SessionDialog({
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
        if (!name.trim()) return setError('What was the workout called?');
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
                <FormField label="What it was" htmlFor="sessionName">
                    <Input id="sessionName" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
                </FormField>
                <FormField label="Minutes" htmlFor="sessionMinutes">
                    <Input id="sessionMinutes" type="number" min="1" max="600" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
                </FormField>
                <FormField label="How it felt" htmlFor="sessionFelt">
                    <select id="sessionFelt" className="input" value={felt} onChange={(event) => setFelt(event.target.value as Felt | '')}>
                        <option value="">Rather not say</option>
                        {Object.entries(FELT_LABELS).map(([key, label]) => (
                            <option key={key} value={key}>
                                {label}
                            </option>
                        ))}
                    </select>
                </FormField>
            </div>

            {routines.length > 0 && (
                <FormField label="Start from a routine" htmlFor="sessionRoutine" hint="Fills the exercises in; you can change them">
                    <select id="sessionRoutine" className="input" value={routineId} onChange={(event) => fillFromRoutine(event.target.value)}>
                        <option value="">Nothing, I’ll type it</option>
                        {routines.map((routine) => (
                            <option key={routine.id} value={routine.id}>
                                {routine.name}
                            </option>
                        ))}
                    </select>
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
