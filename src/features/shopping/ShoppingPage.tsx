import { Fragment, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
    Alert,
    Button,
    FormField,
    Input,
    Page,
    Row,
    RowList,
    Spinner,
    Stat,
    StatStrip,
    Tabs,
    useConfirm,
    type TabItem,
} from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { formatMonthDay } from '../../lib/dates';
import { revealRow } from '../../lib/listReveal';
import { HouseholdShell } from '../households/HouseholdShell';
import { ListsPanel } from '../lists/ListsPanel';
import { useAccess } from '../members';
import { CouponLine, PriceButton } from './ItemPricing';
import { formatCents, totalsFor, totalsText } from './money';
import { tickItem } from './offlineShopping';
import { RestockDialog } from './RestockDialog';
import { priceButtonId } from './offers/offerMath';
import { OffersPanel } from './offers/OffersPanel';
import { PriceHistoryDialog } from './offers/PriceHistoryDialog';
import { RewardsPanel } from './rewards/RewardsPanel';
import { DealsPanel } from './deals/DealsPanel';
import { WeeklyAdPanel } from './deals/WeeklyAdPanel';
import { itemKey, percentOff, type Deal } from './deals/dealMath';
import { useSaleTags } from './deals/dealsApi';
import { useItemStock } from './stockApi';
import { stockAge, stockLabel, stockTone, type StockRow } from './stockMath';
import { SpendingPanel } from './SpendingPanel';
import {
    addShoppingItem,
    clearCheckedItems,
    deleteShoppingItem,
    type ShoppingItem,
    type Store,
} from './shoppingApi';
import { useShopping } from './useShopping';
import { VoiceAdd } from './voice/VoiceAdd';
import { storeChoices } from './stores/storeMath';
import { StoresPanel } from './stores/StoresPanel';
import { StoreSwitch } from './stores/StoreSwitch';

type Tab = 'list' | 'offers' | 'stores' | 'lists' | 'deals' | 'ad' | 'spending' | 'rewards';

const SHOPPING_TABS: TabItem<Tab>[] = [
    { key: 'list', label: 'List' },
    { key: 'offers', label: 'Offers' },
    { key: 'stores', label: 'Our stores' },
    { key: 'lists', label: 'Lists' },
    { key: 'deals', label: 'Deals' },
    { key: 'ad', label: 'Weekly ad' },
    { key: 'spending', label: 'Spending' },
    { key: 'rewards', label: 'Rewards' },
];

export function ShoppingPage() {
    return (
        <HouseholdShell>
            {(household) => <ShoppingBoard householdId={household.id} />}
        </HouseholdShell>
    );
}

function ShoppingBoard({ householdId }: { householdId: string }) {
    const confirm = useConfirm();
    const { items, stores, following, branchesByStore, currentBranch, myPersonId, loading, error, refresh } =
        useShopping(householdId);
    const access = useAccess(householdId);
    // Sales found for items on the list (Deals tab), best per item
    const saleTags = useSaleTags(householdId);
    const saleFor = (name: string): Deal | undefined =>
        (saleTags ?? [])
            .filter((d) => d.item_key === itemKey(name))
            .sort((a, b) => a.sale_cents - b.sale_cents)[0];
    const canManage = access.can('manage_content');

    // Kroger's stock at the branch the household shops now. It arrives with the
    // daily deals look, so it is labeled with its age rather than shown bare.
    const itemStock = useItemStock(householdId);
    const stockStore = currentBranch?.source === 'kroger' ? currentBranch : null;
    const stockStoreName = stockStore
        ? stores.find((s) => s.id === stockStore.store_id)?.name ?? 'Kroger'
        : null;
    const stockFor = (
        name: string,
    ): { level: StockRow['stock_level']; checkedAt: string; storeName: string } | null => {
        if (!stockStore?.source_id) return null;
        const row = itemStock.find(
            (r) => r.location_id === stockStore.source_id && r.item_key === itemKey(name),
        );
        return row ? { level: row.stock_level, checkedAt: row.checked_at, storeName: stockStoreName ?? 'Kroger' } : null;
    };

    // The tab lives in the address (?tab=spending), so refreshing keeps you on it
    const [params, setParams] = useSearchParams();
    const tab: Tab = SHOPPING_TABS.find((t) => t.key === params.get('tab'))?.key ?? 'list';

    const [showChecked, setShowChecked] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    /** Runs a change, shows any error, and refreshes. Returns true on success. */
    async function run(action: () => Promise<unknown>): Promise<boolean> {
        setActionError(null);
        try {
            await action();
            // With no signal the reload would wait for the signal; the list already shows the change
            if (navigator.onLine) await refresh();
            return true;
        } catch (err) {
            setActionError(getErrorMessage(err));
            return false;
        }
    }

    const checkedCount = items.filter((i) => i.checked_at).length;
    // Bought but not yet put in the pantry
    const waitingCount = items.filter((i) => i.checked_at && !i.restocked_at).length;
    const visible = showChecked ? items : items.filter((i) => !i.checked_at);

    const inNoStore = (i: ShoppingItem) => !i.store_id || !stores.some((s) => s.id === i.store_id);
    const groups = [
        ...stores.map((store) => ({
            key: store.id,
            label: store.name,
            items: visible.filter((i) => i.store_id === store.id),
            // Totals count only what's still to buy, whether or not checked items are shown
            totals: totalsText(totalsFor(items.filter((i) => i.store_id === store.id))),
        })),
        {
            key: 'none',
            label: 'No store',
            items: visible.filter(inNoStore),
            totals: totalsText(totalsFor(items.filter(inNoStore))),
        },
    ].filter((group) => group.items.length > 0);
    const totals = totalsFor(items);
    const listTotals = totalsText(totals);
    // What the list will cost once the coupons still good are taken off
    const netCents = Math.max(0, totals.subtotal - totals.savings);

    async function handleClear() {
        if (!await confirm('Remove every checked item from the list?')) return;
        void run(() => clearCheckedItems(householdId));
    }

    return (
        <Page
            eyebrow="Shopping"
            title="Shopping"
            purpose="What to buy, what it costs, and the sales worth a trip. A price you enter counts in Spending and the budget."
            frame="work"
        >
            <Tabs
                    label="Shopping sections"
                    items={SHOPPING_TABS}
                    value={tab}
                    onChange={(key) => setParams(key === 'list' ? {} : { tab: key }, { replace: true })}
                >
                {tab === 'offers' ? (
                    <OffersPanel householdId={householdId} stores={stores} />
                ) : tab === 'stores' ? (
                    <StoresPanel householdId={householdId} />
                ) : tab === 'lists' ? (
                    <ListsPanel householdId={householdId} />
                ) : tab === 'spending' ? (
                    <SpendingPanel householdId={householdId} stores={stores} />
                ) : tab === 'deals' ? (
                    <DealsPanel householdId={householdId} stores={stores} branchesByStore={branchesByStore} />
                ) : tab === 'ad' ? (
                    <WeeklyAdPanel householdId={householdId} stores={stores} />
                ) : tab === 'rewards' ? (
                    <RewardsPanel householdId={householdId} stores={stores} />
                ) : (
                    // A section of the Shopping page, which carries the h1, as Health's
                    // sections do
                    <section className="section" aria-labelledby="shopping-list-title">
                        <div className="section-head">
                            <div>
                                <h2 className="section-head__title" id="shopping-list-title">
                                    Shopping list
                                </h2>
                                <p className="muted">What to buy, and what it will cost.</p>
                            </div>
                        </div>
                        {error && <Alert tone="error">{error}</Alert>}
                        {actionError && <Alert tone="error">{actionError}</Alert>}
                        {notice && <Alert tone="success">{notice}</Alert>}

                        {items.length > 0 && (
                            <StatStrip>
                                <Stat
                                    label="To buy"
                                    value={totals.count}
                                    hint={totals.count === 1 ? 'item' : 'items'}
                                />
                                {listTotals && (
                                    <Stat
                                        label="Total"
                                        value={formatCents(netCents)}
                                        hint={totals.estimated ? 'partly estimated' : 'after coupons'}
                                    />
                                )}
                                <Stat
                                    label="Checked off"
                                    value={checkedCount}
                                    hint={waitingCount > 0 ? `${waitingCount} to put away` : 'in the basket'}
                                />
                            </StatStrip>
                        )}

                        <section className="section shop-add-section" aria-label="Add an item">
                            <AddItemForm
                                stores={stores}
                                onAdd={(input) => run(() => addShoppingItem({ householdId, ...input }))}
                            />
                            <VoiceAdd
                                stores={stores}
                                onList={items.filter((i) => !i.checked_at).map((i) => i.name)}
                                onAdd={async (spoken, storeId) => {
                                    for (const s of spoken) {
                                        await addShoppingItem({ householdId, name: s.name, quantity: s.quantity, notes: null, storeId });
                                    }
                                    setNotice(spoken.length === 1 ? `${spoken[0].name} added.` : `${spoken.length} items added.`);
                                    if (navigator.onLine) await refresh();
                                }}
                            />
                        </section>

                        <StoreSwitch householdId={householdId} stores={following} branchesByStore={branchesByStore} />

                        <div className="shopping-toolbar">
                            {waitingCount > 0 && (
                                <RestockDialog householdId={householdId} waiting={waitingCount} onDone={setNotice} />
                            )}
                            <Button variant="secondary" size="sm" onClick={() => setShowChecked((v) => !v)}>
                                {showChecked ? 'Hide checked' : `Show checked (${checkedCount})`}
                            </Button>
                            {canManage && checkedCount > 0 && (
                                <Button variant="ghost" size="sm" onClick={handleClear}>
                                    Clear checked
                                </Button>
                            )}
                        </div>

                        {loading ? (
                            <div className="center">
                                <Spinner size="lg" />
                            </div>
                        ) : groups.length === 0 ? (
                            <p className="empty-line">Nothing on the list yet. Add the first thing above, or say it aloud.</p>
                        ) : (
                            groups.map((group) => (
                                <section key={group.key} className="section shop-group" aria-label={group.label}>
                                    <div className="section-head section-head--sub">
                                        <h3 className="section-head__title">{group.label}</h3>
                                        {group.totals && <span className="section-head__figure">{group.totals}</span>}
                                    </div>
                                    <RowList label={group.label}>
                                        {group.items.map((item) => (
                                            <ShoppingRow
                                                key={item.id}
                                                item={item}
                                                stores={stores}
                                                sale={item.checked_at ? undefined : saleFor(item.name)}
                                                stock={item.checked_at ? null : stockFor(item.name)}
                                                householdId={householdId}
                                                canDelete={item.added_by === myPersonId || canManage}
                                                onToggle={(checked) => run(() => tickItem(householdId, item.id, checked))}
                                                onDelete={() => run(() => deleteShoppingItem(item.id))}
                                                onPriced={refresh}
                                            />
                                        ))}
                                    </RowList>
                                </section>
                            ))
                        )}
                    </section>
                )}
            </Tabs>
        </Page>
    );
}

interface AddItemFormProps {
    stores: Store[];
    onAdd: (input: {
        name: string;
        quantity: string | null;
        notes: string | null;
        storeId: string | null;
    }) => Promise<boolean>;
}

function AddItemForm({ stores, onAdd }: AddItemFormProps) {
    const [name, setName] = useState('');
    const [quantity, setQuantity] = useState('');
    const [storeId, setStoreId] = useState('');
    const [busy, setBusy] = useState(false);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) return;

        setBusy(true);
        const ok = await onAdd({
            name: trimmed,
            quantity: quantity.trim() || null,
            notes: null,
            storeId: storeId || null,
        });
        setBusy(false);

        if (ok) {
            setName('');
            setQuantity('');
        }
    }

    return (
        <form className="shop-add" onSubmit={handleSubmit}>
            <FormField label="Item" htmlFor="shopItem">
                <Input
                    id="shopItem"
                    required
                    maxLength={120}
                    placeholder="Paper towels"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                />
            </FormField>
            <FormField label="Quantity" htmlFor="shopQty">
                <Input
                    id="shopQty"
                    maxLength={40}
                    placeholder="2 packs"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                />
            </FormField>
            <FormField label="Store" htmlFor="shopStore">
                <select
                    id="shopStore"
                    className="input"
                    value={storeId}
                    onChange={(e) => setStoreId(e.target.value)}
                >
                    <option value="">No store</option>
                    {storeChoices(stores, storeId).map((store) => (
                        <option key={store.id} value={store.id}>
                            {store.name}
                        </option>
                    ))}
                </select>
            </FormField>
            <Button type="submit" loading={busy}>
                Add
            </Button>
        </form>
    );
}

interface ShoppingRowProps {
    householdId: string;
    item: ShoppingItem;
    /** The household's stores, to file the item under one. */
    stores: Store[];
    /** A sale found for it on the Deals tab. */
    sale?: Deal;
    /** Kroger's stock at the branch the household shops, when it was checked. */
    stock?: { level: StockRow['stock_level']; checkedAt: string; storeName: string } | null;
    canDelete: boolean;
    onToggle: (checked: boolean) => Promise<boolean>;
    onDelete: () => Promise<boolean>;
    onPriced: () => Promise<void>;
}

function ShoppingRow({ householdId, item, stores, sale, stock, canDelete, onToggle, onDelete, onPriced }: ShoppingRowProps) {
    const done = Boolean(item.checked_at);
    const [historyOpen, setHistoryOpen] = useState(false);
    const inputId = `shop-item-${item.id}`;
    const stockClass =
        stock && stockTone(stock.level) === 'alert'
            ? 'pill pill--alert'
            : stock && stockTone(stock.level) === 'warn'
              ? 'pill pill--warn'
              : 'pill';

    // What the row says under the name, separated by middots rather than a row of boxes
    const meta: ReactNode[] = [];
    if (item.quantity) meta.push(item.quantity);
    if (item.coupon_cents) meta.push(<CouponLine item={item} />);
    if (item.offer_id && !done) {
        // The deal it came from, one tap back to it on the Offers tab
        meta.push(
            <Link className="link" to={`?tab=offers&offer=${item.offer_id}`}>
                {item.offer_ends_on ? `Deal until ${formatMonthDay(item.offer_ends_on)}` : 'From a deal'}
            </Link>
        );
    }
    if (sale) {
        meta.push(
            <span className="shop-item__sale">
                On sale: {formatCents(sale.sale_cents)}
                {sale.store_label ? ` at ${sale.store_label.split(',')[0]}` : ''}
                {percentOff(sale) !== null ? ` (${percentOff(sale)}% off)` : ''}
            </span>
        );
    }
    if (stock) {
        meta.push(
            <span className="shop-item__stock">
                <span className={stockClass}>{stockLabel(stock.level)}</span>
                {` at ${stock.storeName} · ${stockAge(stock.checkedAt)}`}
            </span>
        );
    }

    return (
        <Row
            ref={revealRow}
            done={done}
            leading={
                <input
                    id={inputId}
                    type="checkbox"
                    checked={done}
                    onChange={(e) => void onToggle(e.target.checked)}
                />
            }
            title={<label htmlFor={inputId}>{item.name}</label>}
            meta={
                meta.length > 0
                    ? meta.map((part, index) => (
                          <Fragment key={index}>
                              {index > 0 && ' · '}
                              {part}
                          </Fragment>
                      ))
                    : undefined
            }
            figure={
                <>
                    <PriceButton item={item} stores={stores} onSaved={onPriced} onHistory={() => setHistoryOpen(true)} />
                    {historyOpen && (
                        <PriceHistoryDialog
                            householdId={householdId}
                            itemName={item.name}
                            open
                            onOpenChange={(open) => !open && setHistoryOpen(false)}
                            returnFocusTo={priceButtonId(item.id)}
                        />
                    )}
                </>
            }
            actions={
                canDelete ? (
                    <Button variant="ghost" size="sm" onClick={() => void onDelete()}>
                        Remove
                    </Button>
                ) : undefined
            }
        />
    );
}

