import { useState } from 'react';
import { Alert, Button, useConfirm } from '../../components/ui';
import { SPECIES_LABELS, deletePet, setupDefaultPets, type Pet } from './petsApi';
import { canAddPet, canEditPet, petsForViewer } from './petAccess';
import { usePetAction } from './usePetAction';
import type { PetsData } from './usePets';
import { PetForm } from './PetForm';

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
    const { busy, notice, setNotice, run } = usePetAction(data.refresh);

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
        /* A section of the Pets page, which already carries the h1 */
        <section className="section" aria-labelledby="pets-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="pets-title">
                        Our pets
                    </h2>
                    <p className="muted">
                        {canManage
                            ? "Add each pet and say who it belongs to. An owner gets their pet's care notices, and is chosen first when a chore is pushed for one of its tasks."
                            : "Keep your pet's details up to date. The Host chooses who a pet belongs to."}
                    </p>
                </div>
            </div>
            {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

            {pets.length === 0 ? (
                canManage ? (
                    <>
                        <p className="muted">
                            No pets yet. Set up the dog and cat to start with the routines described for
                            them, then change anything, or add your own.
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
                    </>
                ) : (
                    <p className="muted">
                        No pets are linked to you yet. Ask the Host to set you as a pet's owner.
                    </p>
                )
            ) : (
                <section className="section">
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
                                    {canEditPet(pet, data.myPersonId, canManage) && (
                                        <Button variant="ghost" size="sm" onClick={() => setEditingPet(pet)}>
                                            Edit
                                        </Button>
                                    )}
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
                </section>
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
        </section>
    );
}
