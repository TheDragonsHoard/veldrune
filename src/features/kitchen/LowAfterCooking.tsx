import { useState } from 'react';
import { Alert, Button, Caps } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { addLowItemsToShopping, formatAmount } from './cookingApi';
import type { PantryItem } from './kitchenApi';

interface LowAfterCookingProps {
    householdId: string;
    recipeTitle: string;
    items: PantryItem[];
    /** The store picked beside "Add missing items to list", if any. */
    storeId: string | null;
    onDone: (message: string | null) => void;
}

/** After "We made this": the pantry items it left low or used up, with one tap to shop for them. */
export function LowAfterCooking({ householdId, recipeTitle, items, storeId, onDone }: LowAfterCookingProps) {
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleAdd() {
        setBusy(true);
        setError(null);
        try {
            const { added, alreadyListed } = await addLowItemsToShopping(householdId, items, storeId, recipeTitle);
            const parts: string[] = [];
            if (added) parts.push(`Added ${added} to the shopping list`);
            if (alreadyListed) parts.push(`${alreadyListed} ${alreadyListed === 1 ? 'was' : 'were'} already on it`);
            onDone(`${parts.join('; ')}.`);
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <div className="low-after" role="status">
            <Caps className="low-after__title">Running low now</Caps>
            <ul className="list-reset low-after__list">
                {items.map((item) => (
                    <li key={item.id}>
                        <span>{item.name}</span>
                        <span className="muted">
                            {item.quantity <= 0 ? 'used up' : `${formatAmount(item.quantity)} ${item.unit} left`}
                        </span>
                    </li>
                ))}
            </ul>
            {error && <Alert tone="error">{error}</Alert>}
            <div className="row">
                <Button size="sm" loading={busy} onClick={() => void handleAdd()}>
                    {items.length === 1 ? 'Add it to the shopping list' : 'Add them to the shopping list'}
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => onDone(null)}>
                    Not now
                </Button>
            </div>
        </div>
    );
}
