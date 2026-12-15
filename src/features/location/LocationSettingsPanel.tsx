import { useRef, useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Select, Spinner } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { estimateFrostDates } from '../../../supabase/functions/_shared/frostDates.ts';
import { useAccess } from '../members';
import { refreshStores } from '../shopping/stores/storesApi';
import { refreshLocation, lookUpZip, saveHouseholdLocation, useHouseholdLocation, type HouseholdLocation } from './locationApi';
import {
    DEFAULT_RADIUS_MILES,
    DISTANCE_NOTE,
    MAX_RADIUS_MILES,
    MIN_RADIUS_MILES,
    RADIUS_CHOICES,
    radiusProblem,
    radiusText,
    zipProblem,
} from './locationMath';

/** How long the saved line stays before it clears for the next save. */
const SAVED_FOR_MS = 6000;

/**
 * Manage > Household location (one_location_phase74, Dec 7, 2026).
 *
 * One ZIP and one search radius for the whole app: the stores near you, how
 * far to look for them, and the weather at home. It is the household's, not one
 * person's, because the list, the deals and the garden are shared; each person
 * can still choose their own weather spot in Account.
 *
 * Only a Host writes it. Everyone sees the same values, live.
 */
export function LocationSettingsPanel({ householdId }: { householdId: string }) {
    const access = useAccess(householdId);
    const { location, loading, error } = useHouseholdLocation(householdId);
    const canEdit = access.can('manage_household');
    const [saved, setSaved] = useState('');
    const savedTimer = useRef<number | undefined>(undefined);

    function announce(message: string) {
        window.clearTimeout(savedTimer.current);
        setSaved(message);
        savedTimer.current = window.setTimeout(() => setSaved(''), SAVED_FOR_MS);
    }

    return (
        <section className="section location-panel" aria-labelledby="household-location-title">
            <div className="section-head">
                <h2 className="section-head__title" id="household-location-title">
                    Household location
                </h2>
                {location && (
                    <span className="section-head__figure">
                        ZIP {location.zip} · {radiusText(location.radius_miles)}
                    </span>
                )}
            </div>
            <p className="section__note">
                One place for the whole app: the stores near you, how far to look for them, and the weather at home.
                The garden and houseplant advice use it too.
            </p>

            {error && <Alert tone="error">{error}</Alert>}
            {/* Always on the page, so a screen reader hears each save */}
            <p className="stores-saved" role="status" aria-live="polite">
                {saved}
            </p>

            {loading && !location ? (
                <div className="center">
                    <Spinner />
                </div>
            ) : canEdit ? (
                <LocationForm
                    key={location ? `${location.zip}:${location.radius_miles}` : 'new'}
                    householdId={householdId}
                    location={location}
                    onSaved={announce}
                />
            ) : (
                <ReadOnly location={location} />
            )}
            <p className="muted">
                Place names and points from{' '}
                <a className="link" href="https://zippopotam.us/" target="_blank" rel="noopener noreferrer">
                    Zippopotam.us Project, from GeoNames (ODbL)
                </a>
                , or OpenStreetMap contributors (ODbL).
            </p>
        </section>
    );
}

function ReadOnly({ location }: { location: HouseholdLocation | null }) {
    if (!location) {
        return <p className="empty-line">Not set yet. A Host can add the household's ZIP code here.</p>;
    }
    return (
        <div className="location-current">
            <p>
                <strong>{location.label ?? `ZIP ${location.zip}`}</strong>
                <span className="muted">
                    {' '}
                    · stores within {radiusText(location.radius_miles)} · {DISTANCE_NOTE}
                </span>
            </p>
            <p className="muted">Only a Host can change it.</p>
        </div>
    );
}

function isPreset(miles: number | undefined): boolean {
    return miles !== undefined && (RADIUS_CHOICES as readonly number[]).includes(miles);
}

interface LocationFormProps {
    householdId: string;
    location: HouseholdLocation | null;
    onSaved: (message: string) => void;
}

function LocationForm({ householdId, location, onSaved }: LocationFormProps) {
    const [zip, setZip] = useState(location?.zip ?? '');
    const [preset, setPreset] = useState<string>(() => {
        const miles = location?.radius_miles;
        return isPreset(miles) ? String(miles) : miles === undefined ? String(DEFAULT_RADIUS_MILES) : 'custom';
    });
    const [custom, setCustom] = useState(() => (isPreset(location?.radius_miles) ? '' : String(location?.radius_miles ?? '')));
    const [zipError, setZipError] = useState<string | null>(null);
    const [radiusError, setRadiusError] = useState<string | null>(null);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const radius = preset === 'custom' ? Number(custom) : Number(preset);
    const current = location ? `${location.label ?? `ZIP ${location.zip}`} · within ${radiusText(location.radius_miles)}` : null;

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const zipFault = zipProblem(zip);
        const radiusFault = radiusProblem(preset === 'custom' ? (custom.trim() === '' ? null : Number(custom)) : Number(preset));
        setZipError(zipFault);
        setRadiusError(radiusFault);
        if (zipFault || radiusFault) return;

        setBusy(true);
        setSaveError(null);
        try {
            // The server turns the ZIP into coordinates; the browser never does
            const place = await lookUpZip(householdId, zip.trim());

            // A new zone brings new typical frost dates; the same zone keeps
            // whatever the Host set by hand in the garden.
            let frost: { last: string | null; first: string | null; estimated: boolean } = {
                last: location?.last_frost ?? null,
                first: location?.first_frost ?? null,
                estimated: location?.frost_estimated ?? true,
            };
            if (place.zone && place.zone !== location?.zone) {
                const estimated = estimateFrostDates(place.zone);
                frost = {
                    last: estimated?.lastSpring ?? null,
                    first: estimated?.firstFall ?? null,
                    estimated: true,
                };
            }

            await saveHouseholdLocation(householdId, {
                zip: place.zip,
                radiusMiles: radius,
                lat: place.lat,
                lon: place.lon,
                label: place.label,
                zone: place.zone,
                lastFrost: frost.last,
                firstFrost: frost.first,
                estimated: frost.estimated,
            });
            await Promise.all([refreshLocation(householdId), refreshStores(householdId)]);
            onSaved(`Location saved: ${place.label ?? `ZIP ${place.zip}`}, stores within ${radiusText(radius)}.`);
        } catch (err) {
            setSaveError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <form className="location-form" onSubmit={(e) => void handleSubmit(e)}>
            {current ? (
                <p className="location-current__line">Now: {current}</p>
            ) : (
                <p className="location-current__line location-form__empty muted">
                    Not set yet. The stores near you, the weather at home and Kroger&rsquo;s stock all come from this
                    ZIP.
                </p>
            )}

            <div className="location-form__grid">
                <FormField
                    label="ZIP code"
                    htmlFor="householdZip"
                    hint="The stores near you and the weather at home come from here."
                    error={zipError ?? undefined}
                >
                    <Input
                        id="householdZip"
                        inputMode="numeric"
                        autoComplete="postal-code"
                        maxLength={5}
                        placeholder="37203"
                        value={zip}
                        aria-invalid={zipError ? true : undefined}
                        onChange={(e) => {
                            setZip(e.target.value.replace(/\D/g, ''));
                            setZipError(null);
                        }}
                    />
                </FormField>

                <FormField
                    label="Search radius"
                    htmlFor="householdRadius"
                    hint={DISTANCE_NOTE}
                    error={radiusError ?? undefined}
                >
                    <Select
                        id="householdRadius"
                        value={preset}
                        aria-invalid={radiusError ? true : undefined}
                        onChange={(e) => {
                            setPreset(e.target.value);
                            setRadiusError(null);
                        }}
                    >
                        {RADIUS_CHOICES.map((miles) => (
                            <option key={miles} value={String(miles)}>
                                {radiusText(miles)}
                                {miles === DEFAULT_RADIUS_MILES ? ' (the usual choice)' : ''}
                            </option>
                        ))}
                        <option value="custom">Another distance</option>
                    </Select>
                </FormField>

                {preset === 'custom' && (
                    <FormField
                        label="Miles"
                        htmlFor="householdRadiusMiles"
                        hint={`${MIN_RADIUS_MILES} to ${MAX_RADIUS_MILES}.`}
                    >
                        <Input
                            id="householdRadiusMiles"
                            type="number"
                            inputMode="numeric"
                            min={MIN_RADIUS_MILES}
                            max={MAX_RADIUS_MILES}
                            step={1}
                            value={custom}
                            onChange={(e) => {
                                setCustom(e.target.value.replace(/[^\d]/g, ''));
                                setRadiusError(null);
                            }}
                        />
                    </FormField>
                )}
            </div>

            {saveError && <Alert tone="error">{saveError}</Alert>}

            <div className="location-form__actions">
                <Button type="submit" loading={busy}>
                    Save location
                </Button>
                <span className="muted location-form__aside">
                    Saving looks the ZIP up and refreshes the stores near you.
                </span>
            </div>
        </form>
    );
}
