import { motion } from 'motion/react';
import { Stack } from '../../components/ui';
import { CalendarPanel } from '../calendar';
import { ChoresTile } from '../chores';
import { KitchenTile } from '../kitchen';
import { ListsTile } from '../lists';
import { MembersPanel, RolesPanel, useAccess } from '../members';
import { PetsTile } from '../pets';
import { ShoppingTile } from '../shopping';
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
    const access = useAccess(householdId);

    return (
        <Stack gap="xl">
            <motion.section
                className="household-row household-row--top"
                aria-label="Calendar, shopping, and chores"
                variants={staggerContainer}
                initial="initial"
                animate="animate"
            >
                <CalendarPanel householdId={householdId} />

                <motion.div className="household-tile" variants={staggerItem}>
                    <ShoppingTile householdId={householdId} />
                </motion.div>

                <motion.div className="household-tile" variants={staggerItem}>
                    <ChoresTile householdId={householdId} />
                </motion.div>
            </motion.section>

            <motion.section
                className="household-row household-row--people"
                aria-label="Members, roles, lists, kitchen, and pets"
                variants={staggerContainer}
                initial="initial"
                animate="animate"
            >
                <motion.div className="household-tile" variants={staggerItem}>
                    <MembersPanel householdId={householdId} access={access} />
                </motion.div>

                {access.can('manage_roles') && (
                    <motion.div className="household-tile" variants={staggerItem}>
                        <RolesPanel householdId={householdId} access={access} />
                    </motion.div>
                )}

                <motion.div className="household-tile" variants={staggerItem}>
                    <ListsTile householdId={householdId} />
                </motion.div>

                <motion.div className="household-tile" variants={staggerItem}>
                    <KitchenTile householdId={householdId} />
                </motion.div>

                <motion.div className="household-tile" variants={staggerItem}>
                    <PetsTile householdId={householdId} />
                </motion.div>
            </motion.section>
        </Stack>
    );
}
