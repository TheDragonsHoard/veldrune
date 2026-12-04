import { m } from 'motion/react';
import { CalendarPanel } from '../calendar';
import { ChoresTile } from '../chores';
import { TodayMealsTile } from '../meals/TodayMealsTile';
import { ShoppingTile } from '../shopping';
import { ReceiptTile } from '../shopping/receipts/ReceiptTile';
import { staggerContainer, staggerItem } from '../../lib/motion';
import { HouseholdShell } from './HouseholdShell';
import { SetupGuide } from './SetupGuide';

export function HouseholdPage() {
    return (
        <HouseholdShell>
            {(household) => (
                <>
                    <SetupGuide householdId={household.id} />
                    <Overview householdId={household.id} />
                </>
            )}
        </HouseholdShell>
    );
}

/**
 * The overview (owner, Dec 2, 2026): just the day-to-day. The calendar; the
 * shopping list, today's meals and Scan a receipt; and your chores, with
 * today's pet tasks. Lists, the kitchen, pets, the budget and trends are their tabs,
 * and people and roles are on Manage.
 */
function Overview({ householdId }: { householdId: string }) {
    return (
        <m.section
            className="household-row household-row--top"
            aria-label="Calendar, shopping, meals, and your chores"
            variants={staggerContainer}
            initial="initial"
            animate="animate"
        >
            <CalendarPanel householdId={householdId} />

            <div className="household-stack">
                <m.div className="household-tile" variants={staggerItem}>
                    <ShoppingTile householdId={householdId} />
                </m.div>
                <m.div className="household-tile" variants={staggerItem}>
                    <TodayMealsTile householdId={householdId} />
                </m.div>
                <m.div className="household-tile" variants={staggerItem}>
                    <ReceiptTile householdId={householdId} />
                </m.div>
            </div>

            <m.div className="household-tile" variants={staggerItem}>
                <ChoresTile householdId={householdId} />
            </m.div>
        </m.section>
    );
}
