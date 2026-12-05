import { useSearchParams } from 'react-router-dom';
import { Tabs, type TabItem } from '../../components/ui';
import { HouseholdShell } from '../households';
import { MealsPanel } from '../meals/MealsPage';
import { PantryTab } from './PantryTab';
import { RecipeBook } from './RecipeBook';

type KitchenSection = 'book' | 'meals' | 'pantry';

const SECTIONS: KitchenSection[] = ['book', 'meals', 'pantry'];

const ITEMS: TabItem<KitchenSection>[] = [
    { key: 'book', label: 'Recipe book' },
    { key: 'meals', label: 'Suggested meals' },
    { key: 'pantry', label: 'Pantry' },
];

/**
 * Kitchen (owner, Dec 4, 2026): one tab for the whole kitchen. The recipe book,
 * the week's planned meals with suggestions, and the pantry are sections here
 * (?tab=book, meals or pantry), rather than tabs of their own; the old /meals
 * and /pantry links redirect into them.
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
    const active: KitchenSection = requested && SECTIONS.includes(requested) ? requested : 'book';

    // The section lives in the address, so refreshing keeps you on it
    function select(section: KitchenSection) {
        const next = new URLSearchParams(params);
        if (section === 'book') next.delete('tab');
        else next.set('tab', section);
        setParams(next, { replace: true });
    }

    return (
        <Tabs label="Kitchen sections" items={ITEMS} value={active} onChange={select}>
            {active === 'book' && <RecipeBook householdId={householdId} householdName={householdName} />}
            {active === 'meals' && <MealsPanel householdId={householdId} />}
            {active === 'pantry' && <PantryTab householdId={householdId} />}
        </Tabs>
    );
}
