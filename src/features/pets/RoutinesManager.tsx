import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, FormField, Input, Stack, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import type { PantryItem } from '../kitchen/kitchenApi';
import {
    KIND_LABELS,
    SPECIES_LABELS,
    TIME_LABELS,
    WEEKDAY_SHORT,
    deleteRoutine,
    messageOf,
    savePet,
    saveRoutine,
    setupDefaultPets,
    type Pet,
    type PetSpecies,
    type RoutineFrequency,
    type RoutineKind,
    type Routine,
    type TimeOfDay,
} from './petsApi';
import type { PetsData } from './usePets';

interface RoutinesManagerProps {
    householdId: string;
    data: PetsData;
}

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

const KINDS = Object.keys(KIND_LABELS) as RoutineKind[];
const TIMES = Object.keys(TIME_LABELS) as TimeOfDay[];
const SPECIES = Object.keys(SPECIES_LABELS) as PetSpecies[];

function scheduleText(r: Routine): string {
    const when =
        r.frequency === 'daily'
            ? 'Every day'
            : (r.weekdays ?? []).map((d) => WEEKDAY_SHORT[d]).join(', ');
    return `${TIME_LABELS[r.time_of_day]} · ${when}${r.active ? '' : ' · Off'}`;
}

export function RoutinesManager({ householdId, data }: RoutinesManagerProps) {
    const confirm = useConfirm();
    const [editingPet, setEditingPet] = useState<Pet | 'new' | null>(null);
    const [editingRoutine, setEditingRoutine] = useState<Routine | 'new' | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [notice, setNotice] = useState<Notice | null>(null);

    async function run(key: string, action: () => Promise<unknown>, success: string) {
        setBusy(key);
        setNotice(null);
        try {
            await action();
            setNotice({ tone: 'success', text: success });
            await data.refresh();
        } catch (err) {
            setNotice({ tone: 'error', text: messageOf(err) });
        } finally {
            setBusy(null);
        }
    }

    async function removeRoutine(routine: Routine) {
        if (!await confirm(`Delete "${routine.title}"? Past entries stay in the history.`)) return;
        void run(`del-${routine.id}`, () => deleteRoutine(routine.id), `${routine.title} deleted.`);
    }

    return (
        <Stack gap="lg">
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            <Card elevated>
                <Stack gap="md">
                    <header className="page-heading">
                        <p className="eyebrow">Care</p>
                        <h2>Pets</h2>
                    </header>

                    {data.pets.length === 0 && (
                        <Stack gap="sm">
                            <p className="muted">
                                No pets yet. Set up the dog and cat to start with the routines described for them,
                                then change anything.
                            </p>
                            <div>
                                <Button
                                    loading={busy === 'setup'}
                                    onClick={() =>
                                        void run(
                                            'setup',
                                            () => setupDefaultPets(householdId),
                                            'Dog and cat set up. Review their routines below.',
                                        )
                                    }
                                >
                                    Set up the dog and cat
                                </Button>
                            </div>
                        </Stack>
                    )}

                    {data.pets.length > 0 && (
                        <ul className="list-reset routine-list">
                            {data.pets.map((pet) => (
                                <li key={pet.id} className="routine-manage__row">
                  <span className="routine-manage__info">
                    <strong>{pet.name}</strong>
                    <span className="muted">{SPECIES_LABELS[pet.species]}</span>
                  </span>
                                    <Button variant="ghost" size="sm" onClick={() => setEditingPet(pet)}>
                                        Edit
                                    </Button>
                                </li>
                            ))}
                        </ul>
                    )}

                    {editingPet ? (
                        <PetForm
                            householdId={householdId}
                            initial={editingPet === 'new' ? null : editingPet}
                            onSaved={async (message) => {
                                setEditingPet(null);
                                setNotice({ tone: 'success', text: message });
                                await data.refresh();
                            }}
                            onCancel={() => setEditingPet(null)}
                        />
                    ) : (
                        <div>
                            <Button variant="secondary" size="sm" onClick={() => setEditingPet('new')}>
                                Add a pet
                            </Button>
                        </div>
                    )}
                </Stack>
            </Card>

            <Card elevated>
                <Stack gap="md">
                    <header className="page-heading">
                        <p className="eyebrow">Routines</p>
                        <h2>Schedule</h2>
                        <p className="muted">
                            Each task appears on the Today board on the days it's due. For medication, Veldrune
                            records what was given and when. It doesn't calculate doses, so follow the label or
                            your vet.
                        </p>
                    </header>

                    {editingRoutine ? (
                        <RoutineForm
                            householdId={householdId}
                            pets={data.pets}
                            pantry={data.pantry}
                            initial={editingRoutine === 'new' ? null : editingRoutine}
                            onSaved={async (message) => {
                                setEditingRoutine(null);
                                setNotice({ tone: 'success', text: message });
                                await data.refresh();
                            }}
                            onCancel={() => setEditingRoutine(null)}
                        />
                    ) : (
                        <div>
                            <Button
                                variant="secondary"
                                size="sm"
                                disabled={data.pets.length === 0}
                                onClick={() => setEditingRoutine('new')}
                            >
                                New task
                            </Button>
                        </div>
                    )}

                    {data.pets.map((pet) => {
                        const items = data.routines.filter((r) => r.pet_id === pet.id);

                        return (
                            <section key={pet.id} className="routine-manage">
                                <h3 className="pet-label">{pet.name}</h3>
                                {items.length === 0 ? (
                                    <p className="muted">No tasks yet.</p>
                                ) : (
                                    <ul className="list-reset routine-list">
                                        {items.map((routine) => (
                                            <li
                                                key={routine.id}
                                                className={cn('routine-manage__row', !routine.active && 'routine-manage__row--off')}
                                            >
                        <span className="routine-manage__info">
                          <strong>{routine.title}</strong>
                          <span className="pill pill--kind">{KIND_LABELS[routine.kind]}</span>
                          <span className="muted">{scheduleText(routine)}</span>
                        </span>
                                                <span className="routine-manage__actions">
                          <Button variant="ghost" size="sm" onClick={() => setEditingRoutine(routine)}>
                            Edit
                          </Button>
                          <Button
                              variant="ghost"
                              size="sm"
                              loading={busy === `del-${routine.id}`}
                              onClick={() => removeRoutine(routine)}
                          >
                            Delete
                          </Button>
                        </span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>
                        );
                    })}
                </Stack>
            </Card>
        </Stack>
    );
}

interface PetFormProps {
    householdId: string;
    initial: Pet | null;
    onSaved: (message: string) => Promise<void>;
    onCancel: () => void;
}

function PetForm({ householdId, initial, onSaved, onCancel }: PetFormProps) {
    const [name, setName] = useState(initial?.name ?? '');
    const [species, setSpecies] = useState<PetSpecies>(initial?.species ?? 'dog');
    const [notes, setNotes] = useState(initial?.notes ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError(null);
        setBusy(true);
        try {
            await savePet(householdId, {
                id: initial?.id ?? null,
                name: name.trim(),
                species,
                notes: notes.trim(),
            });
            await onSaved(initial ? `Saved ${name.trim()}.` : `Added ${name.trim()}.`);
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
                    <FormField label="Name" htmlFor="petName">
                        <Input
                            id="petName"
                            required
                            maxLength={60}
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                        />
                    </FormField>
                    <FormField label="Species" htmlFor="petSpecies">
                        <select
                            id="petSpecies"
                            className="input"
                            value={species}
                            onChange={(e) => setSpecies(e.target.value as PetSpecies)}
                        >
                            {SPECIES.map((s) => (
                                <option key={s} value={s}>
                                    {SPECIES_LABELS[s]}
                                </option>
                            ))}
                        </select>
                    </FormField>
                </div>

                <FormField label="Notes" htmlFor="petNotes" hint="Optional">
                    <Input
                        id="petNotes"
                        maxLength={1000}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                    />
                </FormField>

                <div className="row">
                    <Button type="submit" loading={busy}>
                        {initial ? 'Save changes' : 'Add pet'}
                    </Button>
                    <Button variant="ghost" onClick={onCancel}>
                        Cancel
                    </Button>
                </div>
            </Stack>
        </form>
    );
}

interface RoutineFormProps {
    householdId: string;
    pets: Pet[];
    pantry: PantryItem[];
    initial: Routine | null;
    onSaved: (message: string) => Promise<void>;
    onCancel: () => void;
}

function RoutineForm({ householdId, pets, pantry, initial, onSaved, onCancel }: RoutineFormProps) {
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
