import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Caps, Card, FormField, Input, Select, Spinner, Stack, useConfirm } from '../../components/ui';
import { cn } from '../../lib/cn';
import { getErrorMessage } from '../../lib/auth';
import { formatMonthDayYear } from '../../lib/dates';
import { revealRow } from '../../lib/listReveal';
import { useAccess } from '../members';
import { addShoppingItem } from '../shopping/shoppingApi';
import {
    addPantryItem,
    deletePantryItem,
    setPantryQuantity,
    type NewPantryItem,
    type PantryItem,
    type PantryLocation,
} from './kitchenApi';
import { expiryStatus, isLowStock } from './pantryRules';
import { formatAmount } from './cookingApi';
import { RecentlyMade } from './RecentlyMade';
import { usePantry } from './usePantry';
import { usePantryCooks } from './usePantryCooks';
import { ScanToPantryDialog } from './scan/ScanToPantryDialog';

const LOCATIONS: PantryLocation[] = ['pantry', 'fridge', 'freezer'];
const LOCATION_LABELS: Record<PantryLocation, string> = {
    pantry: 'Pantry',
    fridge: 'Fridge',
    freezer: 'Freezer',
};

/**
 * Units offered when adding to the pantry. Each one converts in the database's
 * ingredient_unit() (pantry_units_phase21.sql), so recipes compare by amount.
 */
const PANTRY_UNITS = ['each', 'cups', 'tbsp', 'tsp', 'fl oz', 'pint', 'quart', 'gallon', 'ml', 'l', 'oz', 'lb', 'g', 'kg'];

interface Notice {
    tone: 'success' | 'error';
    text: string;
}

export function PantryTab({ householdId }: { householdId: string }) {
    const confirm = useConfirm();
    const access = useAccess(householdId);
    const canManage = access.can('manage_content');

    const [notice, setNotice] = useState<Notice | null>(null);

    const { items, myPersonId, stores, loading, error: loadError, refresh: load } = usePantry(householdId);
    const storeName = (id: string | null) => (id ? stores.find((s) => s.id === id)?.name : undefined);
    const cooking = usePantryCooks(householdId);

    // The latest recipe each item went into, for its "last used" line. Cooks come newest first.
    const lastUse = new Map<string, { amount: number; unit: string; title: string }>();
    for (const cook of cooking.cooks) {
        if (cook.undone_at) continue;
        for (const use of cook.pantry_usage) {
            if (use.pantry_item_id && !lastUse.has(use.pantry_item_id)) {
                lastUse.set(use.pantry_item_id, { amount: use.amount_used, unit: use.unit, title: cook.recipe_title });
            }
        }
    }

    /** Runs a change, shows the result, and reloads the pantry. */
    async function attempt(action: () => Promise<unknown>, success?: string) {
        setNotice(null);
        try {
            await action();
            if (success) setNotice({ tone: 'success', text: success });
            await load();
        } catch (err) {
            setNotice({ tone: 'error', text: getErrorMessage(err) });
        }
    }

    async function handleDelete(item: PantryItem) {
        if (!await confirm(`Remove ${item.name} from the pantry?`)) return;
        void attempt(() => deletePantryItem(item.id), `${item.name} removed.`);
    }

    return (
        <Stack gap="lg">
            <Card elevated>
                <Stack gap="lg">
                    <header className="page-heading">
                        <h2 id="pantry-title">Pantry</h2>
                        <p className="muted">
                            Track what you have. Items marked Low can go straight onto the shopping list.
                        </p>
                        <p className="muted">
                            Recipes check the pantry before adding to the list. Use units like cups, oz or lb and
                            they're compared by amount, so only what you're short of gets added.
                        </p>
                    </header>

                    {loadError && <Alert tone="error">{loadError}</Alert>}
                    {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}

                    <div className="row">
                        <ScanToPantryDialog householdId={householdId} items={items} stores={stores} />
                        <Link to={`/h/${householdId}/kitchen/now`} className="btn btn--secondary btn--md">
                            What can I make?
                        </Link>
                    </div>

                    <AddPantryForm
                        householdId={householdId}
                        onSave={(input) => attempt(() => addPantryItem(input), `Added ${input.name}.`)}
                    />

                    {loading ? (
                        <div className="center">
                            <Spinner size="lg" />
                        </div>
                    ) : items.length === 0 ? (
                        <p className="muted">Nothing in the pantry yet.</p>
                    ) : (
                        <ul className="list-reset pantry-list">
                            {items.map((item) => {
                                const low = isLowStock(item);
                                const expiry = expiryStatus(item);
                                const removable = item.added_by === myPersonId || canManage;

                                return (
                                    <li
                                        key={item.id}
                                        ref={revealRow}
                                        className={cn('pantry-item', low && 'pantry-item--low')}
                                    >
                                        <div className="pantry-item__body">
                        <span className="pantry-item__name">
                          {item.name}
                            {low && (
                                <Caps as="span" className="pill pill--warn">
                                    Low
                                </Caps>
                            )}
                            {expiry && (
                                <Caps as="span" className="pill pill--alert">
                                    {expiry === 'expired' ? 'Expired' : 'Expiring'}
                                </Caps>
                            )}
                        </span>
                                            <span className="muted pantry-item__meta">
                          {LOCATION_LABELS[item.location]}
                                            {item.brand && ` · ${item.brand}`}
                                            {storeName(item.store_id) && ` · from ${storeName(item.store_id)}`}
                                                {item.expires_on &&
                                                    ` · expires ${formatMonthDayYear(item.expires_on)}`}
                        </span>
                                            {lastUse.has(item.id) && (
                                                <span className="pantry-item__used">
                                                    Used {formatAmount(lastUse.get(item.id)!.amount)} {lastUse.get(item.id)!.unit} for{' '}
                                                    {lastUse.get(item.id)!.title}
                                                </span>
                                            )}
                                        </div>

                                        <div className="pantry-item__count">
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                aria-label={`Use one ${item.name}`}
                                                disabled={item.quantity <= 0}
                                                onClick={() =>
                                                    void attempt(() => setPantryQuantity(item.id, Math.max(0, item.quantity - 1)))
                                                }
                                            >
                                                −
                                            </Button>
                                            <span className="pantry-item__amount">
                          {formatAmount(item.quantity)} {item.unit}
                        </span>
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                aria-label={`Add one ${item.name}`}
                                                onClick={() => void attempt(() => setPantryQuantity(item.id, item.quantity + 1))}
                                            >
                                                +
                                            </Button>
                                        </div>

                                        <div className="pantry-item__actions">
                                            {low && (
                                                <Button
                                                    variant="secondary"
                                                    size="sm"
                                                    onClick={() =>
                                                        void attempt(
                                                            () =>
                                                                addShoppingItem({
                                                                    householdId,
                                                                    name: item.name,
                                                                    quantity: null,
                                                                    notes: 'Low in pantry',
                                                                    storeId: null,
                                                                }),
                                                            `${item.name} added to the shopping list.`,
                                                        )
                                                    }
                                                >
                                                    Add to list
                                                </Button>
                                            )}
                                            {removable && (
                                                <Button variant="ghost" size="sm" onClick={() => handleDelete(item)}>
                                                    Delete
                                                </Button>
                                            )}
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    {items.length > 0 && (
                        <p className="muted">
                            Scanned product details come from{' '}
                            <a
                                className="link"
                                href="https://world.openfoodfacts.org"
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                Open Food Facts
                            </a>
                            , © Open Food Facts contributors (ODbL).
                        </p>
                    )}
                </Stack>
            </Card>

            {cooking.error && <Alert tone="error">{cooking.error}</Alert>}
            <RecentlyMade
                householdId={householdId}
                cooks={cooking.cooks}
                names={cooking.names}
                myPersonId={myPersonId}
                canManage={canManage}
            />
        </Stack>
    );
}

interface AddPantryFormProps {
    householdId: string;
    onSave: (input: NewPantryItem) => Promise<void>;
}

function AddPantryForm({ householdId, onSave }: AddPantryFormProps) {
    const [name, setName] = useState('');
    const [quantity, setQuantity] = useState('1');
    const [unit, setUnit] = useState('each');
    const [lowAt, setLowAt] = useState('');
    const [location, setLocation] = useState<PantryLocation>('pantry');
    const [expires, setExpires] = useState('');
    const [busy, setBusy] = useState(false);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const amount = Number(quantity);
        if (!name.trim() || Number.isNaN(amount) || amount < 0) return;

        setBusy(true);
        try {
            await onSave({
                householdId,
                name: name.trim(),
                quantity: amount,
                unit: unit.trim() || 'each',
                lowAt: lowAt === '' ? null : Number(lowAt),
                location,
                expiresOn: expires || null,
            });
            setName('');
            setQuantity('1');
            setLowAt('');
            setExpires('');
        } finally {
            setBusy(false);
        }
    }

    return (
        <form className="pantry-add" onSubmit={handleSubmit}>
            <FormField label="Item" htmlFor="pantryName">
                <Input
                    id="pantryName"
                    required
                    maxLength={120}
                    placeholder="Rice"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                />
            </FormField>
            <FormField label="Quantity" htmlFor="pantryQty">
                <Input
                    id="pantryQty"
                    type="number"
                    min={0}
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                />
            </FormField>
            <FormField label="Unit" htmlFor="pantryUnit">
                <Input
                    id="pantryUnit"
                    maxLength={20}
                    placeholder="lb"
                    list="pantryUnitOptions"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                />
                {/* Suggestions only. These are the units recipes can be compared with */}
                <datalist id="pantryUnitOptions">
                    {PANTRY_UNITS.map((u) => (
                        <option key={u} value={u} />
                    ))}
                </datalist>
            </FormField>
            <FormField label="Low at" htmlFor="pantryLow">
                <Input
                    id="pantryLow"
                    type="number"
                    min={0}
                    step="any"
                    placeholder="Optional"
                    value={lowAt}
                    onChange={(e) => setLowAt(e.target.value)}
                />
            </FormField>
            <FormField label="Where" htmlFor="pantryLocation">
                <Select
                    id="pantryLocation"
                    value={location}
                    onChange={(e) => setLocation(e.target.value as PantryLocation)}
                >
                    {LOCATIONS.map((loc) => (
                        <option key={loc} value={loc}>
                            {LOCATION_LABELS[loc]}
                        </option>
                    ))}
                </Select>
            </FormField>
            <FormField label="Expires" htmlFor="pantryExpires">
                <Input
                    id="pantryExpires"
                    type="date"
                    value={expires}
                    onChange={(e) => setExpires(e.target.value)}
                />
            </FormField>
            <Button type="submit" loading={busy}>
                Add to pantry
            </Button>
        </form>
    );
}
