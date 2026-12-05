import { Link } from 'react-router-dom';
import { Card } from '../../components/ui';
import { isLowStock } from './pantryRules';
import { usePantry } from './usePantry';

/** The overview's pantry quick link: what's stocked, what's low, and the way in. */
export function PantryQuickLink({ householdId }: { householdId: string }) {
    const { items, loading, error } = usePantry(householdId);
    const low = items.filter(isLowStock).length;

    return (
        <Card elevated className="pantry-quick">
            <p className="eyebrow">Kitchen</p>
            <h3>Pantry</h3>
            <p className="muted pantry-quick__count">
                {error
                    ? 'The pantry couldn\'t be loaded.'
                    : loading
                      ? 'Checking the pantry…'
                      : items.length === 0
                        ? 'Nothing stocked yet.'
                        : `${items.length} item${items.length === 1 ? '' : 's'}${low ? ` · ${low} low` : ''}`}
            </p>
            <Link to={`/h/${householdId}/kitchen?tab=pantry`} className="link">
                Open the pantry →
            </Link>
        </Card>
    );
}
