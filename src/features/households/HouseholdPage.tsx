import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import { Page } from '../../components/ui';
import { ChoresTile } from '../chores';
import { ShoppingTile } from '../shopping';
import { ReceiptTile } from '../shopping/receipts/ReceiptTile';
import { staggerContainer, staggerItem } from '../../lib/motion';
import { HouseholdShell } from './HouseholdShell';
import { SetupGuide } from './SetupGuide';
import { TodayCard } from './TodayCard';
import { CareToday } from '../houseplants/CareToday';
import { useIsPlatformAdmin } from '../admin/platformAdmin';

export function HouseholdPage() {
    return (
        <HouseholdShell>
            {(household) => (
                <Overview householdId={household.id} guidance={<SetupGuide householdId={household.id} />} />
            )}
        </HouseholdShell>
    );
}

/** The date is the page's title: the overview is about this day. */
function longToday(): string {
    return new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

/**
 * The overview (rebuilt Dec 6, 2026 on The Estate Ledger): the day itself — the
 * weather, the calendar, medicines, houseplant care — in the page's one panel,
 * beside ruled blocks for your chores, the shopping list and the receipt you
 * have just scanned. The kitchen, with its own overview, is the Kitchen tab.
 */
function Overview({ householdId, guidance }: { householdId: string; guidance: ReactNode }) {
    // The same answer the header uses; /admin checks again on the server
    const isAdmin = useIsPlatformAdmin().data === true;
    return (
        <Page
            frame="wide"
            eyebrow="Today"
            title={longToday()}
            purpose="The day at a glance, and what needs doing."
            actions={
                isAdmin ? (
                    <Link to="/admin" className="link">
                        Admin dashboard
                    </Link>
                ) : undefined
            }
        >
            {guidance}
            <m.section
                className="overview"
                aria-label="The day, your chores and shopping"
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
        </Page>
    );
}
