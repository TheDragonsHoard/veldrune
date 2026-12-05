/** Just enough of a pet to decide who may see and change it. */
export interface PetOwner {
    owner_id: string | null;
}

/**
 * The Pets tab's list: a manager sees every pet, an owner only their own.
 * Pure so the rule can be tested apart from the page.
 */
export function petsForViewer<T extends PetOwner>(
    pets: T[],
    myPersonId: string | null,
    canManage: boolean,
): T[] {
    if (canManage) return pets;
    if (!myPersonId) return [];
    return pets.filter((pet) => pet.owner_id === myPersonId);
}

/** Managers keep every pet's details; an owner keeps their own up to date. */
export function canEditPet(
    pet: PetOwner,
    myPersonId: string | null,
    canManage: boolean,
): boolean {
    return canManage || (myPersonId !== null && pet.owner_id === myPersonId);
}

/** Managers add pets at any time; someone who already looks after a pet adds another. */
export function canAddPet(
    pets: PetOwner[],
    myPersonId: string | null,
    canManage: boolean,
): boolean {
    return canManage || (myPersonId !== null && pets.some((pet) => pet.owner_id === myPersonId));
}
