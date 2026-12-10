import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Page, Tabs, type TabItem } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { localDay } from '../../lib/dates';
import { EmergencyPanel } from '../emergency/EmergencyPage';
import { HouseholdShell } from '../households/HouseholdShell';
import { MedsPanel } from '../meds/MedsPage';
import { GoalsSection } from './fitness/GoalsSection';
import { WorkoutsSection } from './fitness/WorkoutsSection';
import { FoodSection } from './food/FoodSection';
import { LogFoodDialog } from './food/LogFoodDialog';
import { TodaySection } from './food/TodaySection';
import { HealthFooter, HealthNotice } from './HealthNotice';
import { HealthJournal } from './HealthJournal';
import { acknowledgeHealthNotice, useHealthSettings } from './healthSettingsApi';

type HealthSection = 'today' | 'food' | 'workouts' | 'goals' | 'meds' | 'journal' | 'emergency';

const SECTIONS: HealthSection[] = ['today', 'food', 'workouts', 'goals', 'meds', 'journal', 'emergency'];

const ITEMS: TabItem<HealthSection>[] = [
    { key: 'today', label: 'Today' },
    { key: 'food', label: 'Food' },
    { key: 'workouts', label: 'Workouts' },
    { key: 'goals', label: 'Goals' },
    { key: 'meds', label: 'Meds' },
    { key: 'journal', label: 'Journal' },
    { key: 'emergency', label: 'Emergency' },
];

/**
 * Health (owner, Dec 4, 2026): medicines and emergency cards in one tab, so a
 * household's health information is in one place. The sections live in ?tab=
 * (meds by default), and the old /meds and /emergency links redirect here.
 *
 * Since Dec 8, 2026 the page also carries the fitness and nutrition notice and
 * its support links (health_foundation_phase78), and the food journal's two
 * sections (health_nutrition_journal_phase79): Today, the day as far as it has
 * gone, and Food, the whole journal. Each new section ships with the content
 * that makes it work, so no tab is ever present and empty; the notice and the
 * footer already cover all of them. ?tab=food keeps the section (and its own
 * ?day=) across a refresh. Part 3 (health_fitness_phase80) added Workouts and
 * Goals; both are personal, and a Host's household view is counts only.
 */
export function HealthPage() {
    const [logOpen, setLogOpen] = useState(false);
    const today = localDay(new Date());

    return (
        <HouseholdShell>
            {(household) => (
                <>
                    <Page
                        eyebrow="Health"
                        title="Health"
                        purpose="What you ate and how you're doing, your medicines and emergency cards."
                        frame="work"
                        actions={
                            <Button onClick={() => setLogOpen(true)}>Log food</Button>
                        }
                    >
                        <HealthSections householdId={household.id} />
                    </Page>
                    {/* Two taps from anywhere on the page: the header, then the food */}
                    <LogFoodDialog open={logOpen} onOpenChange={setLogOpen} householdId={household.id} day={today} />
                </>
            )}
        </HouseholdShell>
    );
}

function HealthSections({ householdId }: { householdId: string }) {
    const [params, setParams] = useSearchParams();
    const requested = params.get('tab') as HealthSection | null;
    const active: HealthSection = requested && SECTIONS.includes(requested) ? requested : 'today';
    const { settings, loading, error, refresh } = useHealthSettings();
    const [acknowledging, setAcknowledging] = useState(false);
    const [ackError, setAckError] = useState<string | null>(null);

    function select(section: HealthSection) {
        const next = new URLSearchParams(params);
        if (section === 'today') next.delete('tab');
        else next.set('tab', section);
        setParams(next, { replace: true });
    }

    async function dismissNotice() {
        setAcknowledging(true);
        setAckError(null);
        try {
            await acknowledgeHealthNotice();
            await refresh();
        } catch (err) {
            setAckError(getErrorMessage(err));
        } finally {
            setAcknowledging(false);
        }
    }

    // The notice waits for the settings, so someone who has read it never sees it flash
    const showNotice = !loading && settings !== null && settings.disclaimerAckAt === null;

    return (
        <>
            {error && <Alert tone="error">{error}</Alert>}
            {ackError && <Alert tone="error">{ackError}</Alert>}
            {showNotice && <HealthNotice onDismiss={() => void dismissNotice()} busy={acknowledging} />}

            <Tabs label="Health sections" items={ITEMS} value={active} onChange={select}>
                {active === 'today' && <TodaySection householdId={householdId} />}
                {active === 'food' && <FoodSection householdId={householdId} />}
                {active === 'workouts' && <WorkoutsSection />}
                {active === 'goals' && <GoalsSection householdId={householdId} />}
                {active === 'meds' && <MedsPanel householdId={householdId} />}
                {active === 'journal' && <HealthJournal householdId={householdId} />}
                {active === 'emergency' && <EmergencyPanel householdId={householdId} />}
            </Tabs>

            <HealthFooter />
        </>
    );
}
