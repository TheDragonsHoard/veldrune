import { useSearchParams } from 'react-router-dom';
import { Alert, Ledger, Row, RowList, Spinner, Stack, Stat, StatStrip, Tabs, type TabItem } from '../../components/ui';
import { formatMonthDay } from '../../lib/dates';
import { categoryLabel } from '../budget/budgetMath';
import { isLowStock } from '../kitchen/pantryRules';
import { usePantry } from '../kitchen/usePantry';
import { formatCents } from '../../lib/money';
import { BarList, StackedColumns } from './charts';
import { TREND_MONTHS, useTrendData, type TrendData } from './trendsApi';
import { billsByCategory, countBy, itemStats, monthlySpending, priceChanges, storeStats } from './trendsMath';

/**
 * Spending trends, shown as the Budget tab's Trends section. On The Estate
 * Ledger (Dec 6, 2026): the summary is a StatStrip, each chart or ranking a
 * ruled section, and the per-store and per-item figures in real tables so the
 * money lines up.
 */
export function TrendsPanel({ householdId }: { householdId: string }) {
    const [params, setParams] = useSearchParams();
    const requested = params.get('trend') as Tab | null;
    const tab: Tab = TABS.some((t) => t.key === requested) ? (requested as Tab) : 'spending';
    const { data, loading, error } = useTrendData(householdId);
    const pantry = usePantry(householdId);

    function selectTab(key: Tab) {
        const next = new URLSearchParams(params);
        if (key === 'spending') next.delete('trend');
        else next.set('trend', key);
        setParams(next, { replace: true });
    }

    return (
        <Stack gap="lg">
            <p className="section__note">The last {TREND_MONTHS} months: what you buy, where, and how it changes.</p>

            {error && <Alert tone="error">{error}</Alert>}

            <Tabs label="Trend sections" items={TABS} value={tab} onChange={selectTab}>
                {loading || !data ? (
                    <div className="center">
                        <Spinner size="lg" />
                    </div>
                ) : (
                    <>
                        {tab === 'spending' && <SpendingTrends data={data} />}
                        {tab === 'stores' && <StoreTrends data={data} stores={pantry.stores} />}
                        {tab === 'items' && <ItemTrends data={data} stores={pantry.stores} />}
                        {tab === 'kitchen' && (
                            <KitchenTrends
                                data={data}
                                lowItems={pantry.items.filter((i) => isLowStock(i) || i.quantity <= 0).map((i) => i.name)}
                            />
                        )}
                    </>
                )}
            </Tabs>
        </Stack>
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

function NotEnough({ children }: { children: string }) {
    return <p className="empty-line">{children}</p>;
}

function SectionHead({ title, figure }: { title: string; figure?: string }) {
    return (
        <div className="section-head">
            <h2 className="section-head__title">{title}</h2>
            {figure && <span className="section-head__figure">{figure}</span>}
        </div>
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
            <StatStrip>
                <Stat label={`Last ${TREND_MONTHS} months`} value={formatCents(total)} />
                <Stat label="A typical month" value={formatCents(average)} />
                <Stat label={`${monthLong.format(thisMonth.start)} so far`} value={formatCents(thisMonth.shopping + thisMonth.bills)} />
                <Stat label={monthLong.format(lastMonth.start)} value={formatCents(lastMonth.shopping + lastMonth.bills)} />
            </StatStrip>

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

            {categories.length > 0 && (
                <section className="section">
                    <SectionHead title="Bills by category" />
                    <BarList
                        rows={categories.map((c) => ({ key: c.category, label: categoryLabel(c.category), value: c.total }))}
                        color="var(--chart-2)"
                    />
                </section>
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
            <section className="section">
                <SectionHead title="Where the money goes" />
                <BarList
                    rows={stats.map((s) => ({
                        key: s.store_id ?? 'none',
                        label: nameOf(s.store_id),
                        value: s.spent,
                        note: `${Math.round((s.spent / total) * 100)}%`,
                    }))}
                />
            </section>
            <section className="section">
                <SectionHead title="Trips" />
                <Ledger
                    stack
                    caption={`Trips to each store in the last ${TREND_MONTHS} months`}
                    columns={[
                        { key: 'store', label: 'Store' },
                        { key: 'trips', label: 'Trips', numeric: true },
                        { key: 'average', label: 'Average', numeric: true },
                        { key: 'last', label: 'Last', numeric: true },
                    ]}
                >
                    {stats.map((s) => (
                        <tr key={s.store_id ?? 'none'}>
                            <th scope="row">{nameOf(s.store_id)}</th>
                            <td className="ledger__num" data-label="Trips">
                                {s.trips}
                            </td>
                            <td className="ledger__num" data-label="Average">
                                {formatCents(s.averageTrip)}
                            </td>
                            <td className="ledger__num" data-label="Last">
                                {formatMonthDay(s.lastVisit)}
                            </td>
                        </tr>
                    ))}
                </Ledger>
            </section>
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
            <section className="section">
                <SectionHead title="Bought most often" />
                <BarList
                    rows={often.map((i) => ({ key: i.key, label: i.name, value: i.count, note: `usually ${nameOf(i.usualStore)}` }))}
                    format={(v) => `${v}×`}
                />
            </section>
            <section className="section">
                <SectionHead title="Most spent on" />
                <BarList rows={costly.map((i) => ({ key: i.key, label: i.name, value: i.spent, note: `${i.count}×` }))} />
            </section>
            <section className="section">
                <SectionHead title="Price changes" />
                {moved.length === 0 ? (
                    <p className="empty-line">
                        Nothing yet. Prices are compared once an item of the same size is bought again at least two weeks
                        later.
                    </p>
                ) : (
                    <RowList label="Price changes">
                        {moved.map((i) => (
                            <Row
                                key={i.key}
                                title={i.name}
                                meta={`${formatCents(i.change!.from)} → ${formatCents(i.change!.to)}`}
                                figure={
                                    <strong className={i.change!.percent > 0 ? 'trend-up' : 'trend-down'}>
                                        {i.change!.percent > 0 ? 'up' : 'down'} {Math.abs(i.change!.percent)}%
                                    </strong>
                                }
                            />
                        ))}
                    </RowList>
                )}
            </section>
        </Stack>
    );
}

function KitchenTrends({ data, lowItems }: { data: TrendData; lowItems: string[] }) {
    const recipes = countBy(data.cooks, (c) => c.recipe_title, (c) => c.cooked_at).slice(0, 10);
    const used = countBy(data.uses, (u) => u.item_name, (u) => u.cooked_at).slice(0, 10);

    return (
        <Stack gap="lg">
            <section className="section">
                <SectionHead title="Made most often" />
                {recipes.length === 0 ? (
                    <p className="empty-line">Press We made this on a recipe and it's counted here.</p>
                ) : (
                    <BarList
                        rows={recipes.map((r) => ({ key: r.name, label: r.name, value: r.count, note: `last ${formatMonthDay(r.last)}` }))}
                        format={(v) => `${v}×`}
                    />
                )}
            </section>
            <section className="section">
                <SectionHead title="Pantry items used most" />
                {used.length === 0 ? (
                    <p className="empty-line">Shows what recipes take from the pantry.</p>
                ) : (
                    <BarList
                        rows={used.map((u) => ({ key: u.name, label: u.name, value: u.count }))}
                        format={(v) => `${v}×`}
                        color="var(--chart-2)"
                    />
                )}
            </section>
            <section className="section">
                <SectionHead title="Low right now" figure={lowItems.length ? String(lowItems.length) : undefined} />
                {lowItems.length === 0 ? (
                    <p className="empty-line">Nothing in the pantry is low.</p>
                ) : (
                    <RowList label="Low in the pantry">
                        {lowItems.map((name) => (
                            <Row key={name} title={name} />
                        ))}
                    </RowList>
                )}
            </section>
        </Stack>
    );
}
