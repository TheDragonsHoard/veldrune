import { Fragment, useState, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CloseIcon } from '../../components/icons';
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
import { revealRow } from '../../lib/listReveal';
import { HouseholdShell } from '../households/HouseholdShell';
import { ListsPanel } from '../lists/ListsPanel';
import { useAccess } from '../members';
import { CouponLine, PriceButton } from './ItemPricing';
import { formatCents, totalsFor, totalsText } from './money';
import { tickItem } from './offlineShopping';
import { RestockDialog } from './RestockDialog';
import { RewardsPanel } from './rewards/RewardsPanel';
import { DealsPanel } from './deals/DealsPanel';
import { WeeklyAdPanel } from './deals/WeeklyAdPanel';
import { itemKey, percentOff, type Deal } from './deals/dealMath';
import { useSaleTags } from './deals/dealsApi';
import { SpendingPanel } from './SpendingPanel';
import {
    addShoppingItem,
    addStore,
    clearCheckedItems,
    deleteShoppingItem,
    deleteStore,
    type ShoppingItem,
    type Store,
} from './shoppingApi';
import { useShopping } from './useShopping';
import { VoiceAdd } from './voice/VoiceAdd';

type Tab = 'list' | 'lists' | 'deals' | 'ad' | 'spending' | 'rewards';

const SHOPPING_TABS: TabItem<Tab>[] = [
    { key: 'list', label: 'List' },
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
    const { items, stores, myPersonId, loading, error, refresh } = useShopping(householdId);
    const access = useAccess(householdId);
    // Sales found for items on the list (Deals tab), best per item
    const saleTags = useSaleTags(householdId);
    const saleFor = (name: string): Deal | undefined =>
        (saleTags ?? [])
            .filter((d) => d.item_key === itemKey(name))
            .sort((a, b) => a.sale_cents - b.sale_cents)[0];
    const canManage = access.can('manage_content');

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
        <Tabs
            label="Shopping sections"
            items={SHOPPING_TABS}
            value={tab}
            onChange={(key) => setParams(key === 'list' ? {} : { tab: key }, { replace: true })}
        >
            {tab === 'lists' ? (
                <ListsPanel householdId={householdId} />
            ) : tab === 'spending' ? (
                <SpendingPanel householdId={householdId} stores={stores} />
            ) : tab === 'deals' ? (
                <DealsPanel householdId={householdId} stores={stores} />
            ) : tab === 'ad' ? (
                <WeeklyAdPanel householdId={householdId} stores={stores} />
            ) : tab === 'rewards' ? (
                <RewardsPanel householdId={householdId} stores={stores} />
            ) : (
                <Page
                    eyebrow="Shopping"
                    title="Shopping list"
                    purpose="What to buy, and what it will cost. A price you enter counts in Spending and the budget."
                    frame="work"
                >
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

                    <StoreManager
                        householdId={householdId}
                        stores={stores}
                        myPersonId={myPersonId}
                        canManage={canManage}
                        onChange={refresh}
                        onError={setActionError}
                    />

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
                            <section key={group.key} className="section" aria-label={group.label}>
                                <div className="section-head">
                                    <h2 className="section-head__title">{group.label}</h2>
                                    {group.totals && <span className="section-head__figure">{group.totals}</span>}
                                </div>
                                <RowList label={group.label}>
                                    {group.items.map((item) => (
                                        <ShoppingRow
                                            key={item.id}
                                            item={item}
                                            stores={stores}
                                            sale={item.checked_at ? undefined : saleFor(item.name)}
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
                </Page>
            )}
        </Tabs>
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
                    {stores.map((store) => (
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
    item: ShoppingItem;
    /** The household's stores, to file the item under one. */
    stores: Store[];
    /** A sale found for it on the Deals tab. */
    sale?: Deal;
    canDelete: boolean;
    onToggle: (checked: boolean) => Promise<boolean>;
    onDelete: () => Promise<boolean>;
    onPriced: () => Promise<void>;
}

function ShoppingRow({ item, stores, sale, canDelete, onToggle, onDelete, onPriced }: ShoppingRowProps) {
    const done = Boolean(item.checked_at);
    const inputId = `shop-item-${item.id}`;

    // What the row says under the name, separated by middots rather than a row of boxes
    const meta: ReactNode[] = [];
    if (item.quantity) meta.push(item.quantity);
    if (item.coupon_cents) meta.push(<CouponLine item={item} />);
    if (sale) {
        meta.push(
            <span className="shop-item__sale">
                On sale: {formatCents(sale.sale_cents)}
                {sale.store_label ? ` at ${sale.store_label.split(',')[0]}` : ''}
                {percentOff(sale) !== null ? ` (${percentOff(sale)}% off)` : ''}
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
            figure={<PriceButton item={item} stores={stores} onSaved={onPriced} />}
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

interface StoreManagerProps {
    householdId: string;
    stores: Store[];
    myPersonId: string | null;
    canManage: boolean;
    onChange: () => Promise<void>;
    onError: (message: string | null) => void;
}

function StoreManager({
                          householdId,
                          stores,
                          myPersonId,
                          canManage,
                          onChange,
                          onError,
                      }: StoreManagerProps) {
    const confirm = useConfirm();
    const [name, setName] = useState('');
    const [busy, setBusy] = useState(false);

    async function handleAdd(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!name.trim()) return;

        setBusy(true);
        onError(null);
        try {
            await addStore(householdId, name);
            setName('');
            await onChange();
        } catch (err) {
            onError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function handleRemove(store: Store) {
        if (!await confirm(`Remove ${store.name}? Items from this store stay on the list.`)) return;
        onError(null);
        try {
            await deleteStore(store.id);
            await onChange();
        } catch (err) {
            onError(getErrorMessage(err));
        }
    }

    return (
        <section className="section" aria-labelledby="shop-stores-title">
            <div className="section-head">
                <h2 className="section-head__title" id="shop-stores-title">
                    Where you shop
                </h2>
            </div>

            {stores.length === 0 ? (
                    <p className="empty-line">No stores yet. Add one to group items by where they're bought.</p>
                ) : (
                    <ul className="list-reset store-chips">
                        {stores.map((store) => {
                            const removable = store.created_by === myPersonId || canManage;
                            return (
                                <li key={store.id} className="store-chip">
                                    <span>{store.name}</span>
                                    {removable && (
                                        <button
                                            type="button"
                                            className="store-chip__remove"
                                            aria-label={`Remove ${store.name}`}
                                            onClick={() => handleRemove(store)}
                                        >
                                            <CloseIcon />
                                        </button>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}

                <form className="store-add" onSubmit={handleAdd}>
                    <FormField label="New store" htmlFor="storeName">
                        <Input
                            id="storeName"
                            maxLength={60}
                            placeholder="Costco, Kroger, farmers market"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                        />
                    </FormField>
                    <Button type="submit" variant="secondary" loading={busy}>
                        Add store
                    </Button>
                </form>
        </section>
    );
}
