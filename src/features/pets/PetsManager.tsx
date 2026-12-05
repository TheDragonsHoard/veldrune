import { useState } from 'react';
import { Alert, Button, Card, Stack, useConfirm } from '../../components/ui';
import {
    SPECIES_LABELS,
    deletePet,
    messageOf,
    setupDefaultPets,
    type Pet,
} from './petsApi';
import { canAddPet, petsForViewer } from './petAccess';
import type { PetsData } from './usePets';
import { PetForm } from './PetForm';

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

/**
 * The Pets tab's manager (owner, Dec 4, 2026): add a pet, edit it, say who it
 * belongs to, and remove it. Its owner is the person a pushed pet chore starts
 * with, and the only one told when someone else logs the pet's care.
 */
export function PetsManager({
    householdId,
    data,
    canManage,
    canSetOwner,
}: {
    householdId: string;
    data: PetsData;
    /** Managers add and remove pets; an owner edits the details of their own. */
    canManage: boolean;
    /** Only the Host chooses who a pet belongs to. */
    canSetOwner: boolean;
}) {
    const confirm = useConfirm();
    const [editingPet, setEditingPet] = useState<Pet | 'new' | null>(null);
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

    async function removePet(pet: Pet) {
        if (
            !(await confirm(
                `Delete ${pet.name}? Their routines and care history go too, and this can't be undone.`,
            ))
        ) {
            return;
        }
        void run(`del-${pet.id}`, () => deletePet(pet.id), `${pet.name} deleted.`);
    }

    // An owner sees only their own pets here; a manager sees them all
    const pets = petsForViewer(data.pets, data.myPersonId, canManage);
    const canAdd = canAddPet(data.pets, data.myPersonId, canManage);

    function ownerName(pet: Pet): string {
        if (!pet.owner_id) return 'Owner not set';
        const member = data.members.find((m) => m.person_id === pet.owner_id);
        return `Belongs to ${member?.display_name ?? 'a former member'}`;
    }

    return (
        <Card elevated>
            <Stack gap="md">
                <header className="page-heading">
                    <p className="eyebrow">Care</p>
                    <h2>Pets</h2>
                    <p className="muted">
                        {canManage
                            ? "Add each pet and say who it belongs to. An owner gets their pet's care notices, and is chosen first when a chore is pushed for one of its tasks."
                            : "Keep your pet's details up to date. The Host chooses who a pet belongs to."}
                    </p>
                </header>

                {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

                {pets.length === 0 ? (
                    canManage ? (
                        <Stack gap="sm">
                            <p className="muted">
                                No pets yet. Set up the dog and cat to start with the routines described
                                for them, then change anything, or add your own.
                            </p>
                            <div>
                                <Button
                                    loading={busy === 'setup'}
                                    onClick={() =>
                                        void run(
                                            'setup',
                                            () => setupDefaultPets(householdId),
                                            'Dog and cat set up. Review their routines on the Routines tab.',
                                        )
                                    }
                                >
                                    Set up the dog and cat
                                </Button>
                            </div>
                        </Stack>
                    ) : (
                        <p className="muted">
                            No pets are linked to you yet. Ask the Host to set you as a pet's owner.
                        </p>
                    )
                ) : (
                    <ul className="list-reset pet-manage">
                        {pets.map((pet) => (
                            <li key={pet.id} className="routine-manage__row">
                                <span className="routine-manage__info pet-manage__info">
                                    <strong>{pet.name}</strong>
                                    <span className="muted">
                                        {SPECIES_LABELS[pet.species]} · {ownerName(pet)}
                                    </span>
                                    {pet.notes && <span className="muted">{pet.notes}</span>}
                                </span>
                                <span className="routine-manage__actions">
                                    <Button variant="ghost" size="sm" onClick={() => setEditingPet(pet)}>
                                        Edit
                                    </Button>
                                    {canManage && (
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            loading={busy === `del-${pet.id}`}
                                            onClick={() => void removePet(pet)}
                                        >
                                            Delete
                                        </Button>
                                    )}
                                </span>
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
                ) : canAdd ? (
                    <div>
                        <Button variant="secondary" size="sm" onClick={() => setEditingPet('new')}>
                            Add a pet
                        </Button>
                    </div>
                ) : null}
            </Stack>
        </Card>
    );
}
