import * as Popover from '@radix-ui/react-popover';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Caps } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { cn } from '../../../lib/cn';
import { useHouseholdLocation } from '../../location/locationApi';
import { addressLine, branchKm, formatMiles, type BranchRow, type StoreRow } from './storeMath';
import { refreshStores, setCurrentBranch } from './storesApi';

interface StoreSwitchProps {
    householdId: string;
    /** The stores the household shops now. */
    stores: StoreRow[];
    branchesByStore: Map<string, BranchRow[]>;
}

interface Choice {
    store: StoreRow;
    branch: BranchRow;
    where: string | null;
    miles: string | null;
}

/**
 * The shopping list's "where we are" strip (one_location_phase74, Dec 7, 2026;
 * the flow the owner asked for: the current location always visible, and
 * switching a single tap).
 *
 * The choice is the household's, saved in store_branches.is_current, so the
 * next person to open the list sees the same branch. It changes which prices
 * and deals the list talks about; the items themselves stay on the household's
 * one list. Kroger gives its stock per store (kroger_stock_phase75), so the
 * strip says what is known and how old it is, and says plainly when the store
 * shares nothing, instead of inventing it.
 */
export function StoreSwitch({ householdId, stores, branchesByStore }: StoreSwitchProps) {
    const { location } = useHouseholdLocation(householdId);
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState('');

    const choices = useMemo<Choice[]>(() => {
        const origin =
            location && location.lat !== null && location.lon !== null
                ? { lat: location.lat, lon: location.lon }
                : null;
        const out: Choice[] = [];
        for (const store of stores) {
            for (const branch of branchesByStore.get(store.id) ?? []) {
                const km = branchKm(origin, branch);
                out.push({
                    store,
                    branch,
                    where: addressLine(branch),
                    miles: km === null ? null : formatMiles(km),
                });
            }
        }
        // Nearest first, so the closest is the easiest tap
        return out.sort((a, b) => {
            const ak = branchKm(origin, a.branch);
            const bk = branchKm(origin, b.branch);
            if (ak !== null && bk !== null && ak !== bk) return ak - bk;
            return a.store.name.localeCompare(b.store.name);
        });
    }, [stores, branchesByStore, location]);

    const current = choices.find((c) => c.branch.is_current) ?? null;

    async function choose(choice: Choice) {
        setBusy(choice.branch.id);
        setError(null);
        try {
            await setCurrentBranch(choice.branch.id);
            await refreshStores(householdId);
            setSaved(`Shopping at ${choice.store.name}${choice.where ? `, ${choice.where}` : ''}.`);
            setOpen(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    return (
        <section className="shop-location" aria-labelledby="shop-location-title">
            <div className="shop-location__row">
                <span className="shop-location__label" id="shop-location-title">
                    Shopping at
                </span>
                {current ? (
                    <span className="shop-location__where">
                        <strong>{current.store.name}</strong>
                        {current.branch.name && current.branch.name !== current.store.name && (
                            <span className="muted"> · {current.branch.name}</span>
                        )}
                        {current.where && <span> · {current.where}</span>}
                        {current.miles && <span className="muted"> · {current.miles}</span>}
                    </span>
                ) : (
                    <span className="shop-location__where muted">No store chosen yet</span>
                )}

                {choices.length > 0 ? (
                    <Popover.Root open={open} onOpenChange={setOpen}>
                        <Popover.Trigger asChild>
                            <Button size="sm" variant="secondary">
                                Change
                            </Button>
                        </Popover.Trigger>
                        <Popover.Portal>
                            <Popover.Content
                                className="shop-location__panel popover"
                                aria-label="Choose where you're shopping"
                                side="bottom"
                                align="end"
                                sideOffset={8}
                                collisionPadding={12}
                            >
                                <p className="shop-location__panel-title">Where we&rsquo;re shopping</p>
                                <ul className="list-reset shop-location__list">
                                    {choices.map((choice) => (
                                        <li key={choice.branch.id}>
                                            <button
                                                type="button"
                                                className={cn(
                                                    'shop-location__option',
                                                    choice.branch.is_current && 'shop-location__option--current',
                                                )}
                                                aria-pressed={choice.branch.is_current}
                                                disabled={busy !== null}
                                                onClick={() => void choose(choice)}
                                            >
                                                <span className="shop-location__option-name">{choice.store.name}</span>
                                                <span className="shop-location__option-where">
                                                    {[choice.branch.name, choice.where, choice.miles]
                                                        .filter(Boolean)
                                                        .join(' · ') || 'Address not listed'}
                                                </span>
                                                {choice.branch.is_current && (
                                                    <Caps as="span" className="pill">
                                                        Current
                                                    </Caps>
                                                )}
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                                <Link className="link shop-location__panel-link" to="?tab=stores" onClick={() => setOpen(false)}>
                                    Change our stores
                                </Link>
                            </Popover.Content>
                        </Popover.Portal>
                    </Popover.Root>
                ) : (
                    <Link className="link" to="?tab=stores">
                        Choose stores
                    </Link>
                )}
            </div>

            {location ? (
                <p className="shop-location__note">
                    {current?.branch.source === 'kroger'
                        ? 'Kroger\u2019s stock is checked with each deals look, so it can be up to a day old. Other stores don\u2019t share stock.'
                        : 'Stock isn\u2019t available for this store. Prices and deals come from its flyer; the list itself is the household\u2019s, wherever you shop.'}
                </p>
            ) : (
                <p className="shop-location__note">
                    The household has no ZIP yet, so distances and stock need one.{' '}
                    <Link className="link" to={`/h/${householdId}/manage`}>
                        Set it in Manage
                    </Link>{' '}
                    (a Host can).
                </p>
            )}

            {error && <Alert tone="error">{error}</Alert>}
            {/* Always here, so a screen reader hears the choice save */}
            <p className="stores-saved" role="status" aria-live="polite">
                {saved}
            </p>
        </section>
    );
}
