import { useSearchParams } from 'react-router-dom';
import { Page, Spinner, Stack, Tabs, type TabItem } from '../../components/ui';
import { HouseholdShell } from '../households/HouseholdShell';
import { useAccess } from '../members';
import { PetsBoard } from './PetsBoard';
import { PetsManager } from './PetsManager';
import { canAddPet } from './petAccess';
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
    const canAddPets = canAddPet(data.pets, data.myPersonId, canManage);
    const tabs = canManage ? PET_TABS : PET_TABS.filter((tab) => tab.key !== 'routines');

    // The tab lives in the address (?tab=pets or routines), so refreshing keeps you on it
    const [params, setParams] = useSearchParams();
    const requested = params.get('tab');
    const activeTab: Tab = canManage
        ? requested === 'pets' || requested === 'routines'
            ? requested
            : 'today'
        : requested === 'pets' && canAddPets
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

    const board = (
        <section className="section" aria-labelledby="pets-today-title">
            <div className="section-head">
                <div>
                    <h2 className="section-head__title" id="pets-today-title">
                        Today
                    </h2>
                    <p className="muted">What each pet needs today. Tick a task off as you do it.</p>
                </div>
            </div>
            <PetsBoard
                householdId={householdId}
                data={data}
                medical={medical}
                canManage={canManage}
            />
        </section>
    );

    // Everyone else sees the board without a tab bar
    if (!canAddPets) {
        return (
            <Stack gap="lg">
                {data.error && <p className="field__error">{data.error}</p>}
                <Page
                    eyebrow="Pets"
                    title="Pets"
                    purpose="What each pet needs today, and who looks after them."
                    frame="work"
                >
                    {board}
                </Page>
            </Stack>
        );
    }

    return (
        <Stack gap="lg">
            {data.error && <p className="field__error">{data.error}</p>}

            <Page
                eyebrow="Pets"
                title="Pets"
                purpose="What each pet needs today, who looks after them, and the routines that keep them well."
                frame="work"
            >
                <Tabs label="Pet sections" items={tabs} value={activeTab} onChange={selectTab}>
                    {activeTab === 'today' && board}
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
            </Page>
        </Stack>
    );
}
