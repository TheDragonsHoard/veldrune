import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Alert, Button, Card, Spinner, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { rememberHousehold } from '../households';
import {
    acceptInvite,
    previewInvite,
    ROLE_LABELS,
    type InvitePreview,
    type InviteRole,
} from './inviteApi';

const problems: Record<string, string> = {
    invalid: "This invite link isn't valid. Check that you copied the whole link.",
    used: 'This invite has already been used.',
    revoked: 'The household host cancelled this invite.',
    expired: 'This invite has expired. Ask the host for a new one.',
};

export function JoinHouseholdPage() {
    const { token = '' } = useParams<{ token: string }>();
    const navigate = useNavigate();

    const [preview, setPreview] = useState<InvitePreview | null>(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        previewInvite(token)
            .then(setPreview)
            .catch((err) => setError(getErrorMessage(err)))
            .finally(() => setLoading(false));
    }, [token]);

    function openHousehold(id: string) {
        rememberHousehold(id);
        navigate(`/h/${id}`, { replace: true });
    }

    async function handleJoin() {
        setBusy(true);
        setError(null);
        try {
            openHousehold(await acceptInvite(token));
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    if (loading) {
        return (
            <div className="full-page-center">
                <Spinner size="lg" />
            </div>
        );
    }

    const status = preview?.status ?? 'invalid';
    const householdName = preview?.household_name ?? 'this household';
    const role = preview?.invite_role as InviteRole | null;

    return (
        <div className="join-page">
            <Card elevated>
                <Stack gap="lg">
                    {status === 'valid' && preview?.household_id && role && (
                        <>
                            <header className="page-heading center">
                                <p className="eyebrow">You're invited</p>
                                <h1>{householdName}</h1>
                                <p className="muted">You'll join as {ROLE_LABELS[role]}.</p>
                            </header>
                            {error && <Alert tone="error">{error}</Alert>}
                            <Button fullWidth loading={busy} onClick={handleJoin}>
                                Join household
                            </Button>
                        </>
                    )}

                    {status === 'already_member' && preview?.household_id && (
                        <>
                            <header className="page-heading center">
                                <p className="eyebrow">Welcome back</p>
                                <h1>{householdName}</h1>
                                <p className="muted">You're already a member of this household.</p>
                            </header>
                            <Button fullWidth onClick={() => openHousehold(preview.household_id!)}>
                                Open household
                            </Button>
                        </>
                    )}

                    {!['valid', 'already_member'].includes(status) && (
                        <>
                            <header className="page-heading center">
                                <p className="eyebrow">Invite</p>
                                <h1>Can't open this invite</h1>
                            </header>
                            <Alert tone="error">{error ?? problems[status] ?? problems.invalid}</Alert>
                        </>
                    )}
                </Stack>
            </Card>
        </div>
    );
}
