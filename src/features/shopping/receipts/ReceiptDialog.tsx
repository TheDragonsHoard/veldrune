import * as Dialog from '@radix-ui/react-dialog';
import { useRef, useState, type FormEvent } from 'react';
import { CloseIcon } from '../../../components/icons';
import { Alert, Button, DialogCloseButton, FormField, IconButton, Input, Stack } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { cn } from '../../../lib/cn';
import type { PantryItem } from '../../kitchen/kitchenApi';
import { stockFromScan } from '../../kitchen/scan/scanApi';
import type { HouseholdMember } from '../../members/memberApi';
import { centsToInput, formatCents, parseDollars } from '../money';
import type { Store } from '../shoppingApi';
import { parseReceipt, type ParsedReceipt } from './parseReceipt';
import { READERS } from './readers';
import { saveReceipt } from './receiptsApi';
import { localDay } from '../../../lib/dates';

function todayIso(): string {
    const d = new Date();
    return localDay(d);
}

interface ReceiptDialogProps {
    householdId: string;
    stores: Store[];
    members: HouseholdMember[];
    me: string | null;
    pantry: PantryItem[];
    onSaved: (message: string) => void;
    /** Tick every item for the pantry to start with (the overview's quick scan). */
    stockPantryByDefault?: boolean;
    /** The button's wording. */
    buttonLabel?: string;
}

/**
 * "Add a receipt": a photo is read on the phone, the person checks and fixes it,
 * and it's saved. Radix Dialog keeps focus inside and returns it to the button.
 */
export function ReceiptDialog(props: ReceiptDialogProps) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button>{props.buttonLabel ?? 'Add a receipt'}</Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog receipt-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Add a receipt</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Take a photo and check what was read. The photo stays on your phone; only what you save is kept.
                    </Dialog.Description>
                    {open && (
                        <ReceiptFlow
                            {...props}
                            onCancel={() => setOpen(false)}
                            onSaved={(message) => {
                                setOpen(false);
                                props.onSaved(message);
                            }}
                        />
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

type Step =
    | { kind: 'choose'; error: string | null }
    | { kind: 'reading'; share: number; stage: string }
    | { kind: 'review'; parsed: ParsedReceipt; source: 'device' | 'ai' | 'manual' };

const EMPTY: ParsedReceipt = { storeName: null, date: null, items: [], subtotalCents: null, taxCents: null, totalCents: null };

function ReceiptFlow({ onCancel, ...props }: ReceiptDialogProps & { onCancel: () => void }) {
    const [step, setStep] = useState<Step>({ kind: 'choose', error: null });
    const cameraRef = useRef<HTMLInputElement>(null);
    const libraryRef = useRef<HTMLInputElement>(null);

    async function read(file: File | undefined) {
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            setStep({ kind: 'choose', error: 'Choose a photo of the receipt (JPEG, PNG or HEIC from the camera).' });
            return;
        }
        const reader = READERS[0];
        setStep({ kind: 'reading', share: 0, stage: 'Starting' });
        try {
            const text = await reader.read(file, (share, stage) => setStep({ kind: 'reading', share, stage }));
            const parsed = parseReceipt(text, { knownStores: props.stores.map((s) => s.name) });
            setStep({ kind: 'review', parsed, source: reader.id });
        } catch (err) {
            setStep({ kind: 'choose', error: `The receipt couldn't be read: ${getErrorMessage(err)} You can type it in instead.` });
        }
    }

    if (step.kind === 'review') {
        return <ReviewReceipt {...props} parsed={step.parsed} source={step.source} onCancel={onCancel} />;
    }

    if (step.kind === 'reading') {
        return (
            <div className="receipt-reading" role="status">
                <p>{step.stage}…</p>
                <progress max={1} value={step.share} aria-label="Reading progress" />
                <p className="muted">The first receipt takes longer while the reader downloads (about 7 MB, once).</p>
            </div>
        );
    }

    return (
        <Stack gap="md">
            {step.error && <Alert tone="error">{step.error}</Alert>}
            {/* capture opens the camera straight away on phones */}
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void read(e.target.files?.[0])} />
            <input ref={libraryRef} type="file" accept="image/*" hidden onChange={(e) => void read(e.target.files?.[0])} />
            <div className="receipt-choices">
                <Button onClick={() => cameraRef.current?.click()}>Take a photo</Button>
                <Button variant="secondary" onClick={() => libraryRef.current?.click()}>
                    Choose a photo
                </Button>
                <Button variant="ghost" onClick={() => setStep({ kind: 'review', parsed: EMPTY, source: 'manual' })}>
                    Type it in
                </Button>
            </div>
            <p className="muted receipt-tip">
                Lay the receipt flat in good light and fill the frame with it. Long receipts read best in two photos.
            </p>
            <div className="dialog__actions">
                <Button variant="ghost" onClick={onCancel}>
                    Cancel
                </Button>
            </div>
        </Stack>
    );
}

interface Row {
    key: number;
    name: string;
    quantity: string | null;
    price: string;
    coupon: string;
    toPantry: boolean;
}

let nextKey = 1;

function ReviewReceipt({
    householdId,
    stores,
    members,
    me,
    pantry,
    parsed,
    source,
    onCancel,
    onSaved,
    stockPantryByDefault = false,
}: ReceiptDialogProps & { parsed: ParsedReceipt; source: 'device' | 'ai' | 'manual'; onCancel: () => void }) {
    const matchedStore = stores.find((s) => s.name === parsed.storeName);
    const [storeId, setStoreId] = useState(matchedStore?.id ?? '');
    const [date, setDate] = useState(parsed.date ?? todayIso());
    const [paidBy, setPaidBy] = useState(me ?? '');
    const [tax, setTax] = useState(parsed.taxCents !== null ? centsToInput(parsed.taxCents) : '');
    const [total, setTotal] = useState(parsed.totalCents !== null ? centsToInput(parsed.totalCents) : '');
    const [rows, setRows] = useState<Row[]>(() =>
        (parsed.items.length ? parsed.items : [{ name: '', quantity: null, priceCents: 0, couponCents: 0 }]).map((i) => ({
            key: nextKey++,
            name: i.name,
            quantity: i.quantity,
            price: i.priceCents ? centsToInput(i.priceCents) : '',
            coupon: i.couponCents ? centsToInput(i.couponCents) : '',
            toPantry: stockPantryByDefault && parsed.items.length > 0,
        })),
    );
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const cents = (text: string) => {
        const v = parseDollars(text);
        return v === null || Number.isNaN(v) ? 0 : v;
    };
    const itemsCents = rows.reduce((sum, r) => sum + cents(r.price) - cents(r.coupon), 0);
    const computed = itemsCents + cents(tax);
    const printed = parseDollars(total);
    const gap = printed !== null && !Number.isNaN(printed) ? printed - computed : null;

    function update(key: number, patch: Partial<Row>) {
        setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
    }

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const items = rows
            .filter((r) => r.name.trim() || r.price.trim())
            .map((r) => ({ name: r.name.trim(), quantity: r.quantity, priceCents: parseDollars(r.price), couponCents: parseDollars(r.coupon) ?? 0 }));
        if (items.length === 0) return setError('Add at least one item.');
        if (items.some((i) => !i.name)) return setError('Every item needs a name.');
        if (items.some((i) => i.priceCents === null || Number.isNaN(i.priceCents) || Number.isNaN(i.couponCents))) {
            return setError('Enter prices like 3.49.');
        }
        const totalCents = printed !== null && !Number.isNaN(printed) ? printed : computed;

        setBusy(true);
        setError(null);
        try {
            const store = stores.find((s) => s.id === storeId);
            await saveReceipt(householdId, {
                storeId: storeId || null,
                storeName: store?.name ?? parsed.storeName,
                purchasedOn: date,
                paidBy: paidBy || null,
                subtotalCents: parsed.subtotalCents,
                taxCents: cents(tax),
                totalCents,
                source,
                items: items.map((i) => ({ name: i.name, quantity: i.quantity, priceCents: i.priceCents as number, couponCents: i.couponCents })),
            });

            // Items ticked for the pantry: topped up if the pantry has them by name, otherwise added
            const forPantry = rows.filter((r) => r.toPantry && r.name.trim());
            for (const r of forPantry) {
                const match = pantry.find((p) => p.name.trim().toLowerCase() === r.name.trim().toLowerCase());
                await stockFromScan(householdId, {
                    barcode: null,
                    name: r.name.trim(),
                    brand: null,
                    amount: 1,
                    unit: match?.unit ?? 'each',
                    location: match?.location ?? 'pantry',
                    storeId: storeId || null,
                    expiresOn: null,
                    imageUrl: null,
                    pantryItemId: match?.id ?? null,
                });
            }

            onSaved(
                `Saved ${items.length} item${items.length === 1 ? '' : 's'} for ${formatCents(totalCents)}` +
                    (forPantry.length ? `, and put ${forPantry.length} in the pantry.` : '.'),
            );
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form className="receipt-review" onSubmit={handleSubmit}>
            <Stack gap="md">
                {source === 'device' && (
                    <p className="muted receipt-tip">Read on your phone. Check each line against the receipt; fix or remove anything that's off.</p>
                )}
                {error && <Alert tone="error">{error}</Alert>}

                <div className="budget-form__grid">
                    <FormField label="Store" htmlFor="receiptStore" hint={!storeId && parsed.storeName ? `Read as "${parsed.storeName}"` : undefined}>
                        <select id="receiptStore" className="input" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                            <option value="">Not one of our stores</option>
                            {stores.map((s) => (
                                <option key={s.id} value={s.id}>
                                    {s.name}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Date" htmlFor="receiptDate">
                        <Input id="receiptDate" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
                    </FormField>
                    <FormField label="Who paid" htmlFor="receiptPaidBy">
                        <select id="receiptPaidBy" className="input" value={paidBy} onChange={(e) => setPaidBy(e.target.value)}>
                            {members.map((m) => (
                                <option key={m.person_id} value={m.person_id}>
                                    {m.person_id === me ? 'You' : m.display_name}
                                </option>
                            ))}
                        </select>
                    </FormField>
                </div>

                <div className="receipt-items" role="group" aria-label="Items">
                    <div className="receipt-items__head" aria-hidden="true">
                        <span>Item</span>
                        <span>Price</span>
                        <span>Coupon</span>
                        <span>Pantry</span>
                        <span />
                    </div>
                    {rows.map((r, index) => (
                        <div key={r.key} className="receipt-row">
                            <Input aria-label={`Item ${index + 1} name`} maxLength={120} value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} />
                            <Input aria-label={`Item ${index + 1} price`} inputMode="decimal" placeholder="Price" value={r.price} onChange={(e) => update(r.key, { price: e.target.value })} />
                            <Input aria-label={`Item ${index + 1} coupon`} inputMode="decimal" placeholder="Coupon" value={r.coupon} onChange={(e) => update(r.key, { coupon: e.target.value })} />
                            <label className="receipt-row__pantry">
                                <input type="checkbox" checked={r.toPantry} onChange={(e) => update(r.key, { toPantry: e.target.checked })} />
                                <span className="sr-only">Put item {index + 1} in the pantry</span>
                            </label>
                            <IconButton label={`Remove item ${index + 1}`} icon={<CloseIcon />} size="sm" onClick={() => setRows((prev) => prev.filter((x) => x.key !== r.key))} />
                            {r.quantity && <span className="muted receipt-row__qty">{r.quantity}</span>}
                        </div>
                    ))}
                    <button
                        type="button"
                        className="text-button receipt-items__add"
                        onClick={() => setRows((prev) => [...prev, { key: nextKey++, name: '', quantity: null, price: '', coupon: '', toPantry: false }])}
                    >
                        Add a line
                    </button>
                </div>

                <div className="budget-form__grid">
                    <FormField label="Tax" htmlFor="receiptTax">
                        <Input id="receiptTax" inputMode="decimal" placeholder="0.00" value={tax} onChange={(e) => setTax(e.target.value)} />
                    </FormField>
                    <FormField label="Total on the receipt" htmlFor="receiptTotal">
                        <Input id="receiptTotal" inputMode="decimal" placeholder={centsToInput(computed)} value={total} onChange={(e) => setTotal(e.target.value)} />
                    </FormField>
                </div>

                <p className={cn('receipt-check', gap !== null && gap !== 0 && 'receipt-check--off')} aria-live="polite">
                    Items after coupons, plus tax: {formatCents(computed)}
                    {gap === 0 && ' · matches the total'}
                    {gap !== null && gap !== 0 && ` · ${formatCents(Math.abs(gap))} ${gap > 0 ? 'short of' : 'over'} the total. Check for a missed or misread line.`}
                </p>

                <div className="dialog__actions">
                    <Button variant="ghost" disabled={busy} onClick={onCancel}>
                        Cancel
                    </Button>
                    <Button type="submit" loading={busy}>
                        Save receipt
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
