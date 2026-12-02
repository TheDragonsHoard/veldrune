/**
 * Budget maths: months, how well a charge is covered, a month's totals for one
 * person, and even splits. No database here, so it can be tested on its own
 * (budgetMath.test.ts). The balances themselves are worked out by the database
 * (budget_balances in budget_phase28.sql), so private households stay private.
 */

export type BillCategory =
    | 'housing'
    | 'utilities'
    | 'internet'
    | 'insurance'
    | 'transport'
    | 'subscriptions'
    | 'childcare'
    | 'pets'
    | 'other';

/** Must match the check on budget_bills.category. */
export const BILL_CATEGORIES: { key: BillCategory; label: string }[] = [
    { key: 'housing', label: 'Housing' },
    { key: 'utilities', label: 'Utilities' },
    { key: 'internet', label: 'Internet and phone' },
    { key: 'insurance', label: 'Insurance' },
    { key: 'transport', label: 'Transport' },
    { key: 'subscriptions', label: 'Subscriptions' },
    { key: 'childcare', label: 'Childcare and school' },
    { key: 'pets', label: 'Pets' },
    { key: 'other', label: 'Other' },
];

export function categoryLabel(category: string): string {
    if (category === 'groceries') return 'Groceries';
    return BILL_CATEGORIES.find((c) => c.key === category)?.label ?? 'Other';
}

export type Frequency = 'monthly' | 'yearly' | 'once';

export interface ChargeShare {
    person_id: string;
    share_cents: number;
    paid_cents: number;
}

export interface BudgetCharge {
    id: string;
    bill_id: string | null;
    kind: 'bill' | 'groceries';
    period: string;
    title: string;
    category: string;
    amount_cents: number;
    /** YYYY-MM-DD */
    due_on: string;
    shares: ChargeShare[];
}

// ---------- Months, in the viewer's local time ----------

/** "2026-12" for a date, by local time. */
export function monthKeyOf(date: Date): string {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

/** Moves a "2026-12" key by whole months: shiftMonth('2026-12', 1) is '2027-01'. */
export function shiftMonth(key: string, months: number): string {
    const [year, month] = key.split('-').map(Number);
    return monthKeyOf(new Date(year, month - 1 + months, 1));
}

/** "December 2026" */
export function monthLabel(key: string): string {
    const [year, month] = key.split('-').map(Number);
    return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date(year, month - 1, 1));
}

/** True for a "YYYY-MM" key with a real month. */
export function isMonthKey(value: string | null): value is string {
    return value !== null && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

function todayIso(): string {
    const d = new Date();
    return `${monthKeyOf(d)}-${String(d.getDate()).padStart(2, '0')}`;
}

// ---------- One charge ----------

export interface Coverage {
    /** What the shares add up to. */
    sharesTotal: number;
    /** What's been paid toward the bill. */
    paidTotal: number;
    /** 'under' when the shares come to less than the bill, 'over' when more. */
    split: 'even' | 'under' | 'over';
    /** How far the shares are from the bill, always zero or more. */
    splitGap: number;
    payment: 'paid' | 'part' | 'unpaid';
    /** Due date has passed and it isn't fully paid. */
    overdue: boolean;
}

export function coverageOf(charge: BudgetCharge): Coverage {
    const sharesTotal = charge.shares.reduce((sum, s) => sum + s.share_cents, 0);
    const paidTotal = charge.shares.reduce((sum, s) => sum + s.paid_cents, 0);
    const gap = sharesTotal - charge.amount_cents;
    const payment = paidTotal >= charge.amount_cents ? 'paid' : paidTotal > 0 ? 'part' : 'unpaid';
    return {
        sharesTotal,
        paidTotal,
        split: gap === 0 ? 'even' : gap < 0 ? 'under' : 'over',
        splitGap: Math.abs(gap),
        payment,
        overdue: payment !== 'paid' && charge.due_on < todayIso(),
    };
}

// ---------- A month, for one person ----------

export interface MonthSummary {
    /** Everything due this month. */
    total: number;
    /** What the household has paid toward it. */
    paid: number;
    /** This person's shares. */
    myShare: number;
    /** What this person has paid toward bills. */
    myPaid: number;
    /** Charges not fully paid whose due date has passed. */
    overdue: number;
}

export function monthSummary(charges: BudgetCharge[], personId: string | null): MonthSummary {
    const summary: MonthSummary = { total: 0, paid: 0, myShare: 0, myPaid: 0, overdue: 0 };
    for (const charge of charges) {
        const coverage = coverageOf(charge);
        summary.total += charge.amount_cents;
        summary.paid += Math.min(coverage.paidTotal, charge.amount_cents);
        if (coverage.overdue) summary.overdue += 1;
        const mine = charge.shares.find((s) => s.person_id === personId);
        if (mine) {
            summary.myShare += mine.share_cents;
            summary.myPaid += mine.paid_cents;
        }
    }
    return summary;
}

// ---------- Splitting ----------

/** Splits cents as evenly as possible; the first people take any leftover cent. */
export function splitEvenly(totalCents: number, personIds: string[]): Map<string, number> {
    const result = new Map<string, number>();
    if (personIds.length === 0) return result;
    const base = Math.floor(totalCents / personIds.length);
    const extra = totalCents - base * personIds.length;
    personIds.forEach((id, index) => result.set(id, base + (index < extra ? 1 : 0)));
    return result;
}

/** Percentages that add up to exactly 100, to two decimal places. */
export function percentEvenly(personIds: string[]): Map<string, number> {
    const hundredths = splitEvenly(10000, personIds);
    return new Map([...hundredths].map(([id, h]) => [id, h / 100]));
}

// ---------- Words ----------

function ordinal(n: number): string {
    const tens = n % 100;
    if (tens >= 11 && tens <= 13) return `${n}th`;
    return `${n}${{ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th'}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Monthly, on the 1st", "Every year, March 15", "One-off, Dec 20, 2026" */
export function describeSchedule(bill: {
    frequency: Frequency;
    due_day: number | null;
    due_month: number | null;
    due_on: string | null;
}): string {
    if (bill.frequency === 'monthly') return `Monthly, on the ${ordinal(bill.due_day ?? 1)}`;
    if (bill.frequency === 'yearly') return `Every year, ${MONTHS[(bill.due_month ?? 1) - 1]} ${bill.due_day ?? 1}`;
    if (!bill.due_on) return 'One-off';
    const [y, m, d] = bill.due_on.split('-').map(Number);
    return `One-off, ${new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(y, m - 1, d))}`;
}

// ---------- Balances, as they involve one person ----------

export interface MyBalance {
    /** 'owe': this person owes `other`; 'owed': `other` owes this person. */
    direction: 'owe' | 'owed';
    other: string;
    amount: number;
}

/** The settle-up payments that involve one person, largest first. */
export function myBalances(owes: { from: string; to: string; amount: number }[], personId: string | null): MyBalance[] {
    if (!personId) return [];
    return owes
        .filter((o) => o.amount > 0 && (o.from === personId || o.to === personId))
        .map((o) =>
            o.from === personId
                ? { direction: 'owe' as const, other: o.to, amount: o.amount }
                : { direction: 'owed' as const, other: o.from, amount: o.amount },
        )
        .sort((a, b) => b.amount - a.amount);
}
