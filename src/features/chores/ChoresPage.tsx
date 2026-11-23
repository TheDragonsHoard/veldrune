import { useState } from 'react';
import { Alert, Spinner, Stack } from '../../components/ui';
import { cn } from '../../lib/cn';
import { HouseholdShell } from '../households/HouseholdShell';
import { useAccess } from '../members';
import { ChoreListTab } from './ChoreListTab';
import { ScheduleTab } from './ScheduleTab';
import { ThisWeekTab } from './ThisWeekTab';
import { useChoreBoard } from './useChoreBoard';

type Tab = 'week' | 'schedule' | 'list';

export function ChoresPage() {
    return (
        <HouseholdShell>
            {(household) => <ChoresBoard householdId={household.id} />}
        </HouseholdShell>
    );
}

function ChoresBoard({ householdId }: { householdId: string }) {
    const access = useAccess(householdId);
    const board = useChoreBoard(householdId);
    const canManage = access.can('manage_content');
    const [tab, setTab] = useState<Tab>('week');

    const tabs: { key: Tab; label: string }[] = [
        { key: 'week', label: 'This week' },
        ...(canManage ? [{ key: 'schedule' as Tab, label: 'Schedule' }] : []),
        { key: 'list', label: 'Chore list' },
    ];

    const activeTab = tabs.some((t) => t.key === tab) ? tab : 'week';

    if (board.loading) {
        return (
            <div className="center">
                <Spinner size="lg" />
            </div>
        );
    }

    return (
        <Stack gap="lg">
            {board.error && <Alert tone="error">{board.error}</Alert>}

            <div className="tabs" role="tablist" aria-label="Chore sections">
                {tabs.map((item) => (
                    <button
                        key={item.key}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === item.key}
                        className={cn('tabs__tab', activeTab === item.key && 'tabs__tab--active')}
                        onClick={() => setTab(item.key)}
                    >
                        {item.label}
                    </button>
                ))}
            </div>

            {activeTab === 'week' && (
                <ThisWeekTab householdId={householdId} board={board} canManage={canManage} />
            )}
            {activeTab === 'schedule' && canManage && (
                <ScheduleTab householdId={householdId} board={board} />
            )}
            {activeTab === 'list' && (
                <ChoreListTab householdId={householdId} board={board} canManage={canManage} />
            )}
        </Stack>
    );
}
