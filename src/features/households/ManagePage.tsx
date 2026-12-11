import { m } from 'motion/react';
import { Page } from '../../components/ui';
import { staggerContainer, staggerItem } from '../../lib/motion';
import { DietHealthPanel } from '../health/DietHealthPanel';
import { LocationSettingsPanel } from '../location/LocationSettingsPanel';
import { MembersPanel, RolesPanel, useAccess } from '../members';
import { CountInTotalsPanel } from '../shopping/offers/CountInTotalsPanel';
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
        <Page
            eyebrow="Household"
            title="Manage"
            purpose="Where the household is, the people in it, what each role can do, everyone's diet and health needs, and whether the household is counted in Veldrune's totals."
        >
            <m.section
                className="manage-grid"
                aria-label="Location, people, roles, diet and health, and totals"
                variants={staggerContainer}
                initial="initial"
                animate="animate"
            >
                <m.div variants={staggerItem}>
                    <LocationSettingsPanel householdId={householdId} />
                </m.div>
                <m.div variants={staggerItem}>
                    <MembersPanel householdId={householdId} access={access} />
                </m.div>
                <m.div variants={staggerItem}>
                    <DietHealthPanel householdId={householdId} />
                </m.div>
                {access.can('manage_roles') && (
                    <m.div variants={staggerItem}>
                        <RolesPanel householdId={householdId} access={access} />
                    </m.div>
                )}
                <m.div variants={staggerItem}>
                    <CountInTotalsPanel householdId={householdId} />
                </m.div>
            </m.section>
        </Page>
    );
}
