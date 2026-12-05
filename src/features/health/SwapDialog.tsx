import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Button, DialogCloseButton, FormField, Input, Stack } from '../../components/ui';
import { tagLabel, type Flag, type Tag } from './rules';
import { reviewSwaps, swapGroupFor, swapQuantity, type SwapOption } from './swaps';
import { TAILOR_SOURCES } from './tailorSources';

interface Props {
    ingredient: { name: string; quantity: string };
    /** The swap already picked for it, if any. */
    chosen?: SwapOption;
    /** What's a problem for anyone eating. */
    problems: Set<Tag>;
    /** Why this ingredient is flagged for the people eating. */
    flags: Flag[];
    onChoose: (option: SwapOption | null) => void;
}

/**
 * Swap one ingredient: the substitution guide's options for it (with the new
 * amount, what else to change, and what each clears or brings in for the people
 * eating), your own swap, or leave it out. Nothing is saved here; the recipe
 * page previews the result until it's saved as a version.
 */
export function SwapDialog({ ingredient, chosen, problems, flags, onChoose }: Props) {
    const [open, setOpen] = useState(false);
    const name = ingredient.name;

    function choose(option: SwapOption | null) {
        onChoose(option);
        setOpen(false);
    }

    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button size="sm" variant={flags.length && !chosen ? 'secondary' : 'ghost'} aria-label={`${chosen ? 'Change the swap for' : 'Swap'} ${name}`}>
                    {chosen ? 'Change' : 'Swap'}
                </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Swap {name.toLowerCase()}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        {ingredient.quantity ? `The recipe uses ${ingredient.quantity}. ` : ''}
                        {flags.length
                            ? `Flagged for ${[...new Set(flags.map((f) => f.name))].join(' and ')}: ${[...new Set(flags.map((f) => f.why.toLowerCase()))].join('; ')}.`
                            : 'Pick something to use instead. You\'ll see the recipe with it before anything is saved.'}
                    </Dialog.Description>
                    {open && <SwapChoices ingredient={ingredient} chosen={chosen} problems={problems} onChoose={choose} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function SwapChoices({ ingredient, chosen, problems, onChoose }: Omit<Props, 'flags'>) {
    const [ownName, setOwnName] = useState(chosen && !chosen.omit && !swapGroupFor(ingredient.name)?.options.includes(chosen) ? chosen.name : '');
    const [ownAmount, setOwnAmount] = useState('');
    const group = swapGroupFor(ingredient.name);
    // Swaps that clear a problem and add none come first
    const reviews = group
        ? reviewSwaps(ingredient.name, group.options, problems).sort(
              (a, b) => Number(b.adds.length === 0) - Number(a.adds.length === 0) || b.clears.length - a.clears.length,
          )
        : [];

    return (
        <Stack gap="md">
            {group ? (
                <ul className="list-reset swap-options" aria-label={`Swaps for ${group.label}`}>
                    {reviews.map(({ option, clears, adds }) => (
                        <li key={option.name}>
                            <button
                                type="button"
                                className="swap-option"
                                aria-pressed={chosen === option}
                                onClick={() => onChoose(option)}
                            >
                                <span className="swap-option__name">
                                    {option.name}
                                    <span className="swap-option__amount">{swapQuantity(option, ingredient.quantity) || 'Same amount'}</span>
                                </span>
                                {(clears.length > 0 || adds.length > 0) && (
                                    <span className="swap-option__tags">
                                        {clears.map((t) => (
                                            <span key={t} className="fit-badge fit-badge--fits">
                                                No {tagLabel(t)}
                                            </span>
                                        ))}
                                        {adds.map((t) => (
                                            <span key={t} className="fit-badge fit-badge--conflict">
                                                Has {tagLabel(t)}
                                            </span>
                                        ))}
                                    </span>
                                )}
                                {option.best && <span className="muted swap-option__best">Best for: {option.best}</span>}
                                {option.method && <span className="swap-option__method">{option.method}</span>}
                            </button>
                        </li>
                    ))}
                </ul>
            ) : (
                <p className="muted">The substitution guide has no swaps for this one. Use your own below, or leave it out.</p>
            )}

            <form
                className="swap-own"
                onSubmit={(e) => {
                    e.preventDefault();
                    if (ownName.trim()) onChoose({ name: ownName.trim(), quantity: ownAmount });
                }}
            >
                <FormField label="Your own swap" htmlFor="swapOwnName">
                    <Input id="swapOwnName" value={ownName} onChange={(e) => setOwnName(e.target.value)} placeholder="What to use instead" />
                </FormField>
                <FormField label="Amount" htmlFor="swapOwnAmount">
                    <Input id="swapOwnAmount" value={ownAmount} placeholder={ingredient.quantity || undefined} onChange={(e) => setOwnAmount(e.target.value)} />
                </FormField>
                <Button type="submit" variant="secondary" disabled={!ownName.trim()}>
                    Use it
                </Button>
            </form>

            <p className="muted swap-source">Swaps from {TAILOR_SOURCES.filter((s) => s.available).map((s) => s.label).join(' and ')}.</p>

            <div className="dialog__actions">
                {chosen && (
                    <Button variant="ghost" onClick={() => onChoose(null)}>
                        Back to the original
                    </Button>
                )}
                <Button variant="ghost" onClick={() => onChoose({ name: '', omit: true })}>
                    Leave it out
                </Button>
                <Dialog.Close asChild>
                    <Button variant="secondary">Cancel</Button>
                </Dialog.Close>
            </div>
        </Stack>
    );
}
