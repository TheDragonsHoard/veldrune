import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Card, Stack } from '../../../components/ui';
import { useBudgetPeople } from '../../budget/useBudget';
import { usePantry } from '../../kitchen/usePantry';
import { ReceiptDialog } from './ReceiptDialog';

/**
 * The overview's quick scan (owner, Dec 2, 2026): just back from the store, scan
 * the receipt and its items go into the pantry and the budget in one go. Every
 * item starts ticked for the pantry; untick anything that doesn't belong there.
 */
export function ReceiptTile({ householdId }: { householdId: string }) {
    const pantry = usePantry(householdId);
    const people = useBudgetPeople(householdId);
    const [saved, setSaved] = useState<string | null>(null);

    return (
        <Card elevated>
            <Stack gap="sm">
                <p className="eyebrow">Just shopped?</p>
                <h3>Scan a receipt</h3>
                <p className="muted">
                    It goes into the pantry and the budget: what you bought, where, and who paid.
                </p>
                {saved && <Alert tone="success">{saved}</Alert>}
                <div className="row">
                    <ReceiptDialog
                        householdId={householdId}
                        stores={pantry.stores}
                        members={people.members}
                        me={people.me}
                        pantry={pantry.items}
                        onSaved={setSaved}
                        stockPantryByDefault
                        buttonLabel="Scan a receipt"
                    />
                </div>
                <Link to={`/h/${householdId}/shopping?tab=spending`} className="link">
                    Past receipts →
                </Link>
            </Stack>
        </Card>
    );
}
