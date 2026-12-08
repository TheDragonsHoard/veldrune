import { Link } from 'react-router-dom';
import { Spinner, Stack } from '../../components/ui';
import { useHouseholds } from '../households';
import { radiusText } from '../location/locationMath';
import { useHouseholdLocation } from '../location/locationApi';
import { useAccess } from '../members';

/**
 * Profile > Household: each household's settings that the rest of Veldrune
 * reads, in one place. The location (ZIP and search radius) is the Host's to
 * change in Manage; this shows it and links to where everything else is kept.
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
    const { location, loading } = useHouseholdLocation(householdId);
    const isHost = can('manage_household');

    return (
        <section className="section">
            <header className="section-head">
                <h2 className="section-head__title">{name}</h2>
            </header>
            <section className="profile-setting" aria-label={`${name}: location`}>
                <div>
                    <h3>Location</h3>
                    <p className="muted">
                        {loading && !location ? (
                            'Loading…'
                        ) : location ? (
                            <>
                                {location.label ?? `ZIP ${location.zip}`}, stores within{' '}
                                {radiusText(location.radius_miles)}. Used for the weather at home, the stores near
                                you, the garden&rsquo;s zone and frost warnings, and houseplant advice.
                            </>
                        ) : (
                            'Not set yet. Used for the weather at home, the stores near you, the garden and houseplant advice.'
                        )}
                    </p>
                </div>
                {isHost ? (
                    <Link className="btn btn--secondary btn--sm" to={`/h/${householdId}/manage`}>
                        {location ? 'Change location' : 'Set the location'}
                    </Link>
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
                    <Link className="link" to={`/h/${householdId}/shopping?tab=stores`}>
                        The stores we shop and where we shop now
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
