import * as Dialog from '@radix-ui/react-dialog';
import { useRef, useState, type FormEvent } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { addDays, localDay } from '../../../lib/dates';
import { centsToInput, parseDollars } from '../money';
import { READERS } from '../receipts/readers';
import type { Store } from '../shoppingApi';
import { storeChoices } from '../stores/storeMath';
import { removeFlyerPhoto, uploadFlyerPhoto } from './flyerUpload';
import { refreshOffers, saveFlyerOffers } from './offersApi';
import { parseFlyer, type FlyerLine } from './parseFlyer';

interface FlyerDialogProps {
    householdId: string;
    stores: Store[];
    onSaved: (message: string) => void;
}

/**
 * "Read a flyer": a photo of a store's flyer is read on the phone (the same free
 * reader as receipts), the person ticks and fixes the prices, and only those are
 * sent to the server's flyer adapter. The photo itself never leaves the phone.
 */
export function FlyerDialog(props: FlyerDialogProps) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button>Read a flyer</Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog flyer-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Read a flyer</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Take a photo of a page and check the prices read from it. It is read on this device; the photo
                        is kept in your household's own private folder, and only the prices you tick are saved as deals.
                    </Dialog.Description>
                    {open && (
                        <FlyerFlow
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

interface EditableLine {
    key: number;
    ticked: boolean;
    product: string;
    price: string;
    unit: string;
}

type Step =
    | { kind: 'choose'; error: string | null }
    | { kind: 'reading'; share: number; stage: string }
    | { kind: 'review'; lines: EditableLine[]; linesRead: number; file: File | null };

let nextKey = 1;

function editable(line: FlyerLine): EditableLine {
    return { key: nextKey++, ticked: true, product: line.product, price: centsToInput(line.priceCents), unit: line.unit };
}

function FlyerFlow({ householdId, stores, onCancel, onSaved }: FlyerDialogProps & { onCancel: () => void }) {
    const [step, setStep] = useState<Step>({ kind: 'choose', error: null });
    const cameraRef = useRef<HTMLInputElement>(null);
    const libraryRef = useRef<HTMLInputElement>(null);

    async function read(file: File | undefined) {
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            setStep({ kind: 'choose', error: 'Choose a photo of the flyer.' });
            return;
        }
        setStep({ kind: 'reading', share: 0, stage: 'Getting the reader ready' });
        try {
            const text = await READERS[0].read(
                file,
                (share, stage) => setStep({ kind: 'reading', share, stage }),
                'the flyer',
            );
            const parsed = parseFlyer(text);
            // The photo stays in hand until the prices are saved, when it is put
            // in the household's own folder (nothing outside Veldrune reads it)
            setStep({ kind: 'review', lines: parsed.lines.map(editable), linesRead: parsed.linesRead, file });
        } catch (err) {
            setStep({ kind: 'choose', error: getErrorMessage(err) });
        }
    }

    if (step.kind === 'reading') {
        return (
            <div className="receipt-reading">
                <p role="status">{step.stage}…</p>
                <progress max={1} value={step.share} aria-label="Reading the flyer" />
            </div>
        );
    }

    if (step.kind === 'review') {
        return (
            <FlyerReview
                householdId={householdId}
                stores={stores}
                initial={step.lines}
                linesRead={step.linesRead}
                file={step.file}
                onCancel={onCancel}
                onSaved={onSaved}
            />
        );
    }

    return (
        <div className="stack">
            {step.error && <Alert tone="error">{step.error}</Alert>}
            <input
                ref={cameraRef}
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                onChange={(e) => void read(e.target.files?.[0])}
            />
            <input ref={libraryRef} type="file" accept="image/*" hidden onChange={(e) => void read(e.target.files?.[0])} />
            <div className="row">
                <Button onClick={() => cameraRef.current?.click()}>Take a photo</Button>
                <Button variant="secondary" onClick={() => libraryRef.current?.click()}>
                    Choose a photo
                </Button>
                <Button variant="ghost" onClick={() => setStep({ kind: 'review', lines: [], linesRead: 0, file: null })}>
                    Type them in
                </Button>
            </div>
            <p className="muted">One page at a time reads best: flat, in good light, the prices in focus.</p>
        </div>
    );
}

function FlyerReview({
    householdId,
    stores,
    initial,
    linesRead,
    file,
    onCancel,
    onSaved,
}: {
    householdId: string;
    stores: Store[];
    initial: EditableLine[];
    linesRead: number;
    /** The photo being read, kept so the household can look at what it came from. */
    file: File | null;
    onCancel: () => void;
    onSaved: (message: string) => void;
}) {
    const choices = storeChoices(stores, '');
    const today = localDay();
    const [lines, setLines] = useState<EditableLine[]>(
        initial.length > 0 ? initial : [{ key: nextKey++, ticked: true, product: '', price: '', unit: 'each' }],
    );
    const [storeId, setStoreId] = useState(choices[0]?.id ?? '');
    const [storeName, setStoreName] = useState('');
    const [validFrom, setValidFrom] = useState(today);
    const [validTo, setValidTo] = useState(addDays(today, 6));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const ticked = lines.filter((l) => l.ticked);

    function change(key: number, patch: Partial<EditableLine>) {
        setLines((all) => all.map((l) => (l.key === key ? { ...l, ...patch } : l)));
    }

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const ready: FlyerLine[] = [];
        for (const line of ticked) {
            const cents = parseDollars(line.price);
            if (!line.product.trim() || cents === null || cents <= 0) {
                setError(`Give "${line.product.trim() || 'each ticked line'}" a product and a price, or untick it.`);
                return;
            }
            ready.push({ product: line.product.trim(), priceCents: cents, unit: line.unit.trim() || 'each' });
        }
        if (ready.length === 0) {
            setError('Tick at least one price to save.');
            return;
        }
        setBusy(true);
        setError(null);
        let storagePath: string | null = null;
        let saved: number;
        try {
            // The photo goes in first, so the flyer is saved with the picture it
            // came from; if the save fails, the photo goes again with it
            if (file) storagePath = await uploadFlyerPhoto(householdId, file);
            const answer = await saveFlyerOffers({
                householdId,
                storeId: storeId || null,
                storeName: storeId ? null : storeName.trim(),
                validFrom: validFrom || null,
                validTo: validTo || null,
                linesRead: Math.max(linesRead, lines.length),
                storagePath,
                lines: ready,
            });
            saved = answer.saved;
        } catch (err) {
            if (storagePath) await removeFlyerPhoto(storagePath).catch(() => undefined);
            setError(getErrorMessage(err));
            setBusy(false);
            return;
        }
        await refreshOffers(householdId);
        onSaved(saved === 1 ? '1 price saved from the flyer.' : `${saved} prices saved from the flyer.`);
    }

    return (
        <form className="stack" onSubmit={handleSubmit}>
            {error && <Alert tone="error">{error}</Alert>}
            <p className="muted" role="status">
                {initial.length > 0
                    ? `${initial.length} ${initial.length === 1 ? 'price' : 'prices'} read. Untick anything that's wrong, or fix it.`
                    : linesRead > 0
                      ? 'No prices could be read from that photo. Type them in below, or try a closer photo.'
                      : 'Type each price from the flyer.'}
            </p>
            <div className="offer-form__pair">
                <FormField label="Store" htmlFor="flyerStore">
                    <select id="flyerStore" className="input" value={storeId} onChange={(e) => setStoreId(e.target.value)}>
                        {choices.map((store) => (
                            <option key={store.id} value={store.id}>
                                {store.name}
                            </option>
                        ))}
                        <option value="">Another store…</option>
                    </select>
                </FormField>
                {!storeId && (
                    <FormField label="Store name" htmlFor="flyerStoreName">
                        <Input id="flyerStoreName" required maxLength={200} value={storeName} onChange={(e) => setStoreName(e.target.value)} />
                    </FormField>
                )}
            </div>
            <div className="offer-form__pair">
                <FormField label="Good from" htmlFor="flyerFrom">
                    <Input id="flyerFrom" type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} />
                </FormField>
                <FormField label="Until" htmlFor="flyerTo">
                    <Input id="flyerTo" type="date" min={validFrom || undefined} value={validTo} onChange={(e) => setValidTo(e.target.value)} />
                </FormField>
            </div>

            <fieldset className="flyer-lines">
                <legend className="flyer-lines__legend">Prices from the flyer</legend>
                <ul className="list-reset">
                    {lines.map((line, index) => (
                        <li key={line.key} className="flyer-line">
                            <input
                                type="checkbox"
                                checked={line.ticked}
                                aria-label={`Save line ${index + 1}${line.product ? `, ${line.product}` : ''}`}
                                onChange={(e) => change(line.key, { ticked: e.target.checked })}
                            />
                            <Input
                                aria-label={`Product, line ${index + 1}`}
                                maxLength={200}
                                value={line.product}
                                onChange={(e) => change(line.key, { product: e.target.value })}
                            />
                            <Input
                                className="flyer-line__price"
                                aria-label={`Price, line ${index + 1}`}
                                inputMode="decimal"
                                value={line.price}
                                onChange={(e) => change(line.key, { price: e.target.value })}
                            />
                            <Input
                                className="flyer-line__unit"
                                aria-label={`Per, line ${index + 1}`}
                                maxLength={40}
                                value={line.unit}
                                onChange={(e) => change(line.key, { unit: e.target.value })}
                            />
                        </li>
                    ))}
                </ul>
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setLines((all) => [...all, { key: nextKey++, ticked: true, product: '', price: '', unit: 'each' }])}
                >
                    Add a line
                </Button>
            </fieldset>

            <div className="row">
                <Button type="submit" loading={busy} disabled={ticked.length === 0}>
                    {ticked.length === 1 ? 'Save 1 price' : `Save ${ticked.length} prices`}
                </Button>
                <Button type="button" variant="ghost" onClick={onCancel}>
                    Cancel
                </Button>
            </div>
        </form>
    );
}
