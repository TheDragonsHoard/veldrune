// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { queryClient } from '../../lib/queryClient';
import type { ShoppingItem, Store } from './shoppingApi';

const api = vi.hoisted(() => ({
    fetchShoppingItems: vi.fn(),
    fetchHouseholdStores: vi.fn(),
    subscribeToShoppingChanges: vi.fn(),
    subscribeToStoreChanges: vi.fn(),
}));
const fetchMyPersonId = vi.hoisted(() => vi.fn());

// shoppingApi reaches lib/supabase.ts, which tests never load (vitest.config.ts)
vi.mock('./shoppingApi', () => ({
    fetchShoppingItems: api.fetchShoppingItems,
    subscribeToShoppingChanges: api.subscribeToShoppingChanges,
}));
// The stores are their own shared copy (useHouseholdStores)
vi.mock('./stores/storesApi', () => ({
    storesKey: (householdId: string) => ['stores', householdId],
    fetchHouseholdStores: api.fetchHouseholdStores,
    subscribeToStoreChanges: api.subscribeToStoreChanges,
}));
vi.mock('../calendar/calendarApi', () => ({ fetchMyPersonId }));
vi.mock('../../lib/auth', () => ({
    getErrorMessage: (err: unknown) => (err instanceof Error ? err.message : String(err)),
}));

import { useShopping } from './useShopping';

function item(overrides: Partial<ShoppingItem> = {}): ShoppingItem {
    return {
        id: 'i1',
        store_id: 's1',
        name: 'Milk',
        quantity: '1 gallon',
        notes: null,
        added_by: 'p1',
        checked_at: null,
        price_cents: 349,
        price_is_estimate: false,
        coupon_note: null,
        coupon_cents: null,
        coupon_expires_on: null,
        restocked_at: null,
        ...overrides,
    };
}

const store: Store = { id: 's1', name: 'Kroger', created_by: 'p1', following: true };
const oldStore: Store = { id: 's2', name: 'Food Lion', created_by: 'p1', following: false };

function setup() {
    const client = new QueryClient({
        defaultOptions: { queries: { retry: false, gcTime: 0, refetchOnWindowFocus: false } },
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(QueryClientProvider, { client }, children);
    return { client, wrapper };
}

let listeners: (() => void)[] = [];

beforeEach(() => {
    listeners = [];
    api.fetchShoppingItems.mockResolvedValue([item()]);
    api.fetchHouseholdStores.mockResolvedValue({ stores: [store, oldStore], branches: [] });
    api.subscribeToStoreChanges.mockReturnValue(() => undefined);
    fetchMyPersonId.mockResolvedValue('p1');
    api.subscribeToShoppingChanges.mockImplementation((_householdId: string, onChange: () => void) => {
        listeners.push(onChange);
        return () => undefined;
    });
});

afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
});

describe('useShopping', () => {
    it('loads the list, the stores and who is looking', async () => {
        const { wrapper } = setup();
        const { result } = renderHook(() => useShopping('h1'), { wrapper });

        await waitFor(() => expect(result.current.loading).toBe(false));

        expect(api.fetchShoppingItems).toHaveBeenCalledWith('h1');
        expect(api.fetchHouseholdStores).toHaveBeenCalledWith('h1');
        expect(result.current.items).toHaveLength(1);
        expect(result.current.items[0].name).toBe('Milk');
        await waitFor(() => expect(result.current.stores).toEqual([store, oldStore]));
        // Only followed stores are offered as choices
        expect(result.current.following).toEqual([store]);
        expect(result.current.myPersonId).toBe('p1');
        expect(result.current.error).toBeNull();
    });

    it('shares one request between every component on the same key', async () => {
        const { wrapper } = setup();
        const first = renderHook(() => useShopping('h1'), { wrapper });
        const second = renderHook(() => useShopping('h1'), { wrapper });

        await waitFor(() => {
            expect(first.result.current.loading).toBe(false);
            expect(second.result.current.loading).toBe(false);
        });

        // ['shopping', householdId] is the whole cache key: one list, one request
        expect(api.fetchShoppingItems).toHaveBeenCalledTimes(1);
        expect(api.fetchHouseholdStores).toHaveBeenCalledTimes(1);
        expect(second.result.current.items).toEqual(first.result.current.items);
    });

    it('reloads once per burst of live changes, and refreshes spending with it', async () => {
        const { wrapper } = setup();
        const invalidate = vi.spyOn(queryClient, 'invalidateQueries');
        const { result } = renderHook(() => useShopping('h1'), { wrapper });
        await waitFor(() => expect(result.current.loading).toBe(false));

        api.fetchShoppingItems.mockResolvedValue([item({ id: 'i2', name: 'Bread' })]);
        act(() => {
            listeners.forEach((onChange) => onChange());
            listeners.forEach((onChange) => onChange());
            listeners.forEach((onChange) => onChange());
        });

        await waitFor(() => expect(api.fetchShoppingItems).toHaveBeenCalledTimes(2));
        expect(result.current.items[0].name).toBe('Bread');
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ['spending', 'h1'] });
    });

    it('reports the error and still gives empty lists to render', async () => {
        api.fetchShoppingItems.mockRejectedValue(new Error('You are not in this household'));
        const { wrapper } = setup();
        const { result } = renderHook(() => useShopping('h1'), { wrapper });

        await waitFor(() => expect(result.current.error).toBe('You are not in this household'));
        expect(result.current.items).toEqual([]);
        // The stores are their own request, so a failed list still names them
        await waitFor(() => expect(result.current.stores).toEqual([store, oldStore]));
        expect(result.current.myPersonId).toBeNull();
    });
});
