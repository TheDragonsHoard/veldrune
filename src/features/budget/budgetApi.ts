import type { Json } from '../../lib/database.types';
import { queryClient } from '../../lib/queryClient';
import { sqlNull } from '../../lib/sql';
import { supabase } from '../../lib/supabase';
import type { BillCategory, BudgetCharge, ChargeShare, Frequency } from './budgetMath';

/**
 * The household budget (budget_phase28.sql). Every change goes through a
 * database function, which checks who may make it; what each person can see
 * follows the Host's shared or private setting.
 */

export type Visibility = 'shared' | 'private';

export interface BudgetSettings {
    visibility: Visibility;
    /** YYYY-MM-DD; nothing before this counts. */
    started_on: string;
    /** How many days before a bill is due people are reminded; 0 is off. */
    reminder_days: number;
    /** The household's time zone, from the Host's browser, for "due tomorrow". */
    time_zone: string;
}

export interface BillShare {
    person_id: string;
    share_cents: number;
}

export interface BudgetBill {
    id: string;
    name: string;
    category: BillCategory;
    amount_cents: number;
    frequency: Frequency;
    due_day: number | null;
    due_month: number | null;
    due_on: string | null;
    notes: string | null;
    active: boolean;
    shares: BillShare[];
}

export interface GroceryShare {
    person_id: string;
    percent: number;
}

export interface Settlement {
    id: string;
    from_person: string;
    to_person: string;
    amount_cents: number;
    note: string | null;
    settled_on: string;
    recorded_by: string | null;
}

export interface Balances {
    /** Each person's balance: positive, others owe them; negative, they owe. Only those the viewer may see. */
    nets: Map<string, number>;
    /** The fewest payments that settle everything (or, in private mode, those involving the viewer). */
    owes: { from: string; to: string; amount: number }[];
}

/** The viewer's time zone, so months and groceries match their calendar. */
export function timeZone(): string {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago';
}

// ---------- Loading ----------

/** One month's charges, created first if the month hasn't been opened yet. */
export async function fetchMonth(householdId: string, month: string): Promise<BudgetCharge[]> {
    const { error: prepareError } = await supabase.rpc('prepare_budget_month', {
        hid: householdId,
        month_input: month,
        tz_input: timeZone(),
    });
    if (prepareError) throw prepareError;

    const [year, mon] = month.split('-').map(Number);
    const first = `${month}-01`;
    const next = mon === 12 ? `${year + 1}-01-01` : `${year}-${String(mon + 1).padStart(2, '0')}-01`;

    const { data, error } = await supabase
        .from('budget_charges')
        .select('id, bill_id, kind, period, title, category, amount_cents, due_on, budget_charge_shares(person_id, share_cents, paid_cents)')
        .eq('household_id', householdId)
        .gte('due_on', first)
        .lt('due_on', next)
        .order('due_on')
        .order('title');
    if (error) throw error;

    type Row = Omit<BudgetCharge, 'shares'> & { budget_charge_shares: ChargeShare[] };
    return ((data ?? []) as unknown as Row[]).map(({ budget_charge_shares, ...rest }) => ({
        ...rest,
        shares: budget_charge_shares,
    }));
}

export interface BudgetSetup {
    settings: BudgetSettings;
    bills: BudgetBill[];
    groceryShares: GroceryShare[];
}

/** Settings, bills with their standing shares, and the groceries split. */
export async function fetchSetup(householdId: string): Promise<BudgetSetup> {
    const [settings, bills, groceries] = await Promise.all([
        supabase.from('budget_settings').select('visibility, started_on, reminder_days, time_zone').eq('household_id', householdId).maybeSingle(),
        supabase
            .from('budget_bills')
            .select('id, name, category, amount_cents, frequency, due_day, due_month, due_on, notes, active, budget_bill_shares(person_id, share_cents)')
            .eq('household_id', householdId)
            .order('active', { ascending: false })
            .order('name'),
        supabase.from('budget_grocery_shares').select('person_id, percent').eq('household_id', householdId),
    ]);
    if (settings.error) throw settings.error;
    if (bills.error) throw bills.error;
    if (groceries.error) throw groceries.error;

    const today = new Date();
    type BillRow = Omit<BudgetBill, 'shares'> & { budget_bill_shares: BillShare[] };
    return {
        // Not set up yet: shared, starting this month, as the database assumes
        settings: (settings.data as BudgetSettings | null) ?? {
            visibility: 'shared',
            started_on: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`,
            reminder_days: 3,
            time_zone: timeZone(),
        },
        bills: ((bills.data ?? []) as unknown as BillRow[]).map(({ budget_bill_shares, ...rest }) => ({
            ...rest,
            shares: budget_bill_shares,
        })),
        groceryShares: ((groceries.data ?? []) as GroceryShare[]).map((g) => ({ ...g, percent: Number(g.percent) })),
    };
}

export async function fetchBalances(householdId: string): Promise<Balances> {
    const { data, error } = await supabase.rpc('budget_balances', { hid: householdId, tz_input: timeZone() });
    if (error) throw error;
    const rows = (data ?? []) as { kind: 'net' | 'owe'; person_a: string; person_b: string | null; amount_cents: number }[];
    return {
        nets: new Map(rows.filter((r) => r.kind === 'net').map((r) => [r.person_a, r.amount_cents])),
        owes: rows.filter((r) => r.kind === 'owe').map((r) => ({ from: r.person_a, to: r.person_b ?? '', amount: r.amount_cents })),
    };
}

export async function fetchSettlements(householdId: string): Promise<Settlement[]> {
    const { data, error } = await supabase
        .from('budget_settlements')
        .select('id, from_person, to_person, amount_cents, note, settled_on, recorded_by')
        .eq('household_id', householdId)
        .order('settled_on', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(50);
    if (error) throw error;
    return (data ?? []) as Settlement[];
}

// ---------- Changes ----------

/** Any change can move charges, balances and settings, so every budget view reloads. */
async function refreshBudget(householdId: string): Promise<void> {
    await Promise.all(
        ['budget-month', 'budget-setup', 'budget-balances', 'budget-settlements'].map((key) =>
            queryClient.invalidateQueries({ queryKey: [key, householdId] }),
        ),
    );
}

export interface BillInput {
    id: string | null;
    name: string;
    category: BillCategory;
    amountCents: number;
    frequency: Frequency;
    dueDay: number | null;
    dueMonth: number | null;
    dueOn: string | null;
    notes: string;
    active: boolean;
    shares: BillShare[];
}

export async function saveBill(householdId: string, input: BillInput): Promise<string> {
    const { data, error } = await supabase.rpc('save_budget_bill', {
        hid: householdId,
        bill_id_input: sqlNull(input.id),
        name_input: input.name,
        category_input: input.category,
        amount_input: input.amountCents,
        frequency_input: input.frequency,
        due_day_input: sqlNull(input.dueDay),
        due_month_input: sqlNull(input.dueMonth),
        due_on_input: sqlNull(input.dueOn),
        notes_input: input.notes,
        active_input: input.active,
        shares_input: input.shares as unknown as Json,
    });
    if (error) throw error;
    await refreshBudget(householdId);
    return data as string;
}

export async function deleteBill(householdId: string, billId: string): Promise<void> {
    const { error } = await supabase.rpc('delete_budget_bill', { bill_id_input: billId });
    if (error) throw error;
    await refreshBudget(householdId);
}

export async function setBillShare(householdId: string, billId: string, personId: string, shareCents: number): Promise<void> {
    const { error } = await supabase.rpc('set_bill_share', {
        bill_id_input: billId,
        person_id_input: personId,
        share_input: shareCents,
    });
    if (error) throw error;
    await refreshBudget(householdId);
}

export async function setChargeShare(
    householdId: string,
    chargeId: string,
    personId: string,
    shareCents: number,
    paidCents: number,
): Promise<void> {
    const { error } = await supabase.rpc('set_charge_share', {
        charge_id_input: chargeId,
        person_id_input: personId,
        share_input: shareCents,
        paid_input: paidCents,
    });
    if (error) throw error;
    await refreshBudget(householdId);
}

export async function recordSettlement(
    householdId: string,
    input: { from: string; to: string; amountCents: number; note: string; settledOn: string },
): Promise<void> {
    const { error } = await supabase.rpc('record_budget_settlement', {
        hid: householdId,
        from_input: input.from,
        to_input: input.to,
        amount_input: input.amountCents,
        note_input: input.note,
        settled_on_input: input.settledOn,
    });
    if (error) throw error;
    await refreshBudget(householdId);
}

export async function deleteSettlement(householdId: string, settlementId: string): Promise<void> {
    const { error } = await supabase.rpc('delete_budget_settlement', { settlement_id_input: settlementId });
    if (error) throw error;
    await refreshBudget(householdId);
}

export async function saveSettings(householdId: string, settings: BudgetSettings): Promise<void> {
    const { error } = await supabase.rpc('set_budget_settings', {
        hid: householdId,
        visibility_input: settings.visibility,
        started_on_input: settings.started_on,
        reminder_days_input: settings.reminder_days,
        // Saved with the Host's own time zone, so reminders follow their calendar
        time_zone_input: timeZone(),
    });
    if (error) throw error;
    await refreshBudget(householdId);
}

export async function saveGroceryShares(householdId: string, shares: GroceryShare[]): Promise<void> {
    const { error } = await supabase.rpc('set_grocery_shares', {
        hid: householdId,
        shares_input: shares as unknown as Json,
    });
    if (error) throw error;
    await refreshBudget(householdId);
}
