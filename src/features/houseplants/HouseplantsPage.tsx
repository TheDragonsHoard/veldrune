import { HouseholdShell } from '../households/HouseholdShell';
import { HouseplantsTab } from './HouseplantsTab';

/**
 * The Houseplants tab (/h/:id/plants; its own tab after Garden since Dec 4,
 * 2026): care due today, the household's plants by room, and the plant library.
 */
export function HouseplantsPage() {
    return <HouseholdShell>{(household) => <HouseplantsTab householdId={household.id} />}</HouseholdShell>;
}

