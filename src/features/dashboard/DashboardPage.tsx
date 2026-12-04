import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Card, Spinner, Stack } from '../../components/ui';
import { useAuth } from '../auth';
import {
    CreateHouseholdForm,
    getRememberedHousehold,
    useHouseholds,
} from '../households';

export function DashboardPage() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const { households, loading, error } = useHouseholds();

    const fullName = user?.user_metadata?.full_name as string | undefined;
    const firstName = fullName?.split(' ')[0] ?? 'there';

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
        <Stack gap="xl">
            <header className="page-heading">
                <p className="eyebrow">Welcome</p>
                <h1>Hello, {firstName}</h1>
            </header>

            {error && (
                <Card>
                    <p className="muted">Couldn't load your households: {error}</p>
                </Card>
            )}

            <CreateHouseholdForm
                onCreated={(id) => navigate(`/h/${id}`, { replace: true })}
            />
        </Stack>
    );
}
