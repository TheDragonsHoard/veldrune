import { useSearchParams } from 'react-router-dom';
import { Tabs, type TabItem } from '../../components/ui';
import { HouseholdShell } from '../households/HouseholdShell';
import { EmergencyPanel } from '../emergency/EmergencyPage';
import { MedsPanel } from '../meds/MedsPage';
import { HealthJournal } from './HealthJournal';

type HealthSection = 'meds' | 'journal' | 'emergency';

const SECTIONS: HealthSection[] = ['meds', 'journal', 'emergency'];

const ITEMS: TabItem<HealthSection>[] = [
    { key: 'meds', label: 'Meds' },
    { key: 'journal', label: 'Journal' },
    { key: 'emergency', label: 'Emergency' },
];

/**
 * Health (owner, Dec 4, 2026): medicines and emergency cards in one tab, so a
 * household's health information is in one place. The sections live in ?tab=
 * (meds by default), and the old /meds and /emergency links redirect here.
 */
export function HealthPage() {
    return (
        <HouseholdShell>
            {(household) => <HealthSections householdId={household.id} />}
        </HouseholdShell>
    );
}

function HealthSections({ householdId }: { householdId: string }) {
    const [params, setParams] = useSearchParams();
    const requested = params.get('tab') as HealthSection | null;
    const active: HealthSection = requested && SECTIONS.includes(requested) ? requested : 'meds';

    function select(section: HealthSection) {
        const next = new URLSearchParams(params);
        if (section === 'meds') next.delete('tab');
        else next.set('tab', section);
        setParams(next, { replace: true });
    }

    return (
        <Tabs label="Health sections" items={ITEMS} value={active} onChange={select}>
            {active === 'meds' && <MedsPanel householdId={householdId} />}
            {active === 'journal' && <HealthJournal householdId={householdId} />}
            {active === 'emergency' && <EmergencyPanel householdId={householdId} />}
        </Tabs>
    );
}
