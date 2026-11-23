import { HouseholdShell } from '../households/HouseholdShell';
import { PantryTab } from './PantryTab';

export function PantryPage() {
    return (
        <HouseholdShell>
            {(household) => <PantryTab householdId={household.id} />}
        </HouseholdShell>
    );
}
