import { Link } from 'react-router-dom';
import { Card, Stack } from '../../components/ui';
import { isLowStock } from './pantryRules';
import { usePantry } from './usePantry';
import { useRecipeRows } from './useRecipeRows';

export function KitchenTile({ householdId }: { householdId: string }) {
    // The Pantry page and Find recipes use the same cached data
    const pantry = usePantry(householdId);
    const book = useRecipeRows(householdId);

    let line = 'Loading…';
    if (pantry.error || book.error) {
        line = "The kitchen couldn't be loaded.";
    } else if (!pantry.loading && !book.loading) {
        const low = pantry.items.filter(isLowStock).length;
        const toTry = book.recipes.filter((r) => r.status === 'to_try').length;
        line = [
            low > 0 ? `${low} low in the pantry` : 'Pantry is stocked',
            `${toTry} recipe${toTry === 1 ? '' : 's'} to try`,
        ].join(' · ');
    }

    return (
        <Card elevated>
            <Stack gap="sm">
                <p className="eyebrow">Home</p>
                <h3>Kitchen</h3>
                <p className="muted">{line}</p>
                <Link to={`/h/${householdId}/kitchen`} className="link">
                    Open kitchen →
                </Link>
            </Stack>
        </Card>
    );
}
