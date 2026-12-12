import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Card, Page, Spinner } from '../../components/ui';
import { useAsyncData } from '../../lib/useAsyncData';
import { useAuth } from '../auth';
import {
    CreateHouseholdForm,
    getRememberedHousehold,
    useHouseholds,
} from '../households';
import { listMyInvitations, type MyInvitation } from '../members/memberApi';

export function DashboardPage() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const { households, loading, error } = useHouseholds();

    const fullName = user?.user_metadata?.full_name as string | undefined;
    const firstName = fullName?.split(' ')[0] ?? 'there';

    // The invitations card above already lists them; this only borrows the same
    // cached answer so the page can name the household someone was asked to join
    // rather than offering to make a second one (Dec 12, 2026)
    const { data: invitations } = useAsyncData(
        ['my-invitations'],
        listMyInvitations,
        undefined,
        { staleTime: 60_000 },
    );
    const invited: MyInvitation[] = invitations ?? [];
    const invitedTo = invited.map((invite) => invite.household_name);
    const purpose =
        invitedTo.length === 0
            ? "Let's set up your first household."
            : invitedTo.length === 1
              ? `You've been invited to ${invitedTo[0]}. Accept it above, or start a household of your own.`
              : `You've been invited to ${invitedTo.slice(0, -1).join(', ')} and ${invitedTo[invitedTo.length - 1]}. Accept one above, or start a household of your own.`;

    if (loading) {
        return (
            <div className="full-page-center">
                <Spinner size="lg" />
            </div>
        );
    }

    // Existing member: open the last household used, otherwise the first one
    const remembered = getRememberedHousehold();
    const target = households.find((h) => h.id === remembered) ?? households[0];

    if (target) {
        return (
            <Navigate
                // The Google Calendar connection comes back with ?calendar=: open the Calendar tab
                to={{ pathname: new URLSearchParams(location.search).has('calendar') ? `/h/${target.id}/calendar` : `/h/${target.id}`, search: location.search }}
                replace
            />
        );
    }

    // New user: set up their first household
    return (
        <Page eyebrow="Welcome" title={`Hello, ${firstName}`} purpose={purpose}>
            {error && (
                <Card>
                    <p className="muted">Couldn't load your households: {error}</p>
                </Card>
            )}

            <CreateHouseholdForm
                onCreated={(id) => navigate(`/h/${id}`, { replace: true })}
            />
        </Page>
    );
}
