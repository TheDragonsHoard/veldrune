import { m } from 'motion/react';
import { Stack } from '../../components/ui';
import { staggerContainer, staggerItem } from '../../lib/motion';
import { MembersPanel, RolesPanel, useAccess } from '../members';
import { HouseholdShell } from './HouseholdShell';

export function ManagePage() {
    return (
        <HouseholdShell>
            {(household) => <Manage householdId={household.id} />}
        </HouseholdShell>
    );
}

/**
 * Who's in the household and what each role may do. Moved off the overview
 * (owner, Dec 2, 2026) so it stays about the day-to-day. Everyone sees the people;
 * inviting, changing roles and the Roles panel follow each person's permissions.
 */
function Manage({ householdId }: { householdId: string }) {
    const access = useAccess(householdId);

    return (
        <Stack gap="lg">
            <header className="page-heading">
                <p className="eyebrow">Household</p>
                <h2>Manage</h2>
                <p className="muted">The people in this household, and what each role can do.</p>
            </header>

            <m.section
                className="manage-grid"
                aria-label="People and roles"
                variants={staggerContainer}
                initial="initial"
                animate="animate"
            >
                <m.div variants={staggerItem}>
                    <MembersPanel householdId={householdId} access={access} />
                </m.div>
                {access.can('manage_roles') && (
                    <m.div variants={staggerItem}>
                        <RolesPanel householdId={householdId} access={access} />
                    </m.div>
                )}
            </m.section>
        </Stack>
    );
}
