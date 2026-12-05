import * as Dialog from '@radix-ui/react-dialog';
import { useCallback, useState } from 'react';
import { Alert, Button, DialogCloseButton, Spinner } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { useAsyncData } from '../../lib/useAsyncData';
import {
    cookRecipe,
    findLowAfterCooking,
    formatAmount,
    MULTIPLIERS,
    planCooking,
    type CookPlanRow,
    type CookResult,
} from './cookingApi';

interface CookDialogProps {
    householdId: string;
    recipeId: string;
    recipeTitle: string;
    /** Called once the pantry has been updated, with a summary and any items now low. */
    onCooked: (result: CookResult) => void;
}

/**
 * "We made this": shows what the recipe will take from the pantry, then takes it.
 * Radix Dialog keeps focus inside and returns it to the button when it closes.
 */
export function CookDialog({ householdId, recipeId, recipeTitle, onCooked }: CookDialogProps) {
    const [open, setOpen] = useState(false);

    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button variant="secondary" size="sm">
                    We made this
                </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog cook-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">We made this</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Take what {recipeTitle} used out of the pantry. You can undo it on the Pantry page.
                    </Dialog.Description>
                    {/* Mounted only while open, so the plan is worked out fresh each time */}
                    {open && (
                        <CookPlan
                            householdId={householdId}
                            recipeId={recipeId}
                            onCancel={() => setOpen(false)}
                            onCooked={(result) => {
                                setOpen(false);
                                onCooked(result);
                            }}
                        />
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

interface CookPlanProps {
    householdId: string;
    recipeId: string;
    onCancel: () => void;
    onCooked: (result: CookResult) => void;
}

function CookPlan({ householdId, recipeId, onCancel, onCooked }: CookPlanProps) {
    const [multiplier, setMultiplier] = useState(1);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(() => planCooking(recipeId, multiplier), [recipeId, multiplier]);
    const plan = useAsyncData(['cook-plan', recipeId, multiplier], load, undefined, { refetchOnWindowFocus: false });
    const rows = plan.data ?? [];
    const taking = rows.filter((r) => r.use_amount !== null && Number(r.use_amount) > 0);
    const untouched = rows.filter((r) => r.use_amount === null);
    const itemCount = new Set(taking.map((r) => r.pantry_item_id)).size;

    async function handleCook() {
        setBusy(true);
        setError(null);
        try {
            await cookRecipe(householdId, recipeId, multiplier);
            const usedIds = [...new Set(taking.map((r) => r.pantry_item_id).filter((id): id is string => Boolean(id)))];
            // A failed check just means no prompt; the pantry is already updated
            const low = await findLowAfterCooking(householdId, usedIds).catch(() => []);
            onCooked({
                message:
                    `Took ${itemCount} item${itemCount === 1 ? '' : 's'} out of the pantry.` +
                    ' Undo it on the Pantry page if that was a mistake.',
                low,
            });
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <>
            <label className="cook-dialog__amount">
                <span className="field__label">How much did you make?</span>
                <select
                    className="input"
                    value={multiplier}
                    onChange={(e) => setMultiplier(Number(e.target.value))}
                >
                    {MULTIPLIERS.map((m) => (
                        <option key={m.value} value={m.value}>
                            {m.label}
                        </option>
                    ))}
                </select>
            </label>

            {error && <Alert tone="error">{error}</Alert>}
            {plan.error && <Alert tone="error">{plan.error}</Alert>}

            {plan.loading ? (
                <div className="center">
                    <Spinner />
                </div>
            ) : (
                <>
                    <section aria-label="Taken from the pantry">
                        <h3 className="cook-dialog__heading">From the pantry</h3>
                        {taking.length === 0 ? (
                            <p className="muted">Nothing in the pantry matches this recipe's ingredients.</p>
                        ) : (
                            <ul className="list-reset cook-list">
                                {taking.map((row, index) => (
                                    <li key={`${row.pantry_item_id}-${index}`} className={cn('cook-row', row.status === 'short' && 'cook-row--short')}>
                                        <span className="cook-row__name">{row.item_name}</span>
                                        <span className="cook-row__detail">{describeUse(row)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>

                    {untouched.length > 0 && (
                        <section aria-label="Not changed">
                            <h3 className="cook-dialog__heading">Not changed</h3>
                            <ul className="list-reset cook-list">
                                {untouched.map((row, index) => (
                                    <li key={`${row.ingredient_name}-${index}`} className="cook-row cook-row--quiet">
                                        <span className="cook-row__name">{row.ingredient_name}</span>
                                        <span className="cook-row__detail">{describeSkip(row)}</span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                </>
            )}

            <div className="dialog__actions">
                <Button variant="ghost" onClick={onCancel}>
                    Cancel
                </Button>
                <Button loading={busy} disabled={plan.loading || taking.length === 0} onClick={handleCook}>
                    Update the pantry
                </Button>
            </div>
        </>
    );
}

/** "−0.5 lb, leaves 0.5 lb" or "all 4 each; needs more" */
function describeUse(row: CookPlanRow): string {
    const unit = row.unit ? ` ${row.unit}` : '';
    const used = `−${formatAmount(row.use_amount ?? 0)}${unit}`;
    if (row.status === 'short') return `${used}, all that's left. The recipe needs more.`;
    return `${used}, leaves ${formatAmount(row.quantity_after ?? 0)}${unit}`;
}

function describeSkip(row: CookPlanRow): string {
    if (row.status === 'missing') return 'Not in the pantry';
    if (row.status === 'short') return `None left of ${row.item_name}`;
    if (!row.needed) return 'No amount in the recipe';
    // In the pantry, but the amounts can't be compared
    return `${row.needed} can't be measured against ${row.item_name}`;
}
