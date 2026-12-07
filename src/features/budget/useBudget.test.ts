// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HouseholdMember } from '../members/memberApi';
import type { BudgetSetup } from './budgetApi';
import type { BudgetCharge } from './budgetMath';

const api = vi.hoisted(() => ({
    fetchSetup: vi.fn(),
    fetchMonth: vi.fn(),
    fetchBalances: vi.fn(),
    fetchSettlements: vi.fn(),
}));
const listHouseholdMembers = vi.hoisted(() => vi.fn());
const fetchMyPersonId = vi.hoisted(() => vi.fn());

// budgetApi, memberApi and calendarApi all reach lib/supabase.ts
vi.mock('./budgetApi', () => ({
    fetchSetup: api.fetchSetup,
    fetchMonth: api.fetchMonth,
    fetchBalances: api.fetchBalances,
    fetchSettlements: api.fetchSettlements,
}));
vi.mock('../members/memberApi', () => ({ listHouseholdMembers }));
vi.mock('../calendar/calendarApi', () => ({ fetchMyPersonId }));
vi.mock('../../lib/auth', () => ({
    getErrorMessage: (err: unknown) => (err instanceof Error ? err.message : String(err)),
}));

import { useBudgetMonth, useBudgetPeople, useBudgetSetup } from './useBudget';

const member: HouseholdMember = {
    membership_id: 'm1',
    person_id: 'p1',
    display_name: 'Ana',
    role_id: 'role1',
    role_name: 'Host',
    is_self: true,
};

const setup: BudgetSetup = {
    settings: {
        visibility: 'shared',
        started_on: '2026-12-01',
        reminder_days: 3,
        time_zone: 'America/Chicago',
    },
    bills: [],
    groceryShares: [],
};

function charge(overrides: Partial<BudgetCharge> = {}): BudgetCharge {
    return {
        id: 'c1',
        bill_id: 'b1',
        kind: 'bill',
        period: '2026-12',
        title: 'Electricity',
        category: 'Utilities',
        amount_cents: 12000,
        due_on: '2026-12-15',
        shares: [{ person_id: 'p1', share_cents: 6000, paid_cents: 0 }],
        ...overrides,
    };
}

function setupCache() {
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: 0, refetchOnWindowFocus: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client }, children);
    return { client, wrapper };
}

beforeEach(() => {
    api.fetchSetup.mockResolvedValue(setup);
    api.fetchMonth.mockResolvedValue([charge()]);
    api.fetchBalances.mockResolvedValue({ nets: new Map(), owes: [] });
    api.fetchSettlements.mockResolvedValue([]);
    listHouseholdMembers.mockResolvedValue([member]);
    fetchMyPersonId.mockResolvedValue('p1');
});

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe('useBudgetPeople', () => {
    it('names the people it can see and marks someone who left', async () => {
        const { wrapper } = setupCache();
        const { result } = renderHook(() => useBudgetPeople('h1'), { wrapper });

        await waitFor(() => expect(result.current.loading).toBe(false));

        expect(listHouseholdMembers).toHaveBeenCalledWith('h1');
        expect(result.current.members).toEqual([member]);
        expect(result.current.me).toBe('p1');
        expect(result.current.nameOf('p1')).toBe('Ana');
        // A person deleted since the row was written still reads as a person
        expect(result.current.nameOf('gone')).toBe('Someone who left');
    });

    it('shares one members request with every budget view', async () => {
        const { wrapper } = setupCache();
        const first = renderHook(() => useBudgetPeople('h1'), { wrapper });
        const second = renderHook(() => useBudgetPeople('h1'), { wrapper });

        await waitFor(() => {
            expect(first.result.current.loading).toBe(false);
            expect(second.result.current.loading).toBe(false);
        });

        expect(listHouseholdMembers).toHaveBeenCalledTimes(1);
        expect(fetchMyPersonId).toHaveBeenCalledTimes(1);
    });
});

describe('useBudgetMonth', () => {
    it('keeps the month in the key, so moving months loads that month', async () => {
        const { wrapper } = setupCache();
        const { result, rerender } = renderHook(
            ({ month }: { month: string }) => useBudgetMonth('h1', month),
            { wrapper, initialProps: { month: '2026-12' } },
        );

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(api.fetchMonth).toHaveBeenCalledWith('h1', '2026-12');
        expect(result.current.data?.[0].title).toBe('Electricity');

        api.fetchMonth.mockResolvedValue([charge({ id: 'c2', period: '2027-01', title: 'Water' })]);
        rerender({ month: '2027-01' });

        await waitFor(() => expect(result.current.data?.[0].title).toBe('Water'));
        // Two months are two entries in the cache, never one shared copy
        expect(api.fetchMonth).toHaveBeenCalledTimes(2);
        expect(api.fetchMonth).toHaveBeenLastCalledWith('h1', '2027-01');

        // Going back asks for that month by its own key, rather than showing January's copy
        rerender({ month: '2026-12' });
        await waitFor(() => expect(api.fetchMonth).toHaveBeenLastCalledWith('h1', '2026-12'));
        expect(api.fetchMonth).toHaveBeenCalledTimes(3);
    });
});

describe('useBudgetSetup', () => {
    it('loads the visibility, the start date and the bills', async () => {
        const { wrapper } = setupCache();
        const { result } = renderHook(() => useBudgetSetup('h1'), { wrapper });

        await waitFor(() => expect(result.current.loading).toBe(false));

        expect(api.fetchSetup).toHaveBeenCalledWith('h1');
        expect(result.current.data?.settings.visibility).toBe('shared');
        expect(result.current.data?.settings.started_on).toBe('2026-12-01');
        expect(result.current.error).toBeNull();
    });

    it('reports a load failure once, as a message', async () => {
        api.fetchSetup.mockRejectedValue(new Error('The budget is not set up'));
        const { wrapper } = setupCache();
        const { result } = renderHook(() => useBudgetSetup('h1'), { wrapper });

        await waitFor(() => expect(result.current.error).toBe('The budget is not set up'));
        expect(result.current.data).toBeNull();
    });
});
