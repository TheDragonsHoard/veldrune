import { useState, type FormEvent } from 'react';
import { Button, FormField, Input } from '../../../components/ui';
import type { StoreActions } from './StoresPanel';
import { storeForChain, type StoreRow } from './storeMath';
import { addStoreBranch, followStore } from './storesApi';

/**
 * A store the map doesn't list (a farmers market, a corner shop, a branch
 * that just opened): its name, and the branch if it matters which one.
 */
export function ManualStoreForm({
    householdId,
    stores,
    actions,
}: {
    householdId: string;
    stores: StoreRow[];
    actions: StoreActions;
}) {
    const [name, setName] = useState('');
    const [branch, setBranch] = useState('');
    const [address, setAddress] = useState('');
    const [city, setCity] = useState('');
    const [zip, setZip] = useState('');
    const [zipError, setZipError] = useState<string | undefined>();

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const store = name.trim();
        if (!store) return;
        const postal = zip.trim();
        if (postal && !/^\d{5}$/.test(postal)) {
            setZipError('Enter a 5-digit ZIP, or leave it empty.');
            return;
        }
        setZipError(undefined);

        // The household's own spelling, if it already has this store
        const storeName = storeForChain(stores, store)?.name ?? store;
        const hasBranch = Boolean(branch.trim() || address.trim() || city.trim() || postal);
        const ok = await actions.run(
            'manual',
            async () => {
                const storeId = await followStore(householdId, storeName);
                if (hasBranch) {
                    await addStoreBranch(storeId, {
                        source: 'manual',
                        sourceId: null,
                        name: branch.trim() || storeName,
                        address: address.trim() || null,
                        city: city.trim() || null,
                        state: null,
                        postal: postal || null,
                        lat: null,
                        lon: null,
                    });
                }
            },
            hasBranch ? `${storeName} and its branch added.` : `${storeName} added to your stores.`,
        );
        if (ok) {
            setName('');
            setBranch('');
            setAddress('');
            setCity('');
            setZip('');
        }
    }

    return (
        <section className="section" aria-labelledby="manual-store-title">
            <div className="section-head">
                <h2 className="section-head__title" id="manual-store-title">
                    Add a store yourself
                </h2>
            </div>
            <p className="section__note">
                For a store the map doesn&rsquo;t list. The branch is optional; leave it empty when any branch will do.
            </p>
            <form className="manual-store" onSubmit={(e) => void handleSubmit(e)}>
                <FormField label="Store" htmlFor="manualStore">
                    <Input
                        id="manualStore"
                        required
                        maxLength={60}
                        placeholder="Farmers market"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                    />
                </FormField>
                <FormField label="Branch name" htmlFor="manualBranch" hint="Optional">
                    <Input
                        id="manualBranch"
                        maxLength={120}
                        placeholder="Hermitage"
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                    />
                </FormField>
                <FormField label="Street address" htmlFor="manualAddress" hint="Optional">
                    <Input
                        id="manualAddress"
                        maxLength={160}
                        autoComplete="off"
                        placeholder="1234 Old Hickory Blvd"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                    />
                </FormField>
                <FormField label="City" htmlFor="manualCity" hint="Optional">
                    <Input id="manualCity" maxLength={80} value={city} onChange={(e) => setCity(e.target.value)} />
                </FormField>
                <FormField label="ZIP" htmlFor="manualZip" hint="Optional" error={zipError}>
                    <Input
                        id="manualZip"
                        inputMode="numeric"
                        maxLength={5}
                        value={zip}
                        onChange={(e) => setZip(e.target.value)}
                    />
                </FormField>
                <div className="manual-store__actions">
                    <Button type="submit" loading={actions.busy === 'manual'} disabled={actions.busy !== null}>
                        Add store
                    </Button>
                </div>
            </form>
        </section>
    );
}
