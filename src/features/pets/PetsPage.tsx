import { useState } from 'react';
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
    const [tab, setTab] = useState<Tab>('today');

    if (data.loading) {
        return (
            <div className="center">
                <Spinner size="lg" />
            </div>
        );
    }

    const activeTab: Tab = canManage ? tab : 'today';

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
                            onClick={() => setTab(key)}
                        >
                            {key === 'today' ? 'Today' : 'Routines'}
                        </button>
                    ))}
                </div>
            )}

            {activeTab === 'today' ? (
                <PetsBoard data={data} canManage={canManage} />
            ) : (
                <RoutinesManager householdId={householdId} data={data} />
            )}
        </Stack>
    );
}
