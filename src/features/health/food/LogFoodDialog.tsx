import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Alert, DialogCloseButton, type TabItem } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import type { MealKey } from './foodMath';
import {
    fetchUsdaFood,
    useCustomFoods,
    useCustomRecipes,
    useFavorites,
    useFoodSearch,
    useRecentFoods,
} from './foodApi';
import { FoodPickerStep } from './logFood/FoodPickerStep';
import { ManualStep } from './logFood/ManualStep';
import { SOURCE_TABS, type FoodSource, type Pick } from './logFood/pick';
import { ServeStep } from './logFood/ServeStep';
import { usePlannedChoices } from './plannedFoodApi';
import type { FoodSearchRow } from '../../../../supabase/functions/_shared/fdcFood.ts';

type Step = 'search' | 'serve' | 'manual';

interface LogFoodDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** The household whose meal plan is offered, and whose recipes are read. */
    householdId: string;
    /** The day this goes on, as YYYY-MM-DD. */
    day: string;
    /** Which meal it opens on. */
    meal?: MealKey;
    /**
     * A meal_plan row to open on straight away, so the Kitchen's meals card can
     * log what was planned without the person finding it again (Dec 10, 2026).
     */
    initialPlannedId?: string;
    /** "Log dinner" — the dialog's own title. */
    title?: string;
}

/**
 * Logging a food (health_nutrition_journal_phase79).
 *
 * One dialog, two steps: find the food (USDA through the health-food function,
 * a food of your own, a favourite or something logged before), then say how
 * much. Typing a food in by hand is always one tap away, since USDA doesn't
 * know everything and the paid readers are off until the app earns money.
 *
 * Nothing here shows a target or a calorie budget: the journal records what
 * was eaten. Targets live in their own dialog, behind the person's choice.
 *
 * The steps themselves live in logFood/: the picker, the serve step and the
 * manual form. This file holds the dialog, its state and the way between them.
 */
export function LogFoodDialog({ open, onOpenChange, householdId, day, meal = 'breakfast', initialPlannedId, title }: LogFoodDialogProps) {
    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close food-log-dialog">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">{title ?? 'Log food'}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        What you ate on the plan, one of your own foods, a search of USDA, or a food typed in by hand. A record of what you ate, not a budget.
                    </Dialog.Description>
                    {open && (
                        <LogFoodForm
                            householdId={householdId}
                            day={day}
                            meal={meal}
                            initialPlannedId={initialPlannedId}
                            onDone={() => onOpenChange(false)}
                            onCancel={() => onOpenChange(false)}
                        />
                    )}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function LogFoodForm({
    householdId,
    day,
    meal,
    initialPlannedId,
    onDone,
    onCancel,
}: {
    householdId: string;
    day: string;
    meal: MealKey;
    initialPlannedId?: string;
    onDone: () => void;
    onCancel: () => void;
}) {
    const [step, setStep] = useState<Step>('search');
    // Opening on one planned meal (from the Kitchen's meals card): Back returns
    // to the tabs rather than reopening it.
    const [openedOnPlan, setOpenedOnPlan] = useState(false);
    const [source, setSource] = useState<FoodSource>('search');
    const [query, setQuery] = useState('');
    const [picked, setPicked] = useState<Pick | null>(null);
    const [opening, setOpening] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const search = useFoodSearch(query);
    const { foods } = useCustomFoods();
    const { favorites } = useFavorites();
    const { recent } = useRecentFoods();
    const { recipes } = useCustomRecipes();
    // What the household is cooking that day, so a planned meal is one tap away
    const planned = usePlannedChoices(householdId, day);
    const tabs: TabItem<FoodSource>[] =
        planned.choices.length > 0 ? [{ key: 'plan', label: 'Planned' }, ...SOURCE_TABS] : SOURCE_TABS;
    const planChoice =
        !picked && !openedOnPlan && initialPlannedId
            ? planned.choices.find((choice) => choice.id === initialPlannedId) ?? null
            : null;
    const shownPick: Pick | null = picked ?? (planChoice ? { kind: 'planned', choice: planChoice } : null);
    const shownStep: Step = planChoice ? 'serve' : step;

    async function pickUsda(row: FoodSearchRow) {
        setOpening(true);
        setError(null);
        try {
            const detail = await fetchUsdaFood(row.fdcId);
            setPicked({ kind: 'usda', row, detail });
            setStep('serve');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setOpening(false);
        }
    }

    function backToSearch() {
        setPicked(null);
        setStep('search');
        setError(null);
    }

    function choose(pick: Pick) {
        setPicked(pick);
        setStep('serve');
    }

    return (
        <>
            {error && <Alert tone="error">{error}</Alert>}

            {shownStep === 'search' && (
                <FoodPickerStep
                    tabs={tabs}
                    source={source}
                    onSource={setSource}
                    query={query}
                    onQuery={setQuery}
                    search={search}
                    opening={opening}
                    onPickUsda={(row) => void pickUsda(row)}
                    planned={planned.choices}
                    foods={foods}
                    recipes={recipes}
                    favorites={favorites}
                    recent={recent}
                    onPick={choose}
                    onManual={() => setStep('manual')}
                    onCancel={onCancel}
                />
            )}

            {shownStep === 'serve' && shownPick && (
                <ServeStep
                    picked={shownPick}
                    day={day}
                    meal={meal}
                    onBack={() => {
                        setOpenedOnPlan(true);
                        backToSearch();
                    }}
                    onDone={onDone}
                    onError={setError}
                />
            )}

            {step === 'manual' && <ManualStep day={day} meal={meal} onBack={() => setStep('search')} onDone={onDone} />}
        </>
    );
}
