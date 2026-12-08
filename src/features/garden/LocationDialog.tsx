import * as Dialog from '@radix-ui/react-dialog';
import { useState, type FormEvent } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { lookUpZip, refreshLocation } from '../location/locationApi';
import { refreshGarden, saveGardenLocation, type GardenSettings } from './gardenApi';
import { estimateFrostDates } from './guide';

interface LocationDialogProps {
    householdId: string;
    settings: GardenSettings | null;
}

/** The Host's ZIP, the zone it gives, and frost dates (estimated, or the Host's own). */
export function LocationDialog({ householdId, settings }: LocationDialogProps) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button size="sm" variant={settings ? 'secondary' : 'primary'}>
                    {settings ? 'Change location' : 'Set the garden location'}
                </Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog scan-dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Where's the garden?</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        The ZIP code gives your USDA growing zone and the spot for frost forecasts. It is also the
                        household&rsquo;s location, so the weather and the stores near you use it. Veldrune looks it up;
                        only the ZIP leaves.
                    </Dialog.Description>
                    {open && <LocationForm householdId={householdId} settings={settings} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

/** MM-DD to a date input's yyyy-mm-dd (any year will do) and back. */
const toInput = (md: string | null) => (md ? `2001-${md}` : '');
const fromInput = (value: string) => (value ? value.slice(5) : null);

function LocationForm({ householdId, settings, onDone }: LocationDialogProps & { onDone: () => void }) {
    const [zip, setZip] = useState(settings?.zip ?? '');
    const [found, setFound] = useState<{ zone: string | null; lat: number; lon: number } | null>(
        settings?.zone && settings.lat !== null && settings.lon !== null
            ? { zone: settings.zone, lat: settings.lat, lon: settings.lon }
            : settings && settings.lat !== null && settings.lon !== null
              ? { zone: null, lat: settings.lat, lon: settings.lon }
              : null,
    );
    const [lastFrost, setLastFrost] = useState(toInput(settings?.last_frost ?? null));
    const [firstFrost, setFirstFrost] = useState(toInput(settings?.first_frost ?? null));
    const [estimated, setEstimated] = useState(settings?.frost_estimated ?? true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function lookUp(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!/^\d{5}$/.test(zip)) {
            setError('Enter a 5-digit ZIP code.');
            return;
        }
        setBusy(true);
        setError(null);
        try {
            // The server looks the ZIP up, so the browser never calls the map services
            const result = await lookUpZip(householdId, zip);
            setFound({ zone: result.zone, lat: result.lat, lon: result.lon });
            const frost = result.zone ? estimateFrostDates(result.zone) : null;
            setLastFrost(toInput(frost?.lastSpring ?? null));
            setFirstFrost(toInput(frost?.firstFall ?? null));
            setEstimated(true);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function save() {
        if (!found) return;
        setBusy(true);
        setError(null);
        try {
            await saveGardenLocation(householdId, {
                zip,
                zone: found.zone ?? '',
                lat: found.lat,
                lon: found.lon,
                lastFrost: fromInput(lastFrost),
                firstFrost: fromInput(firstFrost),
                estimated,
            });
            // The same row is the household location: refresh the weather and stores too
            await Promise.all([refreshGarden(householdId), refreshLocation(householdId)]);
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <Stack gap="md">
            <form className="deals-zip" onSubmit={(e) => void lookUp(e)}>
                <FormField label="ZIP code" htmlFor="gardenZip">
                    <Input id="gardenZip" inputMode="numeric" maxLength={5} value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, ''))} />
                </FormField>
                <Button type="submit" variant="secondary" loading={busy && !found}>
                    Look up
                </Button>
            </form>

            {found && (
                <>
                    <p className="garden-place__text">
                        {found.zone ? <strong>Zone {found.zone}</strong> : <strong>No growing zone for this ZIP</strong>}
                        {!found.zone
                            ? '. Set your frost dates below if you know them.'
                            : lastFrost
                              ? '. Frost dates below are typical for this zone; change them if you know your own.'
                              : '. Frost is rare in this zone.'}
                    </p>
                    <div className="chore-form__grid">
                        <FormField label="Last spring frost" htmlFor="gardenLastFrost" hint="Month and day; the year doesn't matter">
                            <Input
                                id="gardenLastFrost"
                                type="date"
                                value={lastFrost}
                                onChange={(e) => {
                                    setLastFrost(e.target.value);
                                    setEstimated(false);
                                }}
                            />
                        </FormField>
                        <FormField label="First fall frost" htmlFor="gardenFirstFrost">
                            <Input
                                id="gardenFirstFrost"
                                type="date"
                                value={firstFrost}
                                onChange={(e) => {
                                    setFirstFrost(e.target.value);
                                    setEstimated(false);
                                }}
                            />
                        </FormField>
                    </div>
                </>
            )}

            {error && <Alert tone="error">{error}</Alert>}
            <div className="dialog__actions">
                <Dialog.Close asChild>
                    <Button variant="secondary">Cancel</Button>
                </Dialog.Close>
                <Button onClick={() => void save()} disabled={!found} loading={busy && !!found}>
                    Save
                </Button>
            </div>
        </Stack>
    );
}
