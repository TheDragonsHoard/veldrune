import { describe, expect, it } from 'vitest';
import { canAddPet, canEditPet, petsForViewer } from './petAccess';

const pets = [
    { id: 'pet1', owner_id: 'p1' },
    { id: 'pet2', owner_id: 'p2' },
    { id: 'pet3', owner_id: null },
];

describe('petsForViewer', () => {
    it('shows a manager every pet', () => {
        expect(petsForViewer(pets, 'p1', true)).toEqual(pets);
    });

    it('shows an owner only their own pets', () => {
        expect(petsForViewer(pets, 'p2', false)).toEqual([pets[1]]);
    });

    it('shows someone with no pet none', () => {
        expect(petsForViewer(pets, 'p9', false)).toEqual([]);
    });

    it('shows nobody pets without a sign-in', () => {
        expect(petsForViewer(pets, null, false)).toEqual([]);
    });
});

describe('canEditPet', () => {
    it('lets an owner edit their own pet', () => {
        expect(canEditPet(pets[0], 'p1', false)).toBe(true);
    });

    it("stops an owner editing someone else's pet", () => {
        expect(canEditPet(pets[1], 'p1', false)).toBe(false);
    });

    it('stops someone with no sign-in, unless they manage pets', () => {
        expect(canEditPet(pets[0], null, false)).toBe(false);
        expect(canEditPet(pets[0], null, true)).toBe(true);
    });

    it('lets a manager edit any pet', () => {
        expect(canEditPet(pets[2], 'p2', true)).toBe(true);
    });
});

describe('canAddPet', () => {
    it('lets a manager add a pet', () => {
        expect(canAddPet([], null, true)).toBe(true);
    });

    it('lets someone who already looks after a pet add another', () => {
        expect(canAddPet(pets, 'p2', false)).toBe(true);
    });

    it('stops someone with no pet adding the first one', () => {
        expect(canAddPet(pets, 'p9', false)).toBe(false);
    });

    it("does not count an unowned pet as anyone's", () => {
        expect(canAddPet([pets[2]], 'p1', false)).toBe(false);
    });
});
