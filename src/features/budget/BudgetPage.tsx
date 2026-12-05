import { useSearchParams } from 'react-router-dom';
import { Alert, Spinner, Stack, Tabs, type TabItem } from '../../components/ui';
import { HouseholdShell } from '../households/HouseholdShell';
import { useAccess } from '../members';
import { TrendsPanel } from '../trends/TrendsPanel';
import { BalancesView } from './BalancesView';
import { BillsView } from './BillsView';
import { BudgetSettingsView } from './BudgetSettingsView';
import { isMonthKey, monthKeyOf } from './budgetMath';
import { MonthView } from './MonthView';
import { useBudgetPeople, useBudgetSetup } from './useBudget';

export function BudgetPage() {
    return (
        <HouseholdShell>
            {(household) => <BudgetView householdId={household.id} />}
        </HouseholdShell>
    );
}

type Tab = 'month' | 'balances' | 'bills' | 'trends' | 'settings';

const TABS: TabItem<Tab>[] = [
    { key: 'month', label: 'Month' },
    { key: 'balances', label: 'Balances' },
    { key: 'bills', label: 'Bills' },
    { key: 'trends', label: 'Trends' },
    { key: 'settings', label: 'Settings' },
];

function BudgetView({ householdId }: { householdId: string }) {
    const access = useAccess(householdId);
    // The budget is set up by people with Household settings: the Host
    const isHost = access.can('manage_household');
    const people = useBudgetPeople(householdId);
    const setup = useBudgetSetup(householdId);

    // The tab and month live in the address (?tab=bills&month=2026-11), so refreshing keeps them
    const [params, setParams] = useSearchParams();
    const requested = params.get('tab') as Tab | null;
    const tab: Tab = TABS.some((t) => t.key === requested) ? (requested as Tab) : 'month';
    const monthParam = params.get('month');
    const month = isMonthKey(monthParam) ? monthParam : monthKeyOf(new Date());

    function update(patch: Record<string, string | null>) {
        const next = new URLSearchParams(params);
        for (const [key, value] of Object.entries(patch)) {
            if (value === null) next.delete(key);
            else next.set(key, value);
        }
        setParams(next, { replace: true });
    }

    if (people.loading || access.loading) {
        return (
            <div className="center">
                <Spinner size="lg" />
            </div>
        );
    }

    const privateMode = setup.data?.settings.visibility === 'private';
    const billsLink = `/h/${householdId}/budget?tab=bills`;

    return (
        <Stack gap="lg">
            <header className="page-heading">
                <p className="eyebrow">Money</p>
                <h2>Budget</h2>
                <p className="muted">
                    Bills, who pays what, and who owes whom.
                    {privateMode && !isHost && " The Host keeps everyone's money private, so you see your own share."}
                </p>
            </header>

            {people.error && <Alert tone="error">{people.error}</Alert>}

            <Tabs
                label="Budget sections"
                items={TABS}
                value={tab}
                onChange={(key) => update({ tab: key === 'month' ? null : key })}
            >
                {tab === 'month' && (
                    <MonthView
                        householdId={householdId}
                        month={month}
                        onMonthChange={(next) => update({ month: next === monthKeyOf(new Date()) ? null : next })}
                        me={people.me}
                        isHost={isHost}
                        nameOf={people.nameOf}
                        billsLink={billsLink}
                    />
                )}
                {tab === 'balances' && (
                    <BalancesView
                        householdId={householdId}
                        me={people.me}
                        isHost={isHost}
                        members={people.members}
                        nameOf={people.nameOf}
                        privateMode={privateMode}
                    />
                )}
                {tab === 'bills' && (
                    <BillsView
                        householdId={householdId}
                        me={people.me}
                        isHost={isHost}
                        members={people.members}
                        nameOf={people.nameOf}
                    />
                )}
                {tab === 'trends' && <TrendsPanel householdId={householdId} />}
                {tab === 'settings' && (
                    <BudgetSettingsView householdId={householdId} me={people.me} isHost={isHost} members={people.members} />
                )}
            </Tabs>
        </Stack>
    );
}
