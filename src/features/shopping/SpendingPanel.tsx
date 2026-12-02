import { useCallback, useState } from 'react';
import { Alert, Card, Spinner, Stack } from '../../components/ui';
import { useAsyncData } from '../../lib/useAsyncData';
import { useBudgetPeople } from '../budget/useBudget';
import { usePantry } from '../kitchen/usePantry';
import { useAccess } from '../members';
import { ReceiptDialog } from './receipts/ReceiptDialog';
import { ReceiptsCard } from './receipts/ReceiptsCard';
import { formatCents } from './money';
import type { Store } from './shoppingApi';
import { monthKey, monthTotals, netOf, storeTotals, tripsOf } from './spending';
import { fetchPurchases } from './spendingApi';

const monthLong = new Intl.DateTimeFormat('en-US', { month: 'long' });
const monthShort = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });
const tripDay = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/** How many months the table shows, and how many trips the list shows. */
const MONTHS = 6;
const TRIPS = 12;

interface SpendingPanelProps {
    householdId: string;
    stores: Store[];
}

/** Spending: add a receipt, what was spent, and the receipts saved so far. */
export function SpendingPanel({ householdId, stores }: SpendingPanelProps) {
    const people = useBudgetPeople(householdId);
    const pantry = usePantry(householdId);
    const access = useAccess(householdId);
    const [saved, setSaved] = useState<string | null>(null);

    return (
        <Stack gap="lg">
            <div className="row">
                <ReceiptDialog
                    householdId={householdId}
                    stores={stores}
                    members={people.members}
                    me={people.me}
                    pantry={pantry.items}
                    onSaved={setSaved}
                />
            </div>
            {saved && <Alert tone="success">{saved}</Alert>}
            <SpendingSummary householdId={householdId} stores={stores} />
            <ReceiptsCard
                householdId={householdId}
                stores={stores}
                me={people.me}
                canManage={access.can('manage_content')}
                nameOf={people.nameOf}
            />
        </Stack>
    );
}

/** What the household spent, from prices on checked-off items and saved receipts. */
function SpendingSummary({ householdId, stores }: SpendingPanelProps) {
    const load = useCallback(() => fetchPurchases(householdId), [householdId]);
    const { data, loading, error } = useAsyncData(['spending', householdId], load);

    if (loading) {
        return (
            <div className="center">
                <Spinner size="lg" />
            </div>
        );
    }
    if (error) return <Alert tone="error">{error}</Alert>;

    const purchases = data ?? [];
    const storeName = (id: string | null) =>
        id === null ? 'No store' : (stores.find((s) => s.id === id)?.name ?? 'A store since removed');

    if (purchases.length === 0) {
        return (
            <Card>
                <Stack gap="sm">
                    <h3>No spending yet</h3>
                    <p className="muted">
                        Add a receipt, or give items a price on the list. When they're checked off, what you paid is
                        counted here, after coupons.
                    </p>
                </Stack>
            </Card>
        );
    }

    const months = monthTotals(purchases, MONTHS);
    const thisMonth = months[months.length - 1];
    const lastMonth = months[months.length - 2];
    const most = Math.max(...months.map((m) => m.spent), 1);
    const byStore = storeTotals(purchases, monthKey(new Date()));
    const trips = tripsOf(purchases).slice(0, TRIPS);

    const change = thisMonth.spent - lastMonth.spent;

    return (
        <Stack gap="lg">
            {/* The headline: this month so far */}
            <Card elevated>
                <div className="spend-hero">
                    <div>
                        <p className="eyebrow">Spent in {monthLong.format(thisMonth.start)}</p>
                        <p className="spend-hero__number">{formatCents(thisMonth.spent)}</p>
                    </div>
                    <dl className="spend-hero__facts">
                        <div>
                            <dt>{monthLong.format(lastMonth.start)}</dt>
                            <dd>{formatCents(lastMonth.spent)}</dd>
                        </div>
                        <div>
                            <dt>Saved with coupons</dt>
                            <dd>{formatCents(thisMonth.saved)}</dd>
                        </div>
                        <div>
                            <dt>Items bought</dt>
                            <dd>{thisMonth.count}</dd>
                        </div>
                    </dl>
                    {lastMonth.spent > 0 && (
                        <p className="muted spend-hero__change">
                            {change === 0
                                ? `The same as all of ${monthLong.format(lastMonth.start)} so far.`
                                : change < 0
                                  ? `${formatCents(-change)} under all of ${monthLong.format(lastMonth.start)} so far.`
                                  : `${formatCents(change)} over all of ${monthLong.format(lastMonth.start)}.`}
                        </p>
                    )}
                </div>
            </Card>

            {/* Month by month: a table, with a bar in each row for scale */}
            <Card>
                <Stack gap="md">
                    <h3>By month</h3>
                    <table className="spend-table">
                        <caption className="sr-only">Spending for the last {MONTHS} months, after coupons</caption>
                        <thead>
                            <tr>
                                <th scope="col">Month</th>
                                <th scope="col" className="spend-table__bar-head">
                                    <span className="sr-only">Compared</span>
                                </th>
                                <th scope="col" className="spend-table__num">Spent</th>
                                <th scope="col" className="spend-table__num">Saved</th>
                            </tr>
                        </thead>
                        <tbody>
                            {months.map((m) => (
                                <tr key={m.key} className={m === thisMonth ? 'spend-table__current' : undefined}>
                                    <th scope="row">{monthShort.format(m.start)}</th>
                                    <td className="spend-table__bar-cell" aria-hidden="true">
                                        {m.spent > 0 && (
                                            <span className="spend-bar" style={{ width: `${Math.max(1, (m.spent / most) * 100)}%` }} />
                                        )}
                                    </td>
                                    <td className="spend-table__num">{formatCents(m.spent)}</td>
                                    <td className="spend-table__num muted">{m.saved ? formatCents(m.saved) : '-'}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Stack>
            </Card>

            {byStore.length > 0 && (
                <Card>
                    <Stack gap="md">
                        <h3>{monthLong.format(thisMonth.start)} by store</h3>
                        <ul className="list-reset spend-stores">
                            {byStore.map((s) => (
                                <li key={s.store_id ?? 'none'}>
                                    <span>{storeName(s.store_id)}</span>
                                    <span className="spend-table__num">{formatCents(s.spent)}</span>
                                </li>
                            ))}
                        </ul>
                    </Stack>
                </Card>
            )}

            <Card>
                <Stack gap="md">
                    <header>
                        <h3>Trips</h3>
                        <p className="muted">Everything bought at one store on one day, from receipts and checked-off items.</p>
                    </header>
                    <ul className="list-reset spend-trips">
                        {trips.map((trip) => (
                            <li key={trip.key}>
                                <details className="spend-trip">
                                    <summary>
                                        <span className="spend-trip__title">
                                            {tripDay.format(trip.day)} · {storeName(trip.store_id)}
                                        </span>
                                        <span className="spend-trip__total">
                                            {trip.purchases.length} item{trip.purchases.length === 1 ? '' : 's'} ·{' '}
                                            {formatCents(trip.spent)}
                                        </span>
                                    </summary>
                                    <ul className="list-reset spend-trip__items">
                                        {trip.purchases.map((p) => (
                                            <li key={p.id}>
                                                <span>
                                                    {p.item_name}
                                                    {p.quantity && <span className="muted"> {p.quantity}</span>}
                                                </span>
                                                <span className="spend-table__num">
                                                    {formatCents(netOf(p))}
                                                    {p.coupon_cents ? (
                                                        <span className="muted"> (saved {formatCents(p.coupon_cents)})</span>
                                                    ) : null}
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                </details>
                            </li>
                        ))}
                    </ul>
                </Stack>
            </Card>
        </Stack>
    );
}
