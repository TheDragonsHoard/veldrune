import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Spinner, Stack } from '../../components/ui';
import { supabase } from '../../lib/supabase';
import { useAsyncData } from '../../lib/useAsyncData';
import type { GardenSettings } from '../garden/gardenApi';
import { LocationDialog } from '../garden/LocationDialog';
import { useHouseholds } from '../households';
import { useAccess } from '../members';

/**
 * Profile > Household: each household's settings that the rest of Veldrune
 * reads, in one place. The location (ZIP) is the Host's to change here;
 * everything else links to where it's kept.
 */
export function HouseholdSettings() {
    const { households, loading } = useHouseholds();
    if (loading && households.length === 0) return <Spinner />;
    if (households.length === 0) return <p className="muted">You are not in a household yet.</p>;
    return (
        <Stack gap="md">
            {households.map((h) => (
                <HouseholdCard key={h.id} householdId={h.id} name={h.name} />
            ))}
        </Stack>
    );
}

function HouseholdCard({ householdId, name }: { householdId: string; name: string }) {
    const { can } = useAccess(householdId);
    const load = useCallback(async (): Promise<GardenSettings | null> => {
        const { data, error } = await supabase
            .from('garden_settings')
            .select('zip, zone, lat, lon, last_frost, first_frost, frost_estimated')
            .eq('household_id', householdId)
            .maybeSingle();
        if (error) throw error;
        if (!data) return null;
        return { ...data, lat: data.lat === null ? null : Number(data.lat), lon: data.lon === null ? null : Number(data.lon) } as GardenSettings;
    }, [householdId]);
    // Under the garden's key, so saving the location (refreshGarden) refreshes it too
    const settings = useAsyncData(['garden', householdId, 'settings'], load);
    const isHost = can('manage_household');
    const place = settings.data;

    return (
        <section className="section">
            <header className="section-head">
                <h2 className="section-head__title">{name}</h2>
            </header>
            <section className="profile-setting" aria-label={`${name}: location`}>
                <div>
                    <h3>Location</h3>
                    <p className="muted">
                        {place ? `ZIP ${place.zip}${place.zone ? `, growing zone ${place.zone}` : ''}.` : 'Not set yet.'} Used for the weather at home, the
                        garden's zone and frost warnings, and houseplant advice.
                    </p>
                </div>
                {isHost ? (
                    <LocationDialog householdId={householdId} settings={place ?? null} />
                ) : (
                    <p className="muted">Only a Host can change it.</p>
                )}
            </section>
            <ul className="list-reset profile-links">
                <li>
                    <Link className="link" to={`/h/${householdId}/manage`}>
                        People, roles, and the diets of people without a login
                    </Link>
                </li>
                <li>
                    <Link className="link" to={`/h/${householdId}/shopping?tab=deals`}>
                        Stores and the Kroger store for deals
                    </Link>
                </li>
                <li>
                    <Link className="link" to={`/h/${householdId}/garden`}>
                        Garden crops and frost dates
                    </Link>
                </li>
                <li>
                    <Link className="link" to={`/h/${householdId}/budget?tab=settings`}>
                        Budget settings and bill reminders
                    </Link>
                </li>
            </ul>
        </section>
    );
}
