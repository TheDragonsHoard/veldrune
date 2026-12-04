import { HouseholdShell } from '../households/HouseholdShell';
import { CalendarPanel } from './CalendarPanel';

/**
 * The Calendar tab (owner, Dec 4, 2026): the month calendar moved here from the
 * overview, which now shows just today. Shared event cards open ?event=, and
 * the Google connection lands here (?calendar=).
 */
export function CalendarPage() {
    return (
        <HouseholdShell>
            {(household) => (
                <div className="calendar-page">
                    <CalendarPanel householdId={household.id} />
                </div>
            )}
        </HouseholdShell>
    );
}
