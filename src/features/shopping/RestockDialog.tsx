import * as Dialog from '@radix-ui/react-dialog';
import { useCallback, useState } from 'react';
import { Alert, Button, DialogCloseButton, Spinner } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { useAsyncData } from '../../lib/useAsyncData';
import { planRestock, restockFromShopping, type RestockEntry, type RestockSuggestion } from './restockApi';

type Location = 'pantry' | 'fridge' | 'freezer';

const amountFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

interface RestockDialogProps {
    householdId: string;
    /** Checked-off items not yet put away; the button shows this count. */
    waiting: number;
    onDone: (message: string) => void;
}

/**
 * "Put away": moves a shopping trip into the pantry. Radix Dialog keeps focus inside
 * and returns it to the button when it closes.
 */
export function RestockDialog({ householdId, waiting, onDone }: RestockDialogProps) {
    const [open, setOpen] = useState(false);

    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button variant="secondary" size="sm">
                    Put away ({waiting})
                </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog restock-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Put it in the pantry</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Check the amounts, then put them away. Untick anything the pantry doesn't keep track of;
                        it won't be offered again.
                    </Dialog.Description>
                    {open && (
                        <RestockPlan
                            householdId={householdId}
                            onCancel={() => setOpen(false)}
                            onDone={(message) => {
                                setOpen(false);
                                onDone(message);
                            }}
                        />
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

interface RestockPlanProps {
    householdId: string;
    onCancel: () => void;
    onDone: (message: string) => void;
}

function RestockPlan({ householdId, onCancel, onDone }: RestockPlanProps) {
    const load = useCallback(() => planRestock(householdId), [householdId]);
    const plan = useAsyncData(['restock-plan', householdId], load, undefined, { refetchOnWindowFocus: false });

    if (plan.loading) {
        return (
            <div className="center">
                <Spinner />
            </div>
        );
    }
    if (plan.error) return <Alert tone="error">{plan.error}</Alert>;

    // Keyed by the suggestions, so the form starts from them each time they load
    const suggestions = plan.data ?? [];
    return (
        <RestockForm
            key={suggestions.map((s) => s.shopping_item_id).join()}
            householdId={householdId}
            suggestions={suggestions}
            onCancel={onCancel}
            onDone={onDone}
        />
    );
}

interface RowChoice {
    include: boolean;
    amount: string;
    unit: string;
    location: Location;
}

function initialChoice(s: RestockSuggestion): RowChoice {
    return {
        include: true,
        amount: s.suggested_amount === null ? '' : String(Number(s.suggested_amount)),
        unit: s.new_unit ?? 'each',
        location: 'pantry',
    };
}

interface RestockFormProps extends RestockPlanProps {
    suggestions: RestockSuggestion[];
}

function RestockForm({ householdId, suggestions, onCancel, onDone }: RestockFormProps) {
    const [choices, setChoices] = useState<RowChoice[]>(() => suggestions.map(initialChoice));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function change(index: number, patch: Partial<RowChoice>) {
        setChoices((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
    }

    async function handleSave() {
        const entries: RestockEntry[] = [];
        for (const [index, s] of suggestions.entries()) {
            const c = choices[index];
            if (!c.include) {
                entries.push({ shopping_item_id: s.shopping_item_id, skip: true });
                continue;
            }
            const amount = Number(c.amount);
            if (!c.amount.trim() || Number.isNaN(amount) || amount <= 0) {
                setError(`Enter how much ${s.item_name} to put away, or untick it.`);
                return;
            }
            entries.push(
                s.pantry_item_id
                    ? { shopping_item_id: s.shopping_item_id, pantry_item_id: s.pantry_item_id, amount }
                    : {
                          shopping_item_id: s.shopping_item_id,
                          amount,
                          name: s.item_name,
                          unit: c.unit.trim() || 'each',
                          location: c.location,
                      },
            );
        }

        setBusy(true);
        setError(null);
        try {
            const put = await restockFromShopping(householdId, entries);
            const skipped = entries.filter((e) => e.skip).length;
            onDone(
                `Put ${put} item${put === 1 ? '' : 's'} in the pantry.` +
                    (skipped ? ` ${skipped} left out.` : ''),
            );
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    if (suggestions.length === 0) {
        return (
            <>
                <p className="muted">Everything checked off has already been put away.</p>
                <div className="dialog__actions">
                    <Button variant="ghost" onClick={onCancel}>
                        Close
                    </Button>
                </div>
            </>
        );
    }

    const including = choices.filter((c) => c.include).length;

    return (
        <>
            {error && <Alert tone="error">{error}</Alert>}
            <ul className="list-reset restock-list">
                {suggestions.map((s, index) => {
                    const c = choices[index];
                    const id = (field: string) => `restock-${s.shopping_item_id}-${field}`;
                    return (
                        <li key={s.shopping_item_id} className={cn('restock-row', !c.include && 'restock-row--off')}>
                            <label className="restock-row__head">
                                <input
                                    type="checkbox"
                                    checked={c.include}
                                    onChange={(e) => change(index, { include: e.target.checked })}
                                />
                                <span className="restock-row__name">{s.item_name}</span>
                                {s.quantity && <span className="muted restock-row__bought">{s.quantity}</span>}
                            </label>

                            {c.include && (
                                <div className="restock-row__body">
                                    <p className="restock-row__where">
                                        {s.pantry_item_id
                                            ? `Adds to ${s.pantry_name}, now ${amountFormat.format(Number(s.pantry_quantity ?? 0))} ${s.pantry_unit}`
                                            : 'New in the pantry'}
                                        {s.status === 'confirm' && '. How much is that?'}
                                    </p>
                                    <div className="restock-row__fields">
                                        <label className="restock-field" htmlFor={id('amount')}>
                                            <span className="sr-only">Amount of {s.item_name}</span>
                                            <input
                                                id={id('amount')}
                                                className="input input--compact"
                                                inputMode="decimal"
                                                value={c.amount}
                                                placeholder="1"
                                                onChange={(e) => change(index, { amount: e.target.value })}
                                            />
                                        </label>
                                        {s.pantry_item_id ? (
                                            <span className="restock-row__unit">{s.pantry_unit}</span>
                                        ) : (
                                            <>
                                                <label className="restock-field" htmlFor={id('unit')}>
                                                    <span className="sr-only">Unit for {s.item_name}</span>
                                                    <input
                                                        id={id('unit')}
                                                        className="input input--compact"
                                                        maxLength={20}
                                                        value={c.unit}
                                                        onChange={(e) => change(index, { unit: e.target.value })}
                                                    />
                                                </label>
                                                <label className="restock-field" htmlFor={id('where')}>
                                                    <span className="sr-only">Where {s.item_name} goes</span>
                                                    <select
                                                        id={id('where')}
                                                        className="input input--compact"
                                                        value={c.location}
                                                        onChange={(e) => change(index, { location: e.target.value as Location })}
                                                    >
                                                        <option value="pantry">Pantry</option>
                                                        <option value="fridge">Fridge</option>
                                                        <option value="freezer">Freezer</option>
                                                    </select>
                                                </label>
                                            </>
                                        )}
                                    </div>
                                </div>
                            )}
                        </li>
                    );
                })}
            </ul>

            <div className="dialog__actions">
                <Button variant="ghost" onClick={onCancel}>
                    Cancel
                </Button>
                <Button loading={busy} onClick={() => void handleSave()}>
                    {including === 0 ? 'Done' : `Put ${including} away`}
                </Button>
            </div>
        </>
    );
}
