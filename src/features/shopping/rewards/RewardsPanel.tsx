import * as Dialog from '@radix-ui/react-dialog';
import { useState, type FormEvent, type ReactNode } from 'react';
import {
    Alert,
    Button,
    DialogCloseButton,
    FormField,
    Input,
    Row,
    RowList,
    Spinner,
    Stack,
    Stat,
    StatStrip,
    useConfirm,
} from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { BarcodeScanner } from '../../kitchen/scan/BarcodeScanner';
import type { Store } from '../shoppingApi';
import { CardBarcode } from './CardBarcode';
import { deleteRewardCard, saveRewardCard, setCardShared, useRewardCards, type RewardCard } from './rewardsApi';
import { cardCode, expiryText, pointsText, sortCards } from './rewardsCards';
import { localDay } from '../../../lib/dates';
import { storeChoices } from '../stores/storeMath';

interface RewardsPanelProps {
    householdId: string;
    stores: Store[];
}

/**
 * Shopping > Rewards (owner, Dec 2, 2026): each person's store rewards cards,
 * private unless they share one with the household. At the checkout a card
 * opens full screen with its barcode for the cashier to scan. Nothing is
 * looked up anywhere; points and expiry dates are whatever the person enters.
 */
export function RewardsPanel({ householdId, stores }: RewardsPanelProps) {
    const { cards, me, nameOf, loading, error, refresh } = useRewardCards(householdId);
    const [notice, setNotice] = useState<string | null>(null);
    const sorted = sortCards(cards, me);
    const mine = sorted.filter((c) => c.owner_id === me);
    const shared = sorted.filter((c) => c.owner_id !== me);

    return (
        /* A section of the Shopping page, which already carries the h1 */
        <section className="section shopping-tab" aria-labelledby="rewards-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="rewards-title">
                        Rewards cards
                    </h2>
                    <p className="muted">
                        Keep your store cards here and show the barcode at the till. Your cards are just yours
                        unless you share one with the household.
                    </p>
                </div>
                <CardFormDialog
                    householdId={householdId}
                    stores={stores}
                    onSaved={async (text) => {
                        setNotice(text);
                        await refresh();
                    }}
                />
            </div>
            {notice && <Alert tone="success">{notice}</Alert>}
            {error && <Alert tone="error">{error}</Alert>}

            {loading ? (
                <div className="center">
                    <Spinner />
                </div>
            ) : cards.length === 0 ? (
                <p className="empty-line">
                    No cards yet. Add one by scanning the barcode on the back of the card, or typing its number.
                </p>
            ) : (
                <>
                    <StatStrip>
                        <Stat label="Cards" value={cards.length} hint={cards.length === 1 ? 'card' : 'cards'} />
                        <Stat
                            label="Shared"
                            value={shared.length}
                            hint={shared.length === 1 ? 'with the household' : 'with the household'}
                        />
                    </StatStrip>

                    {mine.length > 0 && (
                        <section className="section" aria-labelledby="rewards-mine">
                            <div className="section-head">
                                <h2 className="section-head__title" id="rewards-mine">
                                    Your cards
                                </h2>
                                <span className="section-head__figure">{mine.length}</span>
                            </div>
                            <RowList label="Your cards">
                                {mine.map((card) => (
                                    <RewardRow
                                        key={card.id}
                                        card={card}
                                        householdId={householdId}
                                        stores={stores}
                                        ownerName={null}
                                        onChanged={refresh}
                                    />
                                ))}
                            </RowList>
                        </section>
                    )}

                    {shared.length > 0 && (
                        <section className="section" aria-labelledby="rewards-shared">
                            <div className="section-head">
                                <h2 className="section-head__title" id="rewards-shared">
                                    Shared with the household
                                </h2>
                                <span className="section-head__figure">{shared.length}</span>
                            </div>
                            <RowList label="Cards shared with the household">
                                {shared.map((card) => (
                                    <RewardRow
                                        key={card.id}
                                        card={card}
                                        householdId={householdId}
                                        stores={stores}
                                        ownerName={nameOf(card.owner_id)}
                                        onChanged={refresh}
                                    />
                                ))}
                            </RowList>
                        </section>
                    )}
                </>
            )}
        </section>
    );
}

interface RewardRowProps {
    card: RewardCard;
    householdId: string;
    stores: Store[];
    /** Whose card it is, for cards shared by someone else; null for your own. */
    ownerName: string | null;
    onChanged: () => Promise<void>;
}

/** One card as a ruled line: its number, what it is worth, and the till button. */
function RewardRow({ card, householdId, stores, ownerName, onChanged }: RewardRowProps) {
    const confirm = useConfirm();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const isMine = ownerName === null;
    const store = stores.find((s) => s.id === card.store_id);
    const points = pointsText(card);
    const expiry = expiryText(card.expires_on, localDay());

    async function run(action: () => Promise<void>) {
        setBusy(true);
        setError(null);
        try {
            await action();
            await onChanged();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function handleDelete() {
        if (!(await confirm(`Remove your ${card.program_name} card? It comes off Veldrune only; the card itself still works.`))) return;
        await run(() => deleteRewardCard(card.id));
    }

    const meta: ReactNode[] = [];
    if (ownerName) meta.push(`${ownerName}'s card`);
    if (store && store.name !== card.program_name) meta.push(store.name);
    if (card.member_number) meta.push(<span className="reward-number">{card.member_number}</span>);
    if (expiry) meta.push(<span className={expiry.soon ? 'reward-soon' : undefined}>{expiry.text}</span>);
    if (card.notes) meta.push(card.notes);
    if (isMine) meta.push(card.shared ? 'Shared with the household' : 'Just you');
    if (error) meta.push(<span className="field__error">{error}</span>);

    return (
        <Row
            title={card.program_name}
            meta={meta.map((part, index) => (
                <span key={index}>
                    {index > 0 && ' · '}
                    {part}
                </span>
            ))}
            figure={points || undefined}
            actions={
                <>
                    <CheckoutDialog card={card} storeName={store?.name ?? null} />
                    {isMine && (
                        <>
                            <CardFormDialog householdId={householdId} stores={stores} card={card} onSaved={onChanged} />
                            <Button
                                size="sm"
                                variant="ghost"
                                aria-pressed={card.shared}
                                aria-label={`${card.program_name} card: ${card.shared ? 'Shared, press to stop sharing' : 'Share with the household'}`}
                                disabled={busy}
                                onClick={() => void run(() => setCardShared(card.id, !card.shared))}
                            >
                                {card.shared ? 'Shared' : 'Share'}
                            </Button>
                            <Button variant="ghost" size="sm" disabled={busy} onClick={() => void handleDelete()}>
                                Remove
                            </Button>
                        </>
                    )}
                </>
            }
        />
    );
}

/** The card full screen: big barcode, number and balance, for the cashier to scan. */
function CheckoutDialog({ card, storeName }: { card: RewardCard; storeName: string | null }) {
    const code = cardCode(card);
    const points = pointsText(card);

    return (
        <Dialog.Root>
            <Dialog.Trigger asChild>
                <Button size="sm">Show at checkout</Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog checkout-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">{card.program_name}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        {storeName && storeName !== card.program_name ? `${storeName}. ` : ''}
                        Turn your screen brightness up if the scanner struggles.
                    </Dialog.Description>
                    <div className="checkout-card">
                        {code ? <CardBarcode code={code} large /> : null}
                        <p className="checkout-card__number">{card.member_number || card.barcode_value}</p>
                    </div>
                    {points && <p className="checkout-card__points">{points}</p>}
                    <div className="dialog__actions">
                        <Dialog.Close asChild>
                            <Button variant="secondary">Done</Button>
                        </Dialog.Close>
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

interface CardFormDialogProps {
    householdId: string;
    stores: Store[];
    /** The card to change; adds a new one when left out. */
    card?: RewardCard;
    onSaved: (message: string) => Promise<void> | void;
}

function CardFormDialog({ householdId, stores, card, onSaved }: CardFormDialogProps) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                {card ? (
                    <Button variant="ghost" size="sm">
                        Edit
                    </Button>
                ) : (
                    <Button>Add a card</Button>
                )}
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">{card ? `Edit ${card.program_name}` : 'Add a rewards card'}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Scan the barcode on the card or type its number. Nothing is sent to the store.
                    </Dialog.Description>
                    {open && (
                        <CardForm
                            householdId={householdId}
                            stores={stores}
                            card={card}
                            onDone={async (message) => {
                                setOpen(false);
                                await onSaved(message);
                            }}
                            onCancel={() => setOpen(false)}
                        />
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

interface CardFormProps {
    householdId: string;
    stores: Store[];
    card?: RewardCard;
    onDone: (message: string) => Promise<void>;
    onCancel: () => void;
}

function CardForm({ householdId, stores, card, onDone, onCancel }: CardFormProps) {
    const [programName, setProgramName] = useState(card?.program_name ?? '');
    const [storeId, setStoreId] = useState(card?.store_id ?? '');
    const [memberNumber, setMemberNumber] = useState(card?.member_number ?? '');
    const [barcode, setBarcode] = useState<{ value: string; format: string | null } | null>(
        card?.barcode_value ? { value: card.barcode_value, format: card.barcode_format } : null,
    );
    const [points, setPoints] = useState(card?.points != null ? String(card.points) : '');
    const [pointsLabel, setPointsLabel] = useState(card?.points_label ?? '');
    const [expiresOn, setExpiresOn] = useState(card?.expires_on ?? '');
    const [notes, setNotes] = useState(card?.notes ?? '');
    const [shared, setShared] = useState(card?.shared ?? false);
    const [scanning, setScanning] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function handleScanned(value: string, format?: string) {
        setScanning(false);
        setBarcode({ value, format: format ?? null });
        // Most cards print the barcode's number under it
        if (!memberNumber.trim()) setMemberNumber(value);
    }

    function handleStore(id: string) {
        setStoreId(id);
        const name = stores.find((s) => s.id === id)?.name;
        if (name && !programName.trim()) setProgramName(name);
    }

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!programName.trim()) {
            setError('Give the card a name, like the store or program.');
            return;
        }
        if (!memberNumber.trim() && !barcode) {
            setError('Scan the barcode or type the card number.');
            return;
        }
        const pointsValue = points.trim() === '' ? null : Number(points);
        if (pointsValue !== null && (!Number.isFinite(pointsValue) || pointsValue < 0)) {
            setError('Points should be a number, 0 or more.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            // A typed number that no longer matches the scan replaces it
            const typed = memberNumber.trim().replace(/[\s-]+/g, '');
            const keepScan = barcode && (!typed || typed === barcode.value.replace(/[\s-]+/g, ''));
            await saveRewardCard(
                householdId,
                {
                    programName,
                    storeId: storeId || null,
                    memberNumber: memberNumber || null,
                    barcodeValue: keepScan ? barcode.value : null,
                    barcodeFormat: keepScan ? barcode.format : null,
                    points: pointsValue,
                    pointsLabel: pointsLabel || null,
                    expiresOn: expiresOn || null,
                    notes: notes || null,
                    shared,
                },
                card?.id,
            );
            await onDone(card ? `Saved ${programName.trim()}.` : `Added ${programName.trim()}.`);
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form onSubmit={(e) => void handleSubmit(e)}>
            <Stack gap="md">
                {scanning ? (
                    <Stack gap="sm">
                        <BarcodeScanner kind="card" onCode={handleScanned} />
                        <div className="row">
                            <Button type="button" variant="secondary" onClick={() => setScanning(false)}>
                                Stop scanning
                            </Button>
                        </div>
                    </Stack>
                ) : (
                    <div className="reward-form__scan">
                        <Button type="button" variant="secondary" onClick={() => setScanning(true)}>
                            {barcode ? 'Scan again' : 'Scan the card'}
                        </Button>
                        {barcode && <span className="muted">Barcode saved: {barcode.value}</span>}
                    </div>
                )}

                <div className="chore-form__grid">
                    <FormField label="Store" htmlFor="rewardStore" hint="Optional">
                        <select id="rewardStore" className="input" value={storeId} onChange={(e) => handleStore(e.target.value)}>
                            <option value="">None</option>
                            {storeChoices(stores, storeId).map((s) => (
                                <option key={s.id} value={s.id}>
                                    {s.name}
                                </option>
                            ))}
                        </select>
                    </FormField>
                    <FormField label="Card name" htmlFor="rewardName">
                        <Input
                            id="rewardName"
                            value={programName}
                            maxLength={60}
                            placeholder="Kroger Plus"
                            onChange={(e) => setProgramName(e.target.value)}
                        />
                    </FormField>
                </div>

                <FormField label="Card number" htmlFor="rewardNumber" hint="As printed on the card">
                    <Input
                        id="rewardNumber"
                        value={memberNumber}
                        maxLength={60}
                        autoComplete="off"
                        onChange={(e) => setMemberNumber(e.target.value)}
                    />
                </FormField>

                <div className="chore-form__grid">
                    <FormField label="Points or balance" htmlFor="rewardPoints" hint="Optional">
                        <Input
                            id="rewardPoints"
                            type="number"
                            min={0}
                            step="any"
                            inputMode="decimal"
                            value={points}
                            onChange={(e) => setPoints(e.target.value)}
                        />
                    </FormField>
                    <FormField label="Called" htmlFor="rewardPointsLabel" hint="points, fuel points, dollars…">
                        <Input
                            id="rewardPointsLabel"
                            value={pointsLabel}
                            maxLength={30}
                            placeholder="points"
                            onChange={(e) => setPointsLabel(e.target.value)}
                        />
                    </FormField>
                    <FormField label="Expires" htmlFor="rewardExpires" hint="Optional">
                        <Input id="rewardExpires" type="date" value={expiresOn} onChange={(e) => setExpiresOn(e.target.value)} />
                    </FormField>
                </div>

                <FormField label="Notes" htmlFor="rewardNotes" hint="Optional, like the phone number to give at the till">
                    <Input id="rewardNotes" value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} />
                </FormField>

                <label className="share-option">
                    <input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} />
                    <span>Share with the household. Otherwise only you can see this card.</span>
                </label>

                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Button type="button" variant="secondary" onClick={onCancel}>
                        Cancel
                    </Button>
                    <Button type="submit" loading={busy}>
                        {card ? 'Save card' : 'Add card'}
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
