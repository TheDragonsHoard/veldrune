import { m } from 'motion/react';
import { Stack } from '../../components/ui';
import { BudgetTile } from '../budget/BudgetTile';
import { CalendarPanel } from '../calendar';
import { ChoresTile } from '../chores';
import { KitchenTile } from '../kitchen';
import { ListsTile } from '../lists';
import { PetsTile } from '../pets';
import { ShoppingTile } from '../shopping';
import { ReceiptTile } from '../shopping/receipts/ReceiptTile';
import { staggerContainer, staggerItem } from '../../lib/motion';
import { HouseholdShell } from './HouseholdShell';

export function HouseholdPage() {
    return (
        <HouseholdShell>
            {(household) => <Overview householdId={household.id} />}
        </HouseholdShell>
    );
}

function Overview({ householdId }: { householdId: string }) {
    return (
        <Stack gap="xl">
            <m.section
                className="household-row household-row--top"
                aria-label="Calendar, shopping, and chores"
                variants={staggerContainer}
                initial="initial"
                animate="animate"
            >
                <CalendarPanel householdId={householdId} />

                <m.div className="household-tile" variants={staggerItem}>
                    <ShoppingTile householdId={householdId} />
                </m.div>

                <m.div className="household-tile" variants={staggerItem}>
                    <ChoresTile householdId={householdId} />
                </m.div>
            </m.section>

            {/* People and roles live on the Manage page (ManagePage.tsx) */}
            <m.section
                className="household-row household-row--people"
                aria-label="Receipts, lists, kitchen, pets, and budget"
                variants={staggerContainer}
                initial="initial"
                animate="animate"
            >
                <m.div className="household-tile" variants={staggerItem}>
                    <ReceiptTile householdId={householdId} />
                </m.div>

                <m.div className="household-tile" variants={staggerItem}>
                    <ListsTile householdId={householdId} />
                </m.div>

                <m.div className="household-tile" variants={staggerItem}>
                    <KitchenTile householdId={householdId} />
                </m.div>

                <m.div className="household-tile" variants={staggerItem}>
                    <PetsTile householdId={householdId} />
                </m.div>

                <m.div className="household-tile" variants={staggerItem}>
                    <BudgetTile householdId={householdId} />
                </m.div>
            </m.section>
        </Stack>
    );
}
