import { Link } from 'react-router-dom';
import { Card, Stack } from '../../components/ui';
import { useShopping } from './useShopping';

export function ShoppingTile({ householdId }: { householdId: string }) {
    // Same cached data as the Shopping page, so ticking items off there updates this
    const { items, loading, error } = useShopping(householdId);
    const open = items.filter((i) => !i.checked_at).length;

    const summary = error
        ? "The shopping list couldn't be loaded."
        : loading
            ? 'Loading…'
            : open === 0
                ? 'Nothing to get right now.'
                : `${open} item${open === 1 ? '' : 's'} to get`;

    return (
        <Card elevated>
            <Stack gap="sm">
                <p className="eyebrow">Shared</p>
                <h3>Shopping</h3>
                <p className="muted">{summary}</p>
                <Link to={`/h/${householdId}/shopping`} className="link">
                    Open shopping list →
                </Link>
            </Stack>
        </Card>
    );
}
