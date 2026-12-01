import { useSearchParams } from 'react-router-dom';
import { Spinner, Stack } from '../../components/ui';
import { cn } from '../../lib/cn';
import { HouseholdShell } from '../households/HouseholdShell';
import { useAccess } from '../members';
import { PetsBoard } from './PetsBoard';
import { RoutinesManager } from './RoutinesManager';
import { usePets } from './usePets';

export function PetsPage() {
    return (
        <HouseholdShell>
            {(household) => <PetsView householdId={household.id} />}
        </HouseholdShell>
    );
}

type Tab = 'today' | 'routines';

function PetsView({ householdId }: { householdId: string }) {
    const access = useAccess(householdId);
    const data = usePets(householdId);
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

            {canManage && (
                <div className="tabs" role="tablist" aria-label="Pet sections">
                    {(['today', 'routines'] as Tab[]).map((key) => (
                        <button
                            key={key}
                            type="button"
                            role="tab"
                            aria-selected={activeTab === key}
                            className={cn('tabs__tab', activeTab === key && 'tabs__tab--active')}
                            onClick={() => selectTab(key)}
                        >
                            {key === 'today' ? 'Today' : 'Routines'}
                        </button>
                    ))}
                </div>
            )}

            {activeTab === 'today' ? (
                <PetsBoard householdId={householdId} data={data} canManage={canManage} />
            ) : (
                <RoutinesManager householdId={householdId} data={data} />
            )}
        </Stack>
    );
}
