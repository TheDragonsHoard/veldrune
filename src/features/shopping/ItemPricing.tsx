import * as Popover from '@radix-ui/react-popover';
import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Select } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { formatMonthDay } from '../../lib/dates';
import {
    centsToInput,
    couponExpired,
    formatCents,
    parseDollars,
} from '../../lib/money';
import { priceButtonId } from './offers/offerMath';
import { setItemPricing, type ShoppingItem, type Store } from './shoppingApi';
import { storeChoices } from './stores/storeMath';

// ---------- The price button and its editor ----------

interface PriceButtonProps {
    item: ShoppingItem;
    /** The household's stores, to file the item under one. */
    stores: Store[];
    /** Called after a save, to reload the list. */
    onSaved: () => Promise<void>;
    /** Opens the item's price history; the editor offers it when given. */
    onHistory?: () => void;
}

/** Shows the item's price ("$3.49", or "≈ $3.49" for an estimate) and opens the editor. */
export function PriceButton({ item, stores, onSaved, onHistory }: PriceButtonProps) {
    const [open, setOpen] = useState(false);
    const estimate = item.price_cents !== null && item.price_is_estimate;

    let label = 'Add price';
    if (item.price_cents !== null) label = `${estimate ? '≈ ' : ''}${formatCents(item.price_cents)}`;

    return (
        <Popover.Root open={open} onOpenChange={setOpen}>
            <Popover.Trigger
                id={priceButtonId(item.id)}
                className={cn(
                    'price-button',
                    item.price_cents === null && 'price-button--empty',
                    estimate && 'price-button--estimate',
                )}
                aria-label={
                    item.price_cents === null
                        ? `Add price for ${item.name}`
                        : `${estimate ? 'Estimated price' : 'Price'} for ${item.name}: ${formatCents(item.price_cents)}. Change it`
                }
            >
                {label}
            </Popover.Trigger>
            <Popover.Portal>
                <Popover.Content
                    className="price-panel popover"
                    aria-label={`Price, store and coupon for ${item.name}`}
                    align="end"
                    sideOffset={6}
                    collisionPadding={12}
                >
                    <PriceEditor
                        item={item}
                        stores={stores}
                        onDone={async (saved) => {
                            setOpen(false);
                            if (saved) await onSaved();
                        }}
                        onHistory={
                            onHistory
                                ? () => {
                                      setOpen(false);
                                      onHistory();
                                  }
                                : undefined
                        }
                    />
                </Popover.Content>
            </Popover.Portal>
        </Popover.Root>
    );
}

interface PriceEditorProps {
    item: ShoppingItem;
    stores: Store[];
    onDone: (saved: boolean) => Promise<void>;
    onHistory?: () => void;
}

function PriceEditor({ item, stores, onDone, onHistory }: PriceEditorProps) {
    const [storeId, setStoreId] = useState(item.store_id ?? '');
    const [price, setPrice] = useState(centsToInput(item.price_cents));
    const [couponAmount, setCouponAmount] = useState(centsToInput(item.coupon_cents));
    const [couponNote, setCouponNote] = useState(item.coupon_note ?? '');
    const [couponExpires, setCouponExpires] = useState(item.coupon_expires_on ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const id = (field: string) => `price-${item.id}-${field}`;

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const priceCents = parseDollars(price);
        const couponCents = parseDollars(couponAmount);
        if (Number.isNaN(priceCents) || Number.isNaN(couponCents)) {
            setError('Enter amounts like 3.49.');
            return;
        }

        const hasCoupon = couponCents !== null || couponNote.trim() !== '';
        setBusy(true);
        setError(null);
        try {
            await setItemPricing(item.id, {
                priceCents,
                couponCents: hasCoupon ? couponCents : null,
                couponNote: couponNote.trim() || null,
                couponExpiresOn: hasCoupon && couponExpires ? couponExpires : null,
            }, storeId || null);
            await onDone(true);
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form className="price-editor" onSubmit={handleSubmit}>
            {item.price_is_estimate && item.price_cents !== null && (
                <p className="muted price-editor__note">
                    Estimated from what you paid before. Save to keep it, or change it.
                </p>
            )}
            {error && <Alert tone="error">{error}</Alert>}

            <FormField label="Store" htmlFor={id('store')}>
                <Select
                    id={id('store')}
                    value={storeId}
                    onChange={(e) => setStoreId(e.target.value)}
                >
                    <option value="">No store</option>
                    {storeChoices(stores, storeId).map((store) => (
                        <option key={store.id} value={store.id}>{store.name}</option>
                    ))}
                </Select>
            </FormField>

            <FormField label="Price" htmlFor={id('price')} hint={item.quantity ? `For ${item.quantity}` : undefined}>
                <Input
                    id={id('price')}
                    inputMode="decimal"
                    placeholder="3.49"
                    autoComplete="off"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                />
            </FormField>

            {/* The heading is drawn in capitals, so it is decoration here: the group
                carries the name as written and the heading is kept for the eye only */}
            <div className="price-editor__coupon" role="group" aria-label="Coupon">
                <p className="price-editor__heading" id={id('coupon-heading')} aria-hidden="true">
                    Coupon
                </p>
                <FormField label="Saves" htmlFor={id('coupon')}>
                    <Input
                        id={id('coupon')}
                        inputMode="decimal"
                        placeholder="1.00"
                        autoComplete="off"
                        value={couponAmount}
                        onChange={(e) => setCouponAmount(e.target.value)}
                    />
                </FormField>
                <FormField label="Good until" htmlFor={id('expires')}>
                    <Input
                        id={id('expires')}
                        type="date"
                        value={couponExpires}
                        onChange={(e) => setCouponExpires(e.target.value)}
                    />
                </FormField>
                <div className="price-editor__wide">
                    <FormField label="Note" htmlFor={id('note')}>
                        <Input
                            id={id('note')}
                            maxLength={120}
                            placeholder="Digital coupon, buy 2"
                            value={couponNote}
                            onChange={(e) => setCouponNote(e.target.value)}
                        />
                    </FormField>
                </div>
            </div>

            <div className="row">
                <Button type="submit" size="sm" loading={busy}>
                    Save
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => void onDone(false)}>
                    Cancel
                </Button>
                {onHistory && (
                    <Button type="button" variant="ghost" size="sm" onClick={onHistory}>
                        Price history
                    </Button>
                )}
            </div>
        </form>
    );
}

// ---------- The coupon line under an item ----------

export function CouponLine({ item }: { item: ShoppingItem }) {
    if (item.coupon_cents === null && !item.coupon_note) return null;
    const expired = couponExpired(item);

    const parts = [
        item.coupon_note,
        item.coupon_cents !== null ? `saves ${formatCents(item.coupon_cents)}` : null,
        item.coupon_expires_on
            ? expired
                ? `expired ${formatMonthDay(item.coupon_expires_on)}`
                : `until ${formatMonthDay(item.coupon_expires_on)}`
            : null,
    ].filter(Boolean);

    return (
        <span className={cn('coupon-line', expired && 'coupon-line--expired')}>
            Coupon: {parts.join(' · ')}
        </span>
    );
}
