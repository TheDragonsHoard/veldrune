import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Stack } from '../../components/ui';
import type { PantryItem } from '../kitchen/kitchenApi';
import {
    KIND_LABELS,
    TIME_LABELS,
    WEEKDAY_SHORT,
    messageOf,
    saveRoutine,
    type Pet,
    type Routine,
    type RoutineFrequency,
    type RoutineKind,
    type TimeOfDay,
} from './petsApi';

const KINDS = Object.keys(KIND_LABELS) as RoutineKind[];
const TIMES = Object.keys(TIME_LABELS) as TimeOfDay[];

interface RoutineFormProps {
    householdId: string;
    pets: Pet[];
    pantry: PantryItem[];
    initial: Routine | null;
    onSaved: (message: string) => Promise<void>;
    onCancel: () => void;
}

/** Add or edit a routine: which pet, what, when, and what it uses from the pantry. */
export function RoutineForm({ householdId, pets, pantry, initial, onSaved, onCancel }: RoutineFormProps) {
    const [pantryItemId, setPantryItemId] = useState(initial?.pantry_item_id ?? '');
    const [pantryAmount, setPantryAmount] = useState(String(initial?.pantry_amount ?? 1));
    const pantryItem = pantry.find((p) => p.id === pantryItemId);
    const [petId, setPetId] = useState(initial?.pet_id ?? pets[0]?.id ?? '');
    const [kind, setKind] = useState<RoutineKind>(initial?.kind ?? 'feed');
    const [title, setTitle] = useState(initial?.title ?? '');
    const [detail, setDetail] = useState(initial?.detail ?? '');
    const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(initial?.time_of_day ?? 'morning');
    const [frequency, setFrequency] = useState<RoutineFrequency>(initial?.frequency ?? 'daily');
    const [weekdays, setWeekdays] = useState<number[]>(initial?.weekdays ?? []);
    const [sortOrder, setSortOrder] = useState(String(initial?.sort_order ?? 100));
    const [active, setActive] = useState(initial?.active ?? true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function toggleDay(day: number, checked: boolean) {
        setWeekdays((prev) =>
            checked ? [...new Set([...prev, day])].sort((a, b) => a - b) : prev.filter((d) => d !== day),
        );
    }

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError(null);

        if (!petId) {
            setError('Add a pet first.');
            return;
        }

        setBusy(true);
        try {
            await saveRoutine(householdId, {
                id: initial?.id ?? null,
                petId,
                kind,
                title: title.trim(),
                detail: detail.trim(),
                timeOfDay,
                frequency,
                weekdays,
                sortOrder: Number(sortOrder) || 100,
                active,
                pantryItemId: pantryItemId || null,
                pantryAmount: pantryItemId ? Number(pantryAmount) || 1 : null,
            });
            await onSaved(initial ? `Saved ${title.trim()}.` : `Added ${title.trim()}.`);
        } catch (err) {
            setError(messageOf(err));
            setBusy(false);
        }
    }

    return (
        <form className="chore-form" onSubmit={handleSubmit}>
            <Stack gap="md">
                {error && <Alert tone="error">{error}</Alert>}

                <div className="chore-form__grid">
                    <FormField label="Pet" htmlFor="routinePet">
                        <select
                            id="routinePet"
                            className="input"
                            value={petId}
                            onChange={(e) => setPetId(e.target.value)}
                        >
                            {pets.map((pet) => (
                                <option key={pet.id} value={pet.id}>
                                    {pet.name}
                                </option>
                            ))}
                        </select>
                    </FormField>

                    <FormField label="Kind" htmlFor="routineKind">
                        <select
                            id="routineKind"
                            className="input"
                            value={kind}
                            onChange={(e) => setKind(e.target.value as RoutineKind)}
                        >
                            {KINDS.map((k) => (
                                <option key={k} value={k}>
                                    {KIND_LABELS[k]}
                                </option>
                            ))}
                        </select>
                    </FormField>

                    <FormField label="Task" htmlFor="routineTitle">
                        <Input
                            id="routineTitle"
                            required
                            maxLength={120}
                            placeholder="Morning feeding"
                            value={title}
                            onChange={(e) => setTitle(e.target.value)}
                        />
                    </FormField>

                    <FormField label="Time of day" htmlFor="routineTime">
                        <select
                            id="routineTime"
                            className="input"
                            value={timeOfDay}
                            onChange={(e) => setTimeOfDay(e.target.value as TimeOfDay)}
                        >
                            {TIMES.map((t) => (
                                <option key={t} value={t}>
                                    {TIME_LABELS[t]}
                                </option>
                            ))}
                        </select>
                    </FormField>

                    <FormField label="How often" htmlFor="routineFrequency">
                        <select
                            id="routineFrequency"
                            className="input"
                            value={frequency}
                            onChange={(e) => setFrequency(e.target.value as RoutineFrequency)}
                        >
                            <option value="daily">Every day</option>
                            <option value="weekly">Weekly</option>
                        </select>
                    </FormField>

                    <FormField label="Order" htmlFor="routineOrder" hint="Lower numbers show first">
                        <Input
                            id="routineOrder"
                            type="number"
                            min={0}
                            value={sortOrder}
                            onChange={(e) => setSortOrder(e.target.value)}
                        />
                    </FormField>
                </div>

                {frequency === 'weekly' && (
                    <FormField label="Days" htmlFor="routineDays">
                        <div id="routineDays" className="weekday-picker">
                            {WEEKDAY_SHORT.map((label, index) => (
                                <label key={label}>
                                    <input
                                        type="checkbox"
                                        checked={weekdays.includes(index)}
                                        onChange={(e) => toggleDay(index, e.target.checked)}
                                    />
                                    {label}
                                </label>
                            ))}
                        </div>
                    </FormField>
                )}

                <FormField label="Details" htmlFor="routineDetail" hint="Optional">
                    <Input
                        id="routineDetail"
                        maxLength={500}
                        placeholder="Half a can, given with the morning pill"
                        value={detail}
                        onChange={(e) => setDetail(e.target.value)}
                    />
                </FormField>

                <div className="chore-form__grid">
                    <FormField
                        label="Uses from the pantry"
                        htmlFor="routinePantry"
                        hint="Optional. Each time it's done, this comes out of the pantry; running low puts it on the shopping list."
                    >
                        <select
                            id="routinePantry"
                            className="input"
                            value={pantryItemId}
                            onChange={(e) => setPantryItemId(e.target.value)}
                        >
                            <option value="">Nothing</option>
                            {pantry.map((p) => (
                                <option key={p.id} value={p.id}>
                                    {p.name} ({Number(p.quantity)} {p.unit} now)
                                </option>
                            ))}
                        </select>
                    </FormField>
                    {pantryItem && (
                        <FormField label={`How much each time (${pantryItem.unit})`} htmlFor="routinePantryAmount">
                            <Input
                                id="routinePantryAmount"
                                type="number"
                                min={0}
                                step="any"
                                value={pantryAmount}
                                onChange={(e) => setPantryAmount(e.target.value)}
                            />
                        </FormField>
                    )}
                </div>

                {kind === 'medication' && (
                    <Alert tone="info">
                        Veldrune records that the dose was given. Enter the dose in the details exactly as
                        the label or your vet says.
                    </Alert>
                )}

                <label className="share-option">
                    <input
                        type="checkbox"
                        checked={active}
                        onChange={(e) => setActive(e.target.checked)}
                    />
                    <span>Active</span>
                </label>

                <div className="row">
                    <Button type="submit" loading={busy}>
                        {initial ? 'Save changes' : 'Add task'}
                    </Button>
                    <Button variant="ghost" onClick={onCancel}>
                        Cancel
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
