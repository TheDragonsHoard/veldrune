import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Select, Stack } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { localDay } from '../../../lib/dates';
import { throwFunctionError } from '../../../lib/functionError';
import { supabase } from '../../../lib/supabase';
import { saveRoutine, useGoals, type RoutineItem } from './fitnessApi';
import { useFoodWeek } from '../food/foodApi';
import { useMyProfile } from '../healthApi';
import { useHealthSettings } from '../healthSettingsApi';
import { showTargets } from '../safety';
import { weekStart } from './workoutMath';
import { proteinLine } from './workoutNotes';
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

/** A week composed by health-workouts, or the sentence saying why it can't be. */
export function SuggestDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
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
                    <Select id="suggestGoal" value={goal} onChange={(event) => setGoal(event.target.value)}>
                        {GOALS.map(([key, label]) => (
                            <option key={key} value={key}>
                                {label}
                            </option>
                        ))}
                    </Select>
                </FormField>
                <FormField label="How much experience" htmlFor="suggestExperience">
                    <Select id="suggestExperience" value={experience} onChange={(event) => setExperience(event.target.value)}>
                        <option value="beginner">Beginner</option>
                        <option value="intermediate">Intermediate</option>
                        <option value="advanced">Advanced</option>
                    </Select>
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
