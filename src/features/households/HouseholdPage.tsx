import { m } from 'motion/react';
import { ChoresTile } from '../chores';
import { KitchenBar } from '../kitchen/KitchenBar';
import { PantryQuickLink } from '../kitchen/PantryQuickLink';
import { TodayMealsTile } from '../meals/TodayMealsTile';
import { ShoppingTile } from '../shopping';
import { ReceiptTile } from '../shopping/receipts/ReceiptTile';
import { staggerContainer, staggerItem } from '../../lib/motion';
import { HouseholdShell } from './HouseholdShell';
import { SetupGuide } from './SetupGuide';
import { TodayCard } from './TodayCard';
import { CareToday } from '../houseplants/CareToday';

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
 * The overview (owner, Dec 2, 2026; reworked Dec 4, 2026): the kitchen bar with
 * a recipe lookup, then Suggested meals as the largest card beside Today (the
 * weather, the day's events and houseplant care). Chores, shopping, Scan a
 * receipt and a quick link into the pantry sit in a row beneath.
 */
function Overview({ householdId }: { householdId: string }) {
    return (
        <m.section
            className="overview"
            aria-label="Kitchen, suggested meals, today, shopping and your chores"
            variants={staggerContainer}
            initial="initial"
            animate="animate"
        >
            <m.div variants={staggerItem}>
                <KitchenBar householdId={householdId} />
            </m.div>

            <div className="overview-main">
                <m.div className="household-tile household-tile--main" variants={staggerItem}>
                    <TodayMealsTile householdId={householdId} />
                </m.div>

                <m.div className="household-tile" variants={staggerItem}>
                    <TodayCard householdId={householdId}>
                        <CareToday householdId={householdId} compact />
                    </TodayCard>
                </m.div>
            </div>

            <div className="overview-tiles">
                <m.div className="household-tile" variants={staggerItem}>
                    <ChoresTile householdId={householdId} />
                </m.div>
                <m.div className="household-tile" variants={staggerItem}>
                    <ShoppingTile householdId={householdId} />
                </m.div>
                <m.div className="household-tile" variants={staggerItem}>
                    <ReceiptTile householdId={householdId} />
                </m.div>
                <m.div className="household-tile" variants={staggerItem}>
                    <PantryQuickLink householdId={householdId} />
                </m.div>
            </div>
        </m.section>
    );
}
