import { Link } from 'react-router-dom';
import { Spinner, Stack } from '../../components/ui';
import { useAsyncData } from '../../lib/useAsyncData';
import { useHouseholds } from '../households';
import { radiusText } from '../location/locationMath';
import { useHouseholdLocation } from '../location/locationApi';
import { useAccess } from '../members';
import { listMyInvitations, type MyInvitation } from '../members/memberApi';
import { InvitationWords } from '../members/InvitationWords';

const NO_INVITATIONS: MyInvitation[] = [];

/**
 * Profile > Household: each household's settings that the rest of Veldrune
 * reads, in one place. The location (ZIP and search radius) is the Host's to
 * change in Manage; this shows it and links to where everything else is kept.
 */
export function HouseholdSettings() {
    const { households, loading } = useHouseholds();
    // A household someone was invited to isn't theirs yet, so it has no settings to
    // show; it is listed quietly here, beside the ones that are (Dec 12, 2026)
    const { data: invitations } = useAsyncData(
        ['my-invitations'],
        listMyInvitations,
        undefined,
        // Refetched whenever the app is opened (Dec 12, 2026)
        { staleTime: 0 },
    );
    const invited = invitations ?? NO_INVITATIONS;

    if (loading && households.length === 0) return <Spinner />;
    if (households.length === 0 && invited.length === 0) {
        return <p className="muted">You are not in a household yet.</p>;
    }
    return (
        <Stack gap="md">
            {households.map((h) => (
                <HouseholdCard key={h.id} householdId={h.id} name={h.name} />
            ))}

            {invited.length > 0 && (
                <section className="section" aria-labelledby="account-invitations">
                    <header className="section-head">
                        <h2 id="account-invitations" className="section-head__title">
                            Invitations
                        </h2>
                    </header>
                    <p className="muted">
                        Not yours until you answer. Accept or decline at the top of every page.
                    </p>
                    <ul className="invitations-list">
                        {invited.map((invite) => (
                            <li key={invite.invitation_id} className="invite-summary">
                                <InvitationWords invitation={invite} inviterLine />
                            </li>
                        ))}
                    </ul>
                </section>
            )}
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
                    {location && (
                        <p className="muted">
                            Place names from Zippopotam.us Project, from GeoNames (ODbL), or OpenStreetMap contributors
                            (ODbL).
                        </p>
                    )}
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
