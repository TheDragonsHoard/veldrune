import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Alert } from '../../components/ui';
import { queryClient } from '../../lib/queryClient';
import { useAsyncData } from '../../lib/useAsyncData';
import { InvitationActions } from './InvitationActions';
import { InvitationWords } from './InvitationWords';
import { listMyInvitations, type MyInvitation } from './memberApi';

const INVITATIONS_KEY = ['my-invitations'];

/** How long a check counts as current. Page changes within this time don't check again. */
const FRESH_MS = 60_000;

const NO_INVITATIONS: MyInvitation[] = [];

export function PendingInvitationsCard() {
    const location = useLocation();

    const { data, error: loadError } = useAsyncData(
        INVITATIONS_KEY,
        listMyInvitations,
        undefined,
        // Refetched whenever the app is opened: an invitation accepted or withdrawn
        // elsewhere must not linger in the restored cache (Dec 12, 2026)
        { staleTime: 0 },
    );
    const items = data ?? NO_INVITATIONS;

    // A new invitation shows up when you move to another page, checked at most once a
    // minute (it used to be checked on every page change). Coming back to the tab also
    // checks, once the last check is a minute old.
    useEffect(() => {
        void queryClient
            .fetchQuery({ queryKey: INVITATIONS_KEY, queryFn: listMyInvitations, staleTime: FRESH_MS })
            .catch(() => undefined);
    }, [location.pathname]);

    if (items.length === 0 && !loadError) return null;

    return (
        <section className="section invitations-block" aria-labelledby="pending-invitations">
            <header className="section-head">
                <h2 id="pending-invitations" className="section-head__title">You've been invited</h2>
                <span className="section-head__figure">
                    {items.length === 1 ? '1 household' : `${items.length} households`}
                </span>
            </header>

            {loadError && <Alert tone="error">{loadError}</Alert>}

            {/* The same block the phone menu shows: the name, who asked and why, then
                the two buttons, so the two places read alike (Dec 12, 2026) */}
            <ul className="invitations-list">
                {items.map((invite) => (
                    <li key={invite.invitation_id} className="invite-summary">
                        <InvitationWords invitation={invite} />
                        <InvitationActions invitation={invite} />
                    </li>
                ))}
            </ul>
        </section>
    );
}
