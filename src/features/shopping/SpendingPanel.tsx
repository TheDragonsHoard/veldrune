import { useCallback, useState } from 'react';
import { Alert, Row, RowList, Spinner, Stat, StatStrip } from '../../components/ui';
import { useAsyncData } from '../../lib/useAsyncData';
import { useBudgetPeople } from '../budget/useBudget';
import { usePantry } from '../kitchen/usePantry';
import { useAccess } from '../members';
import { ReceiptDialog } from './receipts/ReceiptDialog';
import { ReceiptsCard } from './receipts/ReceiptsCard';
import { formatCents } from '../../lib/money';
import type { Store } from './shoppingApi';
import { monthKey, monthTotals, netOf, storeTotals, tripsOf } from './spending';
import { fetchPurchases } from './spendingApi';

const monthLong = new Intl.DateTimeFormat('en-US', { month: 'long' });
const monthShort = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });
const tripDay = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/** How many months the ledger shows, and how many trips the list shows. */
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

    const load = useCallback(() => fetchPurchases(householdId), [householdId]);
    const { data, loading, error } = useAsyncData(['spending', householdId], load);

    const purchases = data ?? [];
    const storeName = (id: string | null) =>
        id === null ? 'No store' : (stores.find((s) => s.id === id)?.name ?? 'A store since removed');

    const months = monthTotals(purchases, MONTHS);
    const thisMonth = months[months.length - 1];
    const lastMonth = months[months.length - 2];
    const byStore = storeTotals(purchases, monthKey(new Date()));
    const trips = tripsOf(purchases).slice(0, TRIPS);
    const change = thisMonth.spent - lastMonth.spent;
    const hasSpending = purchases.length > 0;

    return (
        /* A section of the Shopping page, which already carries the h1 */
        <section className="section shopping-tab" aria-labelledby="spending-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="spending-title">
                        Spending
                    </h2>
                    <p className="muted">
                        What the household spent, from the prices you enter and the receipts you save, after coupons.
                    </p>
                </div>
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
            {error && <Alert tone="error">{error}</Alert>}

            {loading ? (
                <div className="center">
                    <Spinner size="lg" />
                </div>
            ) : !hasSpending ? (
                <p className="empty-line">
                    Nothing counted yet. Add a receipt, or give items a price on the list; when they're checked off, what you paid is
                    counted here, after coupons.
                </p>
            ) : (
                <>
                    <StatStrip>
                        <Stat label={`Spent in ${monthLong.format(thisMonth.start)}`} value={formatCents(thisMonth.spent)} hint="so far" />
                        <Stat label={monthLong.format(lastMonth.start)} value={formatCents(lastMonth.spent)} hint="all month" />
                        <Stat label="Saved with coupons" value={formatCents(thisMonth.saved)} hint="this month" />
                        <Stat label="Items bought" value={thisMonth.count} hint="this month" />
                    </StatStrip>

                    {lastMonth.spent > 0 && (
                        <p className="section__note">
                            {change === 0
                                ? `The same as all of ${monthLong.format(lastMonth.start)} so far.`
                                : change < 0
                                  ? `${formatCents(-change)} under all of ${monthLong.format(lastMonth.start)} so far.`
                                  : `${formatCents(change)} over all of ${monthLong.format(lastMonth.start)}.`}
                        </p>
                    )}

                    <section className="section" aria-labelledby="spend-by-month">
                        <div className="section-head">
                            <h2 className="section-head__title" id="spend-by-month">
                                By month
                            </h2>
                            <span className="section-head__figure">after coupons</span>
                        </div>
                        <RowList label={`Spending for the last ${MONTHS} months`}>
                            {months.map((m) => (
                                <Row
                                    key={m.key}
                                    title={monthShort.format(m.start)}
                                    meta={m === thisMonth ? 'this month' : m.saved ? `saved ${formatCents(m.saved)}` : undefined}
                                    figure={formatCents(m.spent)}
                                    className={m === thisMonth ? 'ledger-row--current' : undefined}
                                />
                            ))}
                        </RowList>
                    </section>

                    {byStore.length > 0 && (
                        <section className="section" aria-labelledby="spend-by-store">
                            <div className="section-head">
                                <h2 className="section-head__title" id="spend-by-store">
                                    {monthLong.format(thisMonth.start)} by store
                                </h2>
                            </div>
                            <RowList label="Spending by store this month">
                                {byStore.map((s) => (
                                    <Row key={s.store_id ?? 'none'} title={storeName(s.store_id)} figure={formatCents(s.spent)} />
                                ))}
                            </RowList>
                        </section>
                    )}

                    <section className="section" aria-labelledby="spend-trips">
                        <div className="section-head">
                            <h2 className="section-head__title" id="spend-trips">
                                Trips
                            </h2>
                            <span className="section-head__figure">{trips.length} recent</span>
                        </div>
                        <p className="section__note">Everything bought at one store on one day, from receipts and checked-off items.</p>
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
                    </section>
                </>
            )}

            <ReceiptsCard
                householdId={householdId}
                stores={stores}
                me={people.me}
                canManage={access.can('manage_content')}
                nameOf={people.nameOf}
            />
        </section>
    );
}
