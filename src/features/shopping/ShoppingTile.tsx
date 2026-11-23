import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Stack } from '../../components/ui';
import { fetchShoppingItems } from './shoppingApi';

export function ShoppingTile({ householdId }: { householdId: string }) {
    const [open, setOpen] = useState<number | null>(null);

    useEffect(() => {
        let active = true;
        fetchShoppingItems(householdId)
            .then((items) => {
                if (active) setOpen(items.filter((i) => !i.checked_at).length);
            })
            .catch(() => {
                if (active) setOpen(null);
            });
        return () => {
            active = false;
        };
    }, [householdId]);

    const summary =
        open === null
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
