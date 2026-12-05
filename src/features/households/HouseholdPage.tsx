import { m } from 'motion/react';
import { ChoresTile } from '../chores';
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
 * The overview (owner, Dec 2, 2026; reworked Dec 4, 2026): Today (weather, the
 * day's events, medicines and houseplant care) beside your chores, shopping and
 * Scan a receipt. The kitchen, with its own overview, is the Kitchen tab.
 */
function Overview({ householdId }: { householdId: string }) {
    return (
        <m.section
            className="overview"
            aria-label="Today, your chores and shopping"
            variants={staggerContainer}
            initial="initial"
            animate="animate"
        >
            <m.div className="overview-main" variants={staggerItem}>
                <TodayCard householdId={householdId}>
                    <CareToday householdId={householdId} compact />
                </TodayCard>
            </m.div>

            <div className="overview-side">
                <m.div variants={staggerItem}>
                    <ChoresTile householdId={householdId} />
                </m.div>
                <m.div variants={staggerItem}>
                    <ShoppingTile householdId={householdId} />
                </m.div>
                <m.div variants={staggerItem}>
                    <ReceiptTile householdId={householdId} />
                </m.div>
            </div>
        </m.section>
    );
}
