import { useSearchParams } from 'react-router-dom';
import { Page, Tabs, type TabItem } from '../../components/ui';
import { HouseholdShell } from '../households';
import { MealsPanel } from '../meals/MealsPage';
import { KitchenOverview } from './KitchenOverview';
import { PantryTab } from './PantryTab';
import { RecipeBook } from './RecipeBook';

type KitchenSection = 'overview' | 'book' | 'meals' | 'pantry';

const SECTIONS: KitchenSection[] = ['overview', 'book', 'meals', 'pantry'];

const ITEMS: TabItem<KitchenSection>[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'book', label: 'Recipe book' },
    { key: 'meals', label: 'Suggested meals' },
    { key: 'pantry', label: 'Pantry' },
];

/**
 * Kitchen (owner, Dec 4, 2026): one tab for the whole kitchen, opening on its
 * overview (the recipe book, suggested meals and the pantry as cards). The
 * sections themselves live in ?tab=overview, book, meals or pantry; the old
 * /meals and /pantry links redirect into them, and ?q= still opens the book
 * on its search results.
 */
export function KitchenPage() {
    return (
        <HouseholdShell>
            {(household) => <KitchenSections householdId={household.id} householdName={household.name} />}
        </HouseholdShell>
    );
}

function KitchenSections({ householdId, householdName }: { householdId: string; householdName: string }) {
    const [params, setParams] = useSearchParams();
    const requested = params.get('tab') as KitchenSection | null;
    const active: KitchenSection =
        requested && SECTIONS.includes(requested)
            ? requested
            : params.get('q')
              ? 'book'
              : 'overview';

    // The section lives in the address, so refreshing keeps you on it
    function select(section: KitchenSection) {
        const next = new URLSearchParams(params);
        if (section === 'overview') next.delete('tab');
        else next.set('tab', section);
        setParams(next, { replace: true });
    }

    return (
        <Page
            eyebrow="Kitchen"
            title="Kitchen"
            purpose="The recipe book, the meals planned for the week, and what's in the pantry."
            frame="work"
        >
            <Tabs label="Kitchen sections" items={ITEMS} value={active} onChange={select}>
                {active === 'overview' && <KitchenOverview householdId={householdId} />}
                {active === 'book' && <RecipeBook householdId={householdId} householdName={householdName} />}
                {active === 'meals' && <MealsPanel householdId={householdId} />}
                {active === 'pantry' && <PantryTab householdId={householdId} />}
            </Tabs>
        </Page>
    );
}
