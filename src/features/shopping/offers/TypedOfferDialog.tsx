import * as Dialog from '@radix-ui/react-dialog';
import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Select } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { localDay } from '../../../lib/dates';
import { parseDollars } from '../../../lib/money';
import type { Store } from '../shoppingApi';
import { storeChoices } from '../stores/storeMath';
import { refreshOffers, saveTypedOffers } from './offersApi';

interface TypedOfferDialogProps {
    householdId: string;
    stores: Store[];
    onSaved: (message: string) => void;
}

/** "Type in a deal": one deal seen in a store or an ad, saved through the server's manual adapter. */
export function TypedOfferDialog({ householdId, stores, onSaved }: TypedOfferDialogProps) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button variant="secondary">Type in a deal</Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog">
                    <Dialog.Title className="dialog__title">Type in a deal</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        A sale you saw in a store or an ad. It's kept for your household, and its price joins the item's
                        history.
                    </Dialog.Description>
                    {open && (
                        <TypedOfferForm
                            householdId={householdId}
                            stores={stores}
                            onCancel={() => setOpen(false)}
                            onSaved={(message) => {
                                setOpen(false);
                                onSaved(message);
                            }}
                        />
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function TypedOfferForm({
    householdId,
    stores,
    onCancel,
    onSaved,
}: TypedOfferDialogProps & { onCancel: () => void }) {
    const choices = storeChoices(stores, '');
    const [storeId, setStoreId] = useState(choices[0]?.id ?? '');
    const [storeName, setStoreName] = useState('');
    const [product, setProduct] = useState('');
    const [price, setPrice] = useState('');
    const [unit, setUnit] = useState('each');
    const [startsOn, setStartsOn] = useState(localDay());
    const [endsOn, setEndsOn] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // Said under the field it is about, rather than in one banner above the form
    const [priceError, setPriceError] = useState<string | null>(null);
    const [storeError, setStoreError] = useState<string | null>(null);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const cents = parseDollars(price);
        if (cents === null || cents <= 0) {
            setPriceError('Enter the sale price, like 2.99.');
            return;
        }
        if (!storeId && !storeName.trim()) {
            setStoreError('Say which store the deal is at.');
            return;
        }
        setPriceError(null);
        setStoreError(null);
        setBusy(true);
        setError(null);
        try {
            await saveTypedOffers(householdId, storeId || null, storeId ? null : storeName.trim(), [
                { product: product.trim(), priceCents: cents, unit: unit.trim() || 'each', startsOn: startsOn || null, endsOn: endsOn || null },
            ]);
            await refreshOffers(householdId);
            onSaved(`${product.trim()} saved.`);
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form className="stack" onSubmit={handleSubmit}>
            {error && <Alert tone="error">{error}</Alert>}
            <FormField label="Store" htmlFor="offerStore">
                <Select id="offerStore" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                    {choices.map((store) => (
                        <option key={store.id} value={store.id}>
                            {store.name}
                        </option>
                    ))}
                    <option value="">Another store…</option>
                </Select>
            </FormField>
            {!storeId && (
                <FormField label="Store name" htmlFor="offerStoreName" error={storeError ?? undefined}>
                    <Input
                        id="offerStoreName"
                        required
                        maxLength={200}
                        value={storeName}
                        onChange={(e) => {
                            setStoreName(e.target.value);
                            setStoreError(null);
                        }}
                    />
                </FormField>
            )}
            <FormField label="Product" htmlFor="offerProduct">
                <Input
                    id="offerProduct"
                    required
                    maxLength={200}
                    placeholder="Strawberries"
                    value={product}
                    onChange={(e) => setProduct(e.target.value)}
                />
            </FormField>
            <div className="offer-form__pair">
                <FormField label="Sale price" htmlFor="offerPrice" error={priceError ?? undefined}>
                    <Input
                        id="offerPrice"
                        required
                        inputMode="decimal"
                        placeholder="2.99"
                        value={price}
                        onChange={(e) => {
                            setPrice(e.target.value);
                            setPriceError(null);
                        }}
                    />
                </FormField>
                <FormField label="Per" htmlFor="offerUnit">
                    <Input id="offerUnit" maxLength={40} value={unit} onChange={(e) => setUnit(e.target.value)} />
                </FormField>
            </div>
            <div className="offer-form__pair">
                <FormField label="Starts" htmlFor="offerStarts">
                    <Input id="offerStarts" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
                </FormField>
                <FormField label="Ends" htmlFor="offerEnds" hint="Left empty, it runs a week.">
                    <Input id="offerEnds" type="date" min={startsOn || undefined} value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
                </FormField>
            </div>
            <div className="row">
                <Button type="submit" loading={busy}>
                    Save the deal
                </Button>
                <Button type="button" variant="ghost" onClick={onCancel}>
                    Cancel
                </Button>
            </div>
        </form>
    );
}

