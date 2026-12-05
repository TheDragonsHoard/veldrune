import * as Dialog from '@radix-ui/react-dialog';
import { useCallback, useState } from 'react';
import { SearchIcon } from '../../components/icons';
import { Alert, Button, DialogCloseButton, Input, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAsyncData } from '../../lib/useAsyncData';
import { chooseUsda, forgetMatch, searchUsda } from './nutritionApi';
import { nameKey, usdaQuery } from './nutritionMath';

interface Props {
    householdId: string;
    /** The ingredient's name as the recipe writes it. */
    name: string;
    /** What it's counted as now, if anything. */
    current: string | null;
    /** The household chose this match (so it can go back to Veldrune's own table). */
    ownMatch: boolean;
}

/**
 * Choose what an ingredient counts as: a food from USDA FoodData Central, or
 * nothing. Saved for the whole household by name (nutrition_phase43), so every
 * recipe with this ingredient uses it.
 */
export function UsdaDialog({ householdId, name, current, ownMatch }: Props) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button size="sm" variant="ghost" aria-label={`Change what ${name} counts as`}>
                    Change
                </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">What is {name.toLowerCase()}?</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        {current ? `Counted as ${current} now. ` : 'Not counted now. '}
                        Pick a food from USDA's FoodData Central. It's used for {name.toLowerCase()} in every recipe in the household.
                    </Dialog.Description>
                    {open && <UsdaChoices householdId={householdId} name={name} ownMatch={ownMatch} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function UsdaChoices({ householdId, name, ownMatch, onDone }: Omit<Props, 'current'> & { onDone: () => void }) {
    const [text, setText] = useState(usdaQuery(name) || name);
    const [query, setQuery] = useState(text);
    const load = useCallback(() => searchUsda(query), [query]);
    const results = useAsyncData(['nutrition-search', query], load, undefined, { staleTime: 60 * 60_000, refetchOnWindowFocus: false, enabled: query.trim().length > 0 });
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function run(key: string, action: () => Promise<void>) {
        setBusy(key);
        setError(null);
        try {
            await action();
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(null);
        }
    }

    return (
        <Stack gap="md">
            <form
                className="usda-search"
                role="search"
                onSubmit={(e) => {
                    e.preventDefault();
                    setQuery(text.trim());
                }}
            >
                <Input aria-label="Search USDA foods" value={text} onChange={(e) => setText(e.target.value)} maxLength={100} />
                <Button type="submit" variant="secondary" size="sm">
                    <SearchIcon /> Search
                </Button>
            </form>
            {results.error && <Alert tone="error">{results.error}</Alert>}
            {error && <Alert tone="error">{error}</Alert>}
            {query && results.loading ? (
                <div className="center">
                    <Spinner />
                </div>
            ) : results.data && results.data.length === 0 ? (
                <p className="muted">USDA has nothing for "{query}". Try a simpler name.</p>
            ) : (
                <ul className="list-reset usda-results" aria-label="USDA foods">
                    {(results.data ?? []).map((r) => (
                        <li key={r.fdcId}>
                            <button
                                type="button"
                                className="swap-option"
                                disabled={busy !== null}
                                onClick={() => void run(String(r.fdcId), () => chooseUsda(householdId, name, r.fdcId))}
                            >
                                <span className="swap-option__name">{r.description}</span>
                                <span className="muted">
                                    {r.per100.kcal !== undefined ? `${Math.round(r.per100.kcal)} cal per 100 g` : 'No calories listed'}
                                    {r.dataType ? ` · ${r.dataType}` : ''}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <div className="dialog__actions">
                {ownMatch && (
                    <Button variant="ghost" loading={busy === 'forget'} disabled={busy !== null} onClick={() => void run('forget', () => forgetMatch(householdId, nameKey(name)))}>
                        Use Veldrune's table
                    </Button>
                )}
                <Button variant="ghost" loading={busy === 'none'} disabled={busy !== null} onClick={() => void run('none', () => chooseUsda(householdId, name, null))}>
                    Don't count it
                </Button>
                <Dialog.Close asChild>
                    <Button variant="secondary">Cancel</Button>
                </Dialog.Close>
            </div>
        </Stack>
    );
}
