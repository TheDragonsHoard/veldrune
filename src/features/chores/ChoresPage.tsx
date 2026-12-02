import { useSearchParams } from 'react-router-dom';
import { Alert, Spinner, Stack, Tabs } from '../../components/ui';
import { HouseholdShell } from '../households/HouseholdShell';
import { useAccess } from '../members';
import { ChoreListTab } from './ChoreListTab';
import { ScheduleTab } from './ScheduleTab';
import { ThisWeekTab } from './ThisWeekTab';
import { useChoreBoard } from './useChoreBoard';

type Tab = 'week' | 'schedule' | 'list';

const TAB_KEYS: Tab[] = ['week', 'schedule', 'list'];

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

    // The tab lives in the address (?tab=schedule), so refreshing keeps you on it
    const [params, setParams] = useSearchParams();
    const requested = params.get('tab') as Tab | null;

    const tabs: { key: Tab; label: string }[] = [
        { key: 'week', label: 'This week' },
        ...(canManage ? [{ key: 'schedule' as Tab, label: 'Schedule' }] : []),
        { key: 'list', label: 'Chore list' },
    ];

    const activeTab: Tab =
        requested && TAB_KEYS.includes(requested) && tabs.some((t) => t.key === requested)
            ? requested
            : 'week';

    function selectTab(key: Tab) {
        setParams(key === 'week' ? {} : { tab: key }, { replace: true });
    }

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

            <Tabs label="Chore sections" items={tabs} value={activeTab} onChange={selectTab}>
                {activeTab === 'week' && (
                    <ThisWeekTab householdId={householdId} board={board} canManage={canManage} />
                )}
                {activeTab === 'schedule' && canManage && (
                    <ScheduleTab householdId={householdId} board={board} />
                )}
                {activeTab === 'list' && (
                    <ChoreListTab householdId={householdId} board={board} canManage={canManage} />
                )}
            </Tabs>
        </Stack>
    );
}
