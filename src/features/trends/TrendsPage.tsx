import { useSearchParams } from 'react-router-dom';
import { Alert, Card, Spinner, Stack, Tabs, type TabItem } from '../../components/ui';
import { categoryLabel } from '../budget/budgetMath';
import { HouseholdShell } from '../households/HouseholdShell';
import { isLowStock } from '../kitchen/pantryRules';
import { usePantry } from '../kitchen/usePantry';
import { formatCents } from '../shopping/money';
import { BarList, StackedColumns } from './charts';
import { TREND_MONTHS, useTrendData, type TrendData } from './trendsApi';
import { billsByCategory, countBy, itemStats, monthlySpending, priceChanges, storeStats } from './trendsMath';

export function TrendsPage() {
    return (
        <HouseholdShell>
            {(household) => <TrendsView householdId={household.id} />}
        </HouseholdShell>
    );
}

type Tab = 'spending' | 'stores' | 'items' | 'kitchen';

const TABS: TabItem<Tab>[] = [
    { key: 'spending', label: 'Spending' },
    { key: 'stores', label: 'Stores' },
    { key: 'items', label: 'Items' },
    { key: 'kitchen', label: 'Kitchen' },
];

const monthShort = new Intl.DateTimeFormat('en-US', { month: 'short' });
const monthLong = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' });
const dayFormat = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });

function formatDay(isoDay: string): string {
    const [y, m, d] = isoDay.slice(0, 10).split('-').map(Number);
    return dayFormat.format(new Date(y, m - 1, d));
}

function TrendsView({ householdId }: { householdId: string }) {
    const [params, setParams] = useSearchParams();
    const requested = params.get('tab') as Tab | null;
    const tab: Tab = TABS.some((t) => t.key === requested) ? (requested as Tab) : 'spending';
    const { data, loading, error } = useTrendData(householdId);
    const pantry = usePantry(householdId);

    return (
        <Stack gap="lg">
            <header className="page-heading">
                <p className="eyebrow">Household</p>
                <h2>Trends</h2>
                <p className="muted">The last {TREND_MONTHS} months: what you buy, where, and how it changes.</p>
            </header>

            {error && <Alert tone="error">{error}</Alert>}

            <Tabs label="Trend sections" items={TABS} value={tab} onChange={(key) => setParams(key === 'spending' ? {} : { tab: key }, { replace: true })}>
                {loading || !data ? (
                    <div className="center">
                        <Spinner size="lg" />
                    </div>
                ) : (
                    <>
                        {tab === 'spending' && <SpendingTrends data={data} />}
                        {tab === 'stores' && <StoreTrends data={data} stores={pantry.stores} />}
                        {tab === 'items' && <ItemTrends data={data} stores={pantry.stores} />}
                        {tab === 'kitchen' && <KitchenTrends data={data} lowItems={pantry.items.filter((i) => isLowStock(i) || i.quantity <= 0).map((i) => i.name)} />}
                    </>
                )}
            </Tabs>
        </Stack>
    );
}

function NotEnough({ children }: { children: string }) {
    return (
        <Card>
            <p className="muted">{children}</p>
        </Card>
    );
}

function SpendingTrends({ data }: { data: TrendData }) {
    const months = monthlySpending(data.purchases, data.bills, TREND_MONTHS);
    const total = months.reduce((sum, m) => sum + m.shopping + m.bills, 0);
    if (total === 0) {
        return <NotEnough>Nothing to chart yet. Prices on checked-off items, receipts and budget bills all show up here.</NotEnough>;
    }
    const thisMonth = months[months.length - 1];
    const lastMonth = months[months.length - 2];
    const active = months.filter((m) => m.shopping + m.bills > 0);
    const average = Math.round(total / Math.max(active.length, 1));
    const categories = billsByCategory(data.bills);

    return (
        <Stack gap="lg">
            <Card elevated>
                <dl className="budget-summary">
                    <div>
                        <dt>Last {TREND_MONTHS} months</dt>
                        <dd className="budget-summary__big">{formatCents(total)}</dd>
                    </div>
                    <div>
                        <dt>A typical month</dt>
                        <dd>{formatCents(average)}</dd>
                    </div>
                    <div>
                        <dt>{monthLong.format(thisMonth.start)} so far</dt>
                        <dd>{formatCents(thisMonth.shopping + thisMonth.bills)}</dd>
                    </div>
                    <div>
                        <dt>{monthLong.format(lastMonth.start)}</dt>
                        <dd>{formatCents(lastMonth.shopping + lastMonth.bills)}</dd>
                    </div>
                </dl>
            </Card>

            <Card>
                <StackedColumns
                    title="Spending by month"
                    series={[
                        { key: 'shopping', label: 'Shopping', color: 'var(--chart-1)' },
                        { key: 'bills', label: 'Bills', color: 'var(--chart-2)' },
                    ]}
                    columns={months.map((m) => ({
                        key: m.key,
                        label: monthShort.format(m.start),
                        longLabel: monthLong.format(m.start),
                        values: { shopping: m.shopping, bills: m.bills },
                    }))}
                />
            </Card>

            {categories.length > 0 && (
                <Card>
                    <Stack gap="md">
                        <h3>Bills by category</h3>
                        <BarList rows={categories.map((c) => ({ key: c.category, label: categoryLabel(c.category), value: c.total }))} color="var(--chart-2)" />
                    </Stack>
                </Card>
            )}
        </Stack>
    );
}

function StoreTrends({ data, stores }: { data: TrendData; stores: { id: string; name: string }[] }) {
    const stats = storeStats(data.purchases);
    if (stats.length === 0) return <NotEnough>No shopping recorded yet. Receipts and priced, checked-off items show where the money goes.</NotEnough>;
    const nameOf = (id: string | null) => (id === null ? 'No store' : (stores.find((s) => s.id === id)?.name ?? 'A store since removed'));
    const total = stats.reduce((sum, s) => sum + s.spent, 0);

    return (
        <Stack gap="lg">
            <Card>
                <Stack gap="md">
                    <h3>Where the money goes</h3>
                    <BarList
                        rows={stats.map((s) => ({
                            key: s.store_id ?? 'none',
                            label: nameOf(s.store_id),
                            value: s.spent,
                            note: `${Math.round((s.spent / total) * 100)}%`,
                        }))}
                    />
                </Stack>
            </Card>
            <Card>
                <Stack gap="md">
                    <h3>Trips</h3>
                    <table className="spend-table">
                        <caption className="sr-only">Trips to each store in the last {TREND_MONTHS} months</caption>
                        <thead>
                            <tr>
                                <th scope="col">Store</th>
                                <th scope="col" className="spend-table__num">Trips</th>
                                <th scope="col" className="spend-table__num">Average</th>
                                <th scope="col" className="spend-table__num">Last</th>
                            </tr>
                        </thead>
                        <tbody>
                            {stats.map((s) => (
                                <tr key={s.store_id ?? 'none'}>
                                    <th scope="row">{nameOf(s.store_id)}</th>
                                    <td className="spend-table__num">{s.trips}</td>
                                    <td className="spend-table__num">{formatCents(s.averageTrip)}</td>
                                    <td className="spend-table__num">{formatDay(s.lastVisit)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Stack>
            </Card>
        </Stack>
    );
}

function ItemTrends({ data, stores }: { data: TrendData; stores: { id: string; name: string }[] }) {
    const items = itemStats(data.purchases);
    if (items.length === 0) return <NotEnough>No items recorded yet. Receipts and priced, checked-off items build this up.</NotEnough>;
    const nameOf = (id: string | null) => (id === null ? 'no store' : (stores.find((s) => s.id === id)?.name ?? 'a store since removed'));
    const often = [...items].sort((a, b) => b.count - a.count || b.spent - a.spent).slice(0, 10);
    const costly = [...items].sort((a, b) => b.spent - a.spent).slice(0, 10);
    const moved = priceChanges(items).slice(0, 10);

    return (
        <Stack gap="lg">
            <Card>
                <Stack gap="md">
                    <h3>Bought most often</h3>
                    <BarList
                        rows={often.map((i) => ({ key: i.key, label: i.name, value: i.count, note: `usually ${nameOf(i.usualStore)}` }))}
                        format={(v) => `${v}×`}
                    />
                </Stack>
            </Card>
            <Card>
                <Stack gap="md">
                    <h3>Most spent on</h3>
                    <BarList rows={costly.map((i) => ({ key: i.key, label: i.name, value: i.spent, note: `${i.count}×` }))} />
                </Stack>
            </Card>
            <Card>
                <Stack gap="md">
                    <h3>Price changes</h3>
                    {moved.length === 0 ? (
                        <p className="muted">Nothing yet. Prices are compared once an item of the same size is bought again at least two weeks later.</p>
                    ) : (
                        <ul className="list-reset trend-changes">
                            {moved.map((i) => (
                                <li key={i.key}>
                                    <span>{i.name}</span>
                                    <span className="spend-table__num">
                                        {formatCents(i.change!.from)} → {formatCents(i.change!.to)}{' '}
                                        <strong className={i.change!.percent > 0 ? 'trend-up' : 'trend-down'}>
                                            {i.change!.percent > 0 ? 'up' : 'down'} {Math.abs(i.change!.percent)}%
                                        </strong>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </Stack>
            </Card>
        </Stack>
    );
}

function KitchenTrends({ data, lowItems }: { data: TrendData; lowItems: string[] }) {
    const recipes = countBy(data.cooks, (c) => c.recipe_title, (c) => c.cooked_at).slice(0, 10);
    const used = countBy(data.uses, (u) => u.item_name, (u) => u.cooked_at).slice(0, 10);

    return (
        <Stack gap="lg">
            <Card>
                <Stack gap="md">
                    <h3>Made most often</h3>
                    {recipes.length === 0 ? (
                        <p className="muted">Press We made this on a recipe and it's counted here.</p>
                    ) : (
                        <BarList rows={recipes.map((r) => ({ key: r.name, label: r.name, value: r.count, note: `last ${formatDay(r.last)}` }))} format={(v) => `${v}×`} />
                    )}
                </Stack>
            </Card>
            <Card>
                <Stack gap="md">
                    <h3>Pantry items used most</h3>
                    {used.length === 0 ? (
                        <p className="muted">Shows what recipes take from the pantry.</p>
                    ) : (
                        <BarList rows={used.map((u) => ({ key: u.name, label: u.name, value: u.count }))} format={(v) => `${v}×`} color="var(--chart-2)" />
                    )}
                </Stack>
            </Card>
            <Card>
                <Stack gap="sm">
                    <h3>Low right now</h3>
                    <p className={lowItems.length ? undefined : 'muted'}>{lowItems.length ? lowItems.join(', ') : 'Nothing in the pantry is low.'}</p>
                </Stack>
            </Card>
        </Stack>
    );
}
