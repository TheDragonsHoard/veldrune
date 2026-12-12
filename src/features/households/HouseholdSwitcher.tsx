import { Link, useMatch, useNavigate } from 'react-router-dom';
import { rememberHousehold } from './lastHousehold';
import { useHouseholds } from './useHouseholds';
import { Select } from '../../components/ui';
import { useAsyncData } from '../../lib/useAsyncData';
import { listMyInvitations, type MyInvitation } from '../members/memberApi';

/** The same cached answer PendingInvitationsCard uses, so neither checks twice. */
const INVITATIONS_KEY = ['my-invitations'];
const FRESH_MS = 60_000;
const NO_INVITATIONS: MyInvitation[] = [];

interface HouseholdSwitcherProps {
    /** Called after switching, so a surrounding menu can close. */
    onNavigate?: () => void;
}

export function HouseholdSwitcher({ onNavigate }: HouseholdSwitcherProps) {
    // Matches every page inside a household, not just its overview
    const match = useMatch('/h/:householdId/*');
    const currentId = match?.params.householdId ?? '';
    const navigate = useNavigate();
    const { households, loading } = useHouseholds();
    // A household someone was invited to isn't theirs yet, so it can't be
    // switched to; the header names it and links to the invitation itself
    // (Dec 12, 2026)
    const { data: invitations } = useAsyncData(
        INVITATIONS_KEY,
        listMyInvitations,
        undefined,
        { staleTime: FRESH_MS },
    );
    const invited = invitations ?? NO_INVITATIONS;

    if (loading || (households.length === 0 && invited.length === 0)) return null;

    function handleChange(id: string) {
        rememberHousehold(id);
        navigate(`/h/${id}`);
        onNavigate?.();
    }

    return (
        <div className="household-switcher">
            {households.length > 1 && (
                <Select
                    aria-label="Switch household"
                    value={currentId}
                    onChange={(e) => handleChange(e.target.value)}
                >
                    {!currentId && (
                        <option value="" disabled>
                            Choose a household
                        </option>
                    )}
                    {households.map((h) => (
                        <option key={h.id} value={h.id}>
                            {h.name}
                        </option>
                    ))}
                </Select>
            )}
            {invited.map((invite) => (
                <a
                    key={invite.invitation_id}
                    href="#pending-invitations"
                    className="link household-switcher__invite"
                    aria-label={`You've been invited to ${invite.household_name}`}
                    onClick={onNavigate}
                >
                    {invite.household_name} <span className="household-switcher__invite-tag">(invited)</span>
                </a>
            ))}
            <Link to="/new-household" className="link household-switcher__new" aria-label="Create a new household">
                + New
            </Link>
        </div>
    );
}
