import { useState } from 'react';
import { Button, Input, Spinner } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { useAsyncData } from '../../../lib/useAsyncData';
import { useDealSources } from './dealsApi';
import { fetchStoreLocations, saveFlippBranch, saveStoreLocation } from './flippApi';

/**
 * Where we shop, branch by branch (flipp_store_locations_phase71, kroger_branch_phase72).
 *
 * A chain isn't a store: two Krogers ten miles apart are different shops. For a
 * chain that publishes its own branches (Kroger, through find-deals' locations
 * action) a person picks one from the shop's real list, and that branch is the
 * one its prices are asked about: set_flipp_branch also sets the deal store, so
 * the weekly ad and the deals come from the store they walk into. For the other
 * chains the branch is typed in, because Flipp sends the chain's flyer for the
 * whole area and has no branch list.
 */
export function StoreLocations({
    householdId,
    merchants,
    zip,
}: {
    householdId: string;
    merchants: string[];
    zip: string | null;
}) {
    const { data, refresh } = useAsyncData(['flipp-locations', householdId], () => fetchStoreLocations(householdId));
    const byMerchant = new Map((data ?? []).map((row) => [row.merchant, row]));

    return (
        <div className="store-locations">
            <h3 className="flyer-picker__title">Our store locations</h3>
            <p className="section__note">
                Which branch each chain means. Prices that change by store (Kroger publishes its own) come from the
                branch picked here; the other chains send one flyer for the whole area, so their flyer is the same at
                every branch.
            </p>

            {merchants.length === 0 && <p className="section__note">Pick the stores you shop first.</p>}

            <ul className="store-locations__list">
                {merchants.map((merchant) => (
                    <li key={merchant}>
                        <LocationRow
                            householdId={householdId}
                            merchant={merchant}
                            zip={zip}
                            current={byMerchant.get(merchant)}
                            onSaved={refresh}
                        />
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** Kroger has a real branch list, so its choice comes from the API. */
function isKroger(merchant: string): boolean {
    return /kroger/i.test(merchant);
}

function LocationRow({
    householdId,
    merchant,
    zip,
    current,
    onSaved,
}: {
    householdId: string;
    merchant: string;
    zip: string | null;
    current?: {
        store_name: string | null;
        address: string | null;
        postal_code: string | null;
        location_id?: string | null;
        location_label?: string | null;
    };
    onSaved: () => Promise<void>;
}) {
    const [open, setOpen] = useState(false);

    const where = current?.location_label
        ? current.location_label
        : current?.store_name
          ? `${current.store_name}${current.address ? ` · ${current.address}` : ''}`
          : 'No branch set';

    return (
        <div className="store-locations__row">
            <div className="store-locations__head">
                <span className="store-locations__merchant">{merchant}</span>
                <span className="store-locations__where muted">{where}</span>
                <Button size="sm" variant="secondary" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
                    {current?.store_name || current?.location_id ? 'Change' : 'Set branch'}
                </Button>
            </div>

            {open &&
                (isKroger(merchant) ? (
                    <KrogerBranches
                        householdId={householdId}
                        merchant={merchant}
                        zip={zip}
                        picked={current?.location_id ?? null}
                        onSaved={async () => {
                            setOpen(false);
                            await onSaved();
                        }}
                    />
                ) : (
                    <TypedBranch
                        householdId={householdId}
                        merchant={merchant}
                        current={current}
                        onSaved={async () => {
                            setOpen(false);
                            await onSaved();
                        }}
                    />
                ))}
        </div>
    );
}

/** Kroger's branches near the household's ZIP, straight from its own API. */
function KrogerBranches({
    householdId,
    merchant,
    zip,
    picked,
    onSaved,
}: {
    householdId: string;
    merchant: string;
    zip: string | null;
    picked: string | null;
    onSaved: () => Promise<void>;
}) {
    const sources = useDealSources();
    const [looked, setLooked] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [stores, setStores] = useState<{ id: string; label: string }[]>([]);

    const krogerOn = sources.data?.kroger === true;

    async function look() {
        if (!zip) {
            setError('Add the household ZIP in Garden first: Kroger is asked about the stores near it.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            // Imported here so the flyers tab doesn't carry the deals module until someone asks
            const { findKrogerStores } = await import('./dealsApi');
            const found = await findKrogerStores(zip);
            setStores(found);
            setLooked(true);
            if (found.length === 0) setError(`Kroger has no stores near ${zip}.`);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function pick(store: { id: string; label: string }) {
        setBusy(true);
        setError(null);
        try {
            await saveFlippBranch(householdId, merchant, store.id, store.label);
            await onSaved();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="store-locations__form">
            {!krogerOn && sources.data && (
                <p className="section__note">
                    Kroger&rsquo;s free API isn&rsquo;t turned on yet, so its branch list and branch prices
                    can&rsquo;t be fetched. Once the owner adds <code>KROGER_CLIENT_ID</code> and{' '}
                    <code>KROGER_CLIENT_SECRET</code>, this is where the branch is picked and its prices start
                    arriving with the daily deal check.
                </p>
            )}

            {!looked && (
                <div className="section__actions">
                    <Button size="sm" loading={busy} disabled={!krogerOn} onClick={() => void look()}>
                        Find Kroger branches near {zip ?? 'home'}
                    </Button>
                </div>
            )}

            {busy && looked && <Spinner />}

            {looked && stores.length > 0 && (
                <fieldset className="store-locations__choices">
                    <legend className="store-locations__legend">Pick the branch you shop</legend>
                    {stores.map((store) => (
                        <label key={store.id} className="store-locations__choice">
                            <input
                                type="radio"
                                name={`kroger-${merchant}`}
                                checked={picked === store.id}
                                onChange={() => void pick(store)}
                                disabled={busy}
                            />
                            <span>{store.label}</span>
                        </label>
                    ))}
                </fieldset>
            )}

            {error && <p className="admin-action__error">{error}</p>}
            <p className="section__note">
                Picking a branch also sets the store the Deals tab prices from, so a sale is the price at that shop.
            </p>
        </div>
    );
}

/** Chains without a branch API: the person types the branch in. */
function TypedBranch({
    householdId,
    merchant,
    current,
    onSaved,
}: {
    householdId: string;
    merchant: string;
    current?: { store_name: string | null; address: string | null; postal_code: string | null };
    onSaved: () => Promise<void>;
}) {
    const [storeName, setStoreName] = useState(current?.store_name ?? '');
    const [address, setAddress] = useState(current?.address ?? '');
    const [zip, setZip] = useState(current?.postal_code ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function save() {
        setBusy(true);
        setError(null);
        try {
            await saveStoreLocation(householdId, merchant, { storeName, address, postalCode: zip });
            await onSaved();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="section__form store-locations__form">
            <label className="store-locations__field">
                <span>Branch name</span>
                <Input value={storeName} placeholder="Food Lion Hermitage" onChange={(e) => setStoreName(e.target.value)} />
            </label>
            <label className="store-locations__field">
                <span>Address</span>
                <Input value={address} placeholder="1234 Old Hickory Blvd" onChange={(e) => setAddress(e.target.value)} />
            </label>
            <label className="store-locations__field">
                <span>ZIP</span>
                <Input value={zip} inputMode="numeric" placeholder="37076" onChange={(e) => setZip(e.target.value)} />
            </label>
            {error && <p className="admin-action__error">{error}</p>}
            <div className="section__actions">
                <Button size="sm" loading={busy} onClick={() => void save()}>
                    Save branch
                </Button>
            </div>
        </div>
    );
}