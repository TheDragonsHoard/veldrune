import { useSearchParams } from 'react-router-dom';
import { Spinner, Stack, Tabs, type TabItem } from '../../components/ui';
import { HouseholdShell } from '../households/HouseholdShell';
import { useAccess } from '../members';
import { PetsBoard } from './PetsBoard';
import { RoutinesManager } from './RoutinesManager';
import { usePets } from './usePets';
import { usePetMedical } from './petMedicalApi';

export function PetsPage() {
    return (
        <HouseholdShell>
            {(household) => <PetsView householdId={household.id} />}
        </HouseholdShell>
    );
}

type Tab = 'today' | 'routines';

const PET_TABS: TabItem<Tab>[] = [
    { key: 'today', label: 'Today' },
    { key: 'routines', label: 'Routines' },
];

function PetsView({ householdId }: { householdId: string }) {
    const access = useAccess(householdId);
    const data = usePets(householdId);
    const medical = usePetMedical(householdId);
    const canManage = access.can('manage_content');

    // The tab lives in the address (?tab=routines), so refreshing keeps you on it
    const [params, setParams] = useSearchParams();
    const requested = params.get('tab');
    const activeTab: Tab = canManage && requested === 'routines' ? 'routines' : 'today';

    function selectTab(key: Tab) {
        setParams(key === 'today' ? {} : { tab: key }, { replace: true });
    }

    if (data.loading) {
        return (
            <div className="center">
                <Spinner size="lg" />
            </div>
        );
    }

    return (
        <Stack gap="lg">
            {data.error && <p className="field__error">{data.error}</p>}

            {canManage ? (
                <Tabs label="Pet sections" items={PET_TABS} value={activeTab} onChange={selectTab}>
                    {activeTab === 'today' ? (
                        <PetsBoard householdId={householdId} data={data} medical={medical} canManage={canManage} />
                    ) : (
                        <RoutinesManager householdId={householdId} data={data} canSetOwner={access.can('manage_household')} />
                    )}
                </Tabs>
            ) : (
                // Only managers have Routines, so everyone else sees the board without a tab bar
                <PetsBoard householdId={householdId} data={data} medical={medical} canManage={canManage} />
            )}
        </Stack>
    );
}
