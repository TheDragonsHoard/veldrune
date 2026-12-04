import { m } from 'motion/react';
import { ChoresTile } from '../chores';
import { TodayMealsTile } from '../meals/TodayMealsTile';
import { ShoppingTile } from '../shopping';
import { ReceiptTile } from '../shopping/receipts/ReceiptTile';
import { staggerContainer, staggerItem } from '../../lib/motion';
import { HouseholdShell } from './HouseholdShell';
import { SetupGuide } from './SetupGuide';
import { TodayCard } from './TodayCard';
import { CareToday } from '../garden/houseplants/CareToday';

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
 * The overview (owner, Dec 2, 2026): just the day-to-day. Today (owner, Dec 4,
 * 2026: the day's events, weather and houseplant care; the month calendar is
 * the Calendar tab); the shopping list, today's meals and Scan a receipt; and your chores, with
 * today's pet tasks. Lists, the kitchen, pets, the budget and trends are their tabs,
 * and people and roles are on Manage.
 */
function Overview({ householdId }: { householdId: string }) {
    return (
        <m.section
            className="household-row household-row--top"
            aria-label="Today, shopping, meals, and your chores"
            variants={staggerContainer}
            initial="initial"
            animate="animate"
        >
            <m.div className="household-tile" variants={staggerItem}>
                <TodayCard householdId={householdId}>
                    <CareToday householdId={householdId} compact />
                </TodayCard>
            </m.div>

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
