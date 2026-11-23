import { useState } from 'react';
import { Stack } from '../../components/ui';
import { cn } from '../../lib/cn';
import { HouseholdShell } from '../households/HouseholdShell';
import { PantryTab } from './PantryTab';
import { RecipesTab } from './RecipesTab';
import type { RecipeStatus } from './kitchenApi';

type Tab = 'pantry' | RecipeStatus;

const TABS: { key: Tab; label: string }[] = [
    { key: 'pantry', label: 'Pantry' },
    { key: 'to_try', label: 'To try' },
    { key: 'house', label: 'House recipes' },
];

export function KitchenPage() {
    return (
        <HouseholdShell>
            {(household) => <KitchenBoard householdId={household.id} />}
        </HouseholdShell>
    );
}

function KitchenBoard({ householdId }: { householdId: string }) {
    const [tab, setTab] = useState<Tab>('pantry');

    return (
        <Stack gap="lg">
            <div className="tabs" role="tablist" aria-label="Kitchen sections">
                {TABS.map((item) => (
                    <button
                        key={item.key}
                        type="button"
                        role="tab"
                        aria-selected={tab === item.key}
                        className={cn('tabs__tab', tab === item.key && 'tabs__tab--active')}
                        onClick={() => setTab(item.key)}
                    >
                        {item.label}
                    </button>
                ))}
            </div>

            {tab === 'pantry' ? (
                <PantryTab householdId={householdId} />
            ) : (
                <RecipesTab householdId={householdId} status={tab} />
            )}
        </Stack>
    );
}
