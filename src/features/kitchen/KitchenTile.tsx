import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Card, Stack } from '../../components/ui';
import { fetchPantry, fetchRecipes } from './kitchenApi';
import { isLowStock } from './pantryRules';

interface Summary {
    low: number;
    toTry: number;
}

export function KitchenTile({ householdId }: { householdId: string }) {
    const [summary, setSummary] = useState<Summary | null>(null);

    useEffect(() => {
        let active = true;
        Promise.all([fetchPantry(householdId), fetchRecipes(householdId)])
            .then(([pantry, recipes]) => {
                if (!active) return;
                setSummary({
                    low: pantry.filter(isLowStock).length,
                    toTry: recipes.filter((r) => r.status === 'to_try').length,
                });
            })
            .catch(() => {
                if (active) setSummary(null);
            });
        return () => {
            active = false;
        };
    }, [householdId]);

    let line = 'Loading…';
    if (summary) {
        const parts = [
            summary.low > 0 ? `${summary.low} low in the pantry` : 'Pantry is stocked',
            `${summary.toTry} recipe${summary.toTry === 1 ? '' : 's'} to try`,
        ];
        line = parts.join(' · ');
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
