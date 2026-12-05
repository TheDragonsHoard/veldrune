import { useState } from 'react';
import { Alert, Button, Card, Stack, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import {
    KIND_LABELS,
    SPECIES_LABELS,
    TIME_LABELS,
    WEEKDAY_SHORT,
    deleteRoutine,
    messageOf,
    setupDefaultPets,
    type Pet,
    type Routine,
} from './petsApi';
import type { PetsData } from './usePets';
import { PetForm } from './PetForm';
import { RoutineForm } from './RoutineForm';

interface RoutinesManagerProps {
    householdId: string;
    data: PetsData;
    /** Only the Host chooses who a pet belongs to. */
    canSetOwner: boolean;
}

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

function scheduleText(r: Routine): string {
    const when =
        r.frequency === 'daily'
            ? 'Every day'
            : (r.weekdays ?? []).map((d) => WEEKDAY_SHORT[d]).join(', ');
    return `${TIME_LABELS[r.time_of_day]} · ${when}${r.active ? '' : ' · Off'}`;
}

/** Pets and their routines: the list, plus Add a pet and New task in place. */
export function RoutinesManager({ householdId, data, canSetOwner }: RoutinesManagerProps) {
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
                    <span className="muted">
                      {pet.owner_id ? `Belongs to ${data.members.find((m) => m.person_id === pet.owner_id)?.display_name ?? 'a former member'}` : 'Owner not set'}
                    </span>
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
                            members={data.members}
                            canSetOwner={canSetOwner}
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
