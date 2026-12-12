import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button, Card, Page, SkeletonRows, Spinner } from '../../components/ui';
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
    const { data: invitations, loading: invitesLoading, error: invitesError } = useAsyncData(
        ['my-invitations'],
        listMyInvitations,
        undefined,
        // Refetched whenever the app is opened (Dec 12, 2026)
        { staleTime: 0 },
    );
    const invited: MyInvitation[] = invitations ?? [];
    const invitedTo = invited.map((invite) => invite.household_name);
    // With an invitation waiting, the create form waits behind a button, so nobody
    // makes a second household by mistake. "null" means nobody has chosen yet:
    // folds away when the invitation loads, and the choice sticks after that.
    // Until the invitation answer arrives, the form waits behind a skeleton: drawing
    // it first meant inviting someone to start a second household for a moment
    // (Dec 12, 2026). A failed answer counts as none, so the form always arrives.
    const [chosenCreate, setChosenCreate] = useState<boolean | null>(null);
    const invitesPending = invitesLoading && !invitesError;
    const showCreate = chosenCreate ?? invitedTo.length === 0;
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

            {!invitesPending && invitedTo.length > 0 && (
                <Button
                    variant="secondary"
                    onClick={() => setChosenCreate(!showCreate)}
                    aria-expanded={showCreate}
                    aria-controls="create-household"
                >
                    {showCreate ? 'Hide it for now' : 'Start a household of your own'}
                </Button>
            )}

            {invitesPending ? (
                <SkeletonRows rows={3} label="Checking your invitations" />
            ) : (
                /* The form's own heading carries id="create-household", which the
                   button above points at */
                showCreate && (
                    <CreateHouseholdForm
                        onCreated={(id) => navigate(`/h/${id}`, { replace: true })}
                    />
                )
            )}
        </Page>
    );
}
