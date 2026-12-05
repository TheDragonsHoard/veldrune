import { useSearchParams } from 'react-router-dom';
import { Spinner, Stack, Tabs, type TabItem } from '../../components/ui';
import { HouseholdShell } from '../households/HouseholdShell';
import { useAccess } from '../members';
import { PetsBoard } from './PetsBoard';
import { PetsManager } from './PetsManager';
import { petsForViewer } from './petAccess';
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

type Tab = 'today' | 'pets' | 'routines';

const PET_TABS: TabItem<Tab>[] = [
    { key: 'today', label: 'Today' },
    { key: 'pets', label: 'Pets' },
    { key: 'routines', label: 'Routines' },
];

function PetsView({ householdId }: { householdId: string }) {
    const access = useAccess(householdId);
    const data = usePets(householdId);
    const medical = usePetMedical(householdId);
    const canManage = access.can('manage_content');
    // A pet's owner keeps its details up to date and can add another, so they get the Pets tab too
    const ownsPet = petsForViewer(data.pets, data.myPersonId, canManage).length > 0;
    const showTabs = canManage || ownsPet;
    const tabs = canManage ? PET_TABS : PET_TABS.filter((tab) => tab.key !== 'routines');

    // The tab lives in the address (?tab=pets or routines), so refreshing keeps you on it
    const [params, setParams] = useSearchParams();
    const requested = params.get('tab');
    const activeTab: Tab = canManage
        ? requested === 'pets' || requested === 'routines'
            ? requested
            : 'today'
        : requested === 'pets' && ownsPet
          ? 'pets'
          : 'today';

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

            {showTabs ? (
                <Tabs label="Pet sections" items={tabs} value={activeTab} onChange={selectTab}>
                    {activeTab === 'today' && (
                        <PetsBoard householdId={householdId} data={data} medical={medical} canManage={canManage} />
                    )}
                    {activeTab === 'pets' && (
                        <PetsManager
                            householdId={householdId}
                            data={data}
                            canManage={canManage}
                            canSetOwner={access.can('manage_household')}
                        />
                    )}
                    {canManage && activeTab === 'routines' && (
                        <RoutinesManager householdId={householdId} data={data} />
                    )}
                </Tabs>
            ) : (
                // Everyone else sees the board without a tab bar
                <PetsBoard householdId={householdId} data={data} medical={medical} canManage={canManage} />
            )}
        </Stack>
    );
}
