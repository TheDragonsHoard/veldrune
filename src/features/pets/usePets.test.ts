// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localDay } from '../../lib/dates';
import type { OneOffChore } from '../chores/oneOffApi';
import type { HouseholdMember } from '../members/memberApi';
import type { PantryItem } from '../kitchen/kitchenApi';
import type { Pet, PetLog, Routine } from './petsApi';

const api = vi.hoisted(() => ({
    fetchPets: vi.fn(),
    fetchRoutines: vi.fn(),
    fetchLogsOn: vi.fn(),
    subscribeToPetChanges: vi.fn(),
}));
const fetchOneOffs = vi.hoisted(() => vi.fn());
const fetchPantry = vi.hoisted(() => vi.fn());
const listHouseholdMembers = vi.hoisted(() => vi.fn());
const fetchMyPersonId = vi.hoisted(() => vi.fn());

// Every one of these modules reaches lib/supabase.ts, which tests never load
vi.mock('./petsApi', () => ({
    fetchPets: api.fetchPets,
    fetchRoutines: api.fetchRoutines,
    fetchLogsOn: api.fetchLogsOn,
    subscribeToPetChanges: api.subscribeToPetChanges,
    messageOf: (err: unknown) => (err instanceof Error ? err.message : String(err)),
}));
vi.mock('../chores/oneOffApi', () => ({ fetchOneOffs }));
// choreUtils itself is pure, but it imports choreApi, which reaches lib/supabase.ts
vi.mock('../chores/choreUtils', () => ({
    todayIso: () => {
        const now = new Date();
        const month = String(now.getMonth() + 1).padStart(2, '0');
        const date = String(now.getDate()).padStart(2, '0');
        return `${now.getFullYear()}-${month}-${date}`;
    },
}));
vi.mock('../kitchen/kitchenApi', () => ({ fetchPantry }));
vi.mock('../members/memberApi', () => ({ listHouseholdMembers }));
vi.mock('../calendar/calendarApi', () => ({ fetchMyPersonId }));
vi.mock('../../lib/auth', () => ({
    getErrorMessage: (err: unknown) => (err instanceof Error ? err.message : String(err)),
}));

import { usePets } from './usePets';

/** Today as YYYY-MM-DD, in the runner's own time zone, as the hook asks for it. */
function today(): string {
    return localDay();
}

function plusDays(day: string, n: number): string {
    const [year, month, date] = day.split('-').map(Number);
    return localDay(new Date(year, month - 1, date + n));
}

const pet: Pet = { id: 'pet1', name: 'Biscuit', species: 'dog', notes: null, owner_id: 'p1' };

const routine: Routine = {
    id: 'r1',
    pet_id: 'pet1',
    kind: 'feed',
    title: 'Morning walk',
    detail: 'Twenty minutes',
    time_of_day: 'morning',
    frequency: 'daily',
    weekdays: null,
    sort_order: 1,
    active: true,
    pantry_item_id: null,
    pantry_amount: null,
};

const log: PetLog = {
    id: 'l1',
    routine_id: 'r1',
    pet_id: 'pet1',
    kind: 'feed',
    title: 'Morning walk',
    done_at: '2026-12-06T13:00:00Z',
    done_by: 'p1',
    logged_on: '2026-12-06',
    note: null,
};

const member: HouseholdMember = {
    membership_id: 'm1',
    person_id: 'p1',
    display_name: 'Ana',
    role_id: 'role1',
    role_name: 'Host',
    is_self: true,
};

const pantryItem: PantryItem = {
    id: 'k1',
    name: 'Dog food',
    quantity: 6,
    unit: 'cup',
    low_at: 2,
    location: 'pantry',
    expires_on: null,
    added_by: 'p1',
    barcode: null,
    brand: null,
    store_id: null,
    image_url: null,
};

function oneOff(overrides: Partial<OneOffChore> = {}): OneOffChore {
    return {
        id: 'o1',
        title: 'Biscuit: Morning walk',
        notes: null,
        assigned_to: 'p1',
        due_on: today(),
        status: 'open',
        created_by: 'p1',
        done_at: null,
        done_by: null,
        pet_routine_id: 'r1',
        ...overrides,
    };
}

function setup() {
    const wrapperClient = new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: 0, refetchOnWindowFocus: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client: wrapperClient }, children);
    return { wrapper };
}

let listeners: (() => void)[] = [];

beforeEach(() => {
    listeners = [];
    api.fetchPets.mockResolvedValue([pet]);
    api.fetchRoutines.mockResolvedValue([routine]);
    api.fetchLogsOn.mockResolvedValue([log]);
    fetchOneOffs.mockResolvedValue([oneOff(), oneOff({ id: 'o2', due_on: plusDays(today(), 1) })]);
    fetchPantry.mockResolvedValue([pantryItem]);
    listHouseholdMembers.mockResolvedValue([member]);
    fetchMyPersonId.mockResolvedValue('p1');
    api.subscribeToPetChanges.mockImplementation((_householdId: string, onChange: () => void) => {
        listeners.push(onChange);
        return () => undefined;
    });
});

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
});

describe('usePets', () => {
    it("loads today's board, the pantry and only the chores pushed for today", async () => {
        const { wrapper } = setup();
        const { result } = renderHook(() => usePets('h1'), { wrapper });

        await waitFor(() => expect(result.current.loading).toBe(false));

        expect(api.fetchLogsOn).toHaveBeenCalledWith('h1', today());
        expect(result.current.pets).toEqual([pet]);
        expect(result.current.routines).toEqual([routine]);
        expect(result.current.logs).toEqual([log]);
        expect(result.current.myPersonId).toBe('p1');
        // Logging a pet task changes what's left in the pantry, so it comes along
        expect(result.current.pantry).toEqual([pantryItem]);
        // Tomorrow's pushed chore isn't today's board
        expect(result.current.pushedToday.map((chore) => chore.id)).toEqual(['o1']);
    });

    it('shares one request between the overview card and the Pets page', async () => {
        const { wrapper } = setup();
        const first = renderHook(() => usePets('h1'), { wrapper });
        const second = renderHook(() => usePets('h1'), { wrapper });

        await waitFor(() => {
            expect(first.result.current.loading).toBe(false);
            expect(second.result.current.loading).toBe(false);
        });

        expect(api.fetchPets).toHaveBeenCalledTimes(1);
        expect(api.fetchRoutines).toHaveBeenCalledTimes(1);
        expect(fetchPantry).toHaveBeenCalledTimes(1);
    });

    it('reloads once per burst when anyone changes the board', async () => {
        const { wrapper } = setup();
        const { result } = renderHook(() => usePets('h1'), { wrapper });
        await waitFor(() => expect(result.current.loading).toBe(false));

        api.fetchLogsOn.mockResolvedValue([log, { ...log, id: 'l2', routine_id: 'r2' }]);
        act(() => {
            listeners.forEach((onChange) => onChange());
            listeners.forEach((onChange) => onChange());
        });

        await waitFor(() => expect(api.fetchPets).toHaveBeenCalledTimes(2));
        expect(result.current.logs).toHaveLength(2);
    });

    it('keeps the board empty and shows the message when it cannot load', async () => {
        api.fetchPets.mockRejectedValue(new Error('Could not load the pets'));
        const { wrapper } = setup();
        const { result } = renderHook(() => usePets('h1'), { wrapper });

        await waitFor(() => expect(result.current.error).toBe('Could not load the pets'));
        expect(result.current.pets).toEqual([]);
        expect(result.current.pushedToday).toEqual([]);
        expect(result.current.myPersonId).toBeNull();
    });
});
