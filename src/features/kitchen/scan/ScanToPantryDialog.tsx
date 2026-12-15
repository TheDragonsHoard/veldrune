import * as Dialog from '@radix-ui/react-dialog';
import { useState, type FormEvent } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Select, Spinner, Stack } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import type { Store } from '../../shopping/shoppingApi';
import type { PantryItem, PantryLocation } from '../kitchenApi';
import { BarcodeScanner } from './BarcodeScanner';
import { lookUpBarcode, stockFromScan, type ScannedProduct } from './scanApi';
import { storeChoices } from '../../shopping/stores/storeMath';

const LOCATIONS: { key: PantryLocation; label: string }[] = [
    { key: 'pantry', label: 'Pantry' },
    { key: 'fridge', label: 'Fridge' },
    { key: 'freezer', label: 'Freezer' },
];

const SOURCE_TEXT: Record<ScannedProduct['source'], string> = {
    household: 'Remembered from last time.',
    openfoodfacts: 'Found in Open Food Facts. Check the details.',
    none: "Not found. Type what it is; it'll be remembered next time.",
};

interface ScanToPantryDialogProps {
    householdId: string;
    items: PantryItem[];
    stores: Store[];
}

/**
 * "Scan to add": scan a barcode, check what it is, add it, and scan the next.
 * Radix Dialog keeps focus inside and returns it to the button when it closes;
 * closing stops the camera.
 */
export function ScanToPantryDialog({ householdId, items, stores }: ScanToPantryDialogProps) {
    const [open, setOpen] = useState(false);

    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button>Scan to add</Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Scan to add</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Scan each item as you put it away. Only the barcode number is looked up.
                    </Dialog.Description>
                    {open && <ScanSession householdId={householdId} items={items} stores={stores} onClose={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

interface ScanSessionProps extends ScanToPantryDialogProps {
    onClose: () => void;
}

type Step = { kind: 'scan' } | { kind: 'looking'; barcode: string } | { kind: 'review'; product: ScannedProduct };

function ScanSession({ householdId, items, stores, onClose }: ScanSessionProps) {
    const [step, setStep] = useState<Step>({ kind: 'scan' });
    const [added, setAdded] = useState<string[]>([]);
    // The store used last, so a whole shop goes in without picking it each time
    const [lastStore, setLastStore] = useState<string | null>(null);

    async function handleCode(barcode: string) {
        setStep({ kind: 'looking', barcode });
        const product = await lookUpBarcode(householdId, barcode);
        setStep({ kind: 'review', product });
    }

    return (
        <Stack gap="md">
            {added.length > 0 && (
                <div className="scan-added" aria-live="polite">
                    <p className="scan-added__title">Added this time</p>
                    <ul className="list-reset">
                        {added.map((line, index) => (
                            <li key={`${line}-${index}`}>{line}</li>
                        ))}
                    </ul>
                </div>
            )}

            {step.kind === 'scan' && <BarcodeScanner onCode={(code) => void handleCode(code)} />}

            {step.kind === 'looking' && (
                <div className="center scan-looking" role="status">
                    <Spinner />
                    <span>Looking up {step.barcode}…</span>
                </div>
            )}

            {step.kind === 'review' && (
                <ReviewForm
                    key={step.product.barcode}
                    householdId={householdId}
                    product={step.product}
                    items={items}
                    stores={stores}
                    defaultStore={step.product.storeId ?? lastStore}
                    onAdded={(line, storeId) => {
                        setAdded((prev) => [line, ...prev]);
                        setLastStore(storeId);
                        setStep({ kind: 'scan' });
                    }}
                    onSkip={() => setStep({ kind: 'scan' })}
                />
            )}

            <div className="dialog__actions">
                <Button variant="ghost" onClick={onClose}>
                    Done
                </Button>
            </div>
        </Stack>
    );
}

interface ReviewFormProps {
    householdId: string;
    product: ScannedProduct;
    items: PantryItem[];
    stores: Store[];
    defaultStore: string | null;
    onAdded: (line: string, storeId: string | null) => void;
    onSkip: () => void;
}

function ReviewForm({ householdId, product, items, stores, defaultStore, onAdded, onSkip }: ReviewFormProps) {
    // Already in the pantry with this barcode? Then it tops that item up.
    const match = items.find((i) => i.barcode === product.barcode) ?? null;
    const [name, setName] = useState(match?.name ?? product.name);
    const [brand, setBrand] = useState(product.brand ?? match?.brand ?? '');
    const [amount, setAmount] = useState(String(product.size?.amount ?? 1));
    const [unit, setUnit] = useState(match?.unit ?? product.size?.unit ?? 'each');
    const [location, setLocation] = useState<PantryLocation>(match?.location ?? product.location ?? 'pantry');
    const [storeId, setStoreId] = useState(defaultStore ?? '');
    const [expires, setExpires] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const qty = Number(amount);
        if (!name.trim()) return setError('Give the item a name.');
        if (!(qty > 0)) return setError('Enter how much, like 1 or 500.');

        setBusy(true);
        setError(null);
        try {
            const { addedToExisting } = await stockFromScan(householdId, {
                barcode: product.barcode,
                name: name.trim(),
                brand: brand.trim() || null,
                amount: qty,
                unit: unit.trim() || 'each',
                location,
                storeId: storeId || null,
                expiresOn: expires || null,
                imageUrl: product.imageUrl,
                pantryItemId: match?.id ?? null,
            });
            const what = `${qty} ${unit.trim() || 'each'} ${name.trim()}`;
            onAdded(addedToExisting ? `${what} (topped up)` : what, storeId || null);
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form className="scan-review" onSubmit={handleSubmit}>
            <Stack gap="md">
                <div className="scan-review__head">
                    {product.imageUrl && <img className="scan-review__photo" src={product.imageUrl} alt="" />}
                    <div>
                        <p className="muted scan-review__source">{SOURCE_TEXT[product.source]}</p>
                        {product.source === 'openfoodfacts' && (
                            <p className="muted scan-review__source">
                                Product data ©{' '}
                                <a
                                    className="link"
                                    href="https://world.openfoodfacts.org"
                                    target="_blank"
                                    rel="noopener noreferrer"
                                >
                                    Open Food Facts contributors
                                </a>{' '}
                                (ODbL).
                            </p>
                        )}
                        <p className="scan-review__code">Barcode {product.barcode}</p>
                        {match && (
                            <p className="scan-review__match">
                                Adds to {match.name}, now {Number(match.quantity)} {match.unit}.
                            </p>
                        )}
                    </div>
                </div>

                {error && <Alert tone="error">{error}</Alert>}

                <div className="budget-form__grid">
                    <FormField label="Item" htmlFor="scanName">
                        <Input id="scanName" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
                    </FormField>
                    <FormField label="Brand" htmlFor="scanBrand" hint="Optional">
                        <Input id="scanBrand" maxLength={80} value={brand} onChange={(e) => setBrand(e.target.value)} />
                    </FormField>
                    <FormField label="Amount" htmlFor="scanAmount">
                        <Input id="scanAmount" type="number" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} />
                    </FormField>
                    <FormField label="Unit" htmlFor="scanUnit">
                        <Input id="scanUnit" maxLength={20} list="pantryUnitOptions" value={unit} onChange={(e) => setUnit(e.target.value)} />
                    </FormField>
                    <FormField label="Where" htmlFor="scanWhere">
                        <Select id="scanWhere" value={location} onChange={(e) => setLocation(e.target.value as PantryLocation)}>
                            {LOCATIONS.map((l) => (
                                <option key={l.key} value={l.key}>
                                    {l.label}
                                </option>
                            ))}
                        </Select>
                    </FormField>
                    <FormField label="Bought at" htmlFor="scanStore">
                        <Select id="scanStore" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                            <option value="">Not saying</option>
                            {storeChoices(stores, storeId).map((s) => (
                                <option key={s.id} value={s.id}>
                                    {s.name}
                                </option>
                            ))}
                        </Select>
                    </FormField>
                    <FormField label="Expires" htmlFor="scanExpires" hint="Optional">
                        <Input id="scanExpires" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
                    </FormField>
                </div>

                <div className="row">
                    <Button type="submit" loading={busy}>
                        {match ? 'Top up' : 'Add to pantry'}
                    </Button>
                    <Button variant="ghost" disabled={busy} onClick={onSkip}>
                        Scan another
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
