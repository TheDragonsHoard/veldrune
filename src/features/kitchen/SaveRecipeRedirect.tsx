import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { Alert, Spinner, Stack } from '../../components/ui';
import { getRememberedHousehold, useHouseholds } from '../households';

/**
 * Where the "Save to Veldrune" bookmark button lands: /save-recipe?url=<page>.
 * Sends the link on to Find recipes in the household you last used, which imports it.
 */
export function SaveRecipeRedirect() {
    const [params] = useSearchParams();
    const { households, loading, error } = useHouseholds();
    const url = params.get('url') ?? '';

    if (loading) {
        return (
            <div className="full-page-center">
                <Spinner size="lg" />
            </div>
        );
    }

    if (error) return <Alert tone="error">{error}</Alert>;

    if (households.length === 0) {
        return (
            <Stack gap="md">
                <Alert tone="info">Create or join a household first, then save recipes to its book.</Alert>
                <Link to="/new-household" className="link">
                    Create a household →
                </Link>
            </Stack>
        );
    }

    const remembered = getRememberedHousehold();
    const householdId = households.some((h) => h.id === remembered) ? remembered! : households[0].id;
    const next = new URLSearchParams({ tab: 'web' });
    if (url) next.set('import', url);

    return <Navigate to={`/h/${householdId}/kitchen/find?${next.toString()}`} replace />;
}
