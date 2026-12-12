import { useState } from 'react';
import { Alert, Button, FormField, Input, Select } from '../../../../components/ui';
import { getErrorMessage } from '../../../../lib/auth';
import { emptyValues, MEALS, MEAL_LABELS, type MealKey } from '../foodMath';
import { logFood } from '../foodApi';

/** A food typed in by hand, with whatever nutrition the person happens to know. */
export function ManualStep({
    day,
    meal,
    onBack,
    onDone,
}: {
    day: string;
    meal: MealKey;
    onBack: () => void;
    onDone: () => void;
}) {
    const [description, setDescription] = useState('');
    const [mealKey, setMealKey] = useState<MealKey>(meal);
    const [amount, setAmount] = useState('1');
    const [unit, setUnit] = useState('serving');
    const [kcal, setKcal] = useState('');
    const [protein, setProtein] = useState('');
    const [carbs, setCarbs] = useState('');
    const [fat, setFat] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    // The two checks the person can fix right here, said under their own field
    const [nameError, setNameError] = useState<string | null>(null);
    const [amountError, setAmountError] = useState<string | null>(null);

    function number(value: string): number | null {
        const n = Number(value);
        return value.trim() && Number.isFinite(n) && n >= 0 ? n : null;
    }

    async function save() {
        if (!description.trim()) return setNameError('What did you eat?');
        const amountNumber = Number(amount);
        if (!(amountNumber > 0)) return setAmountError('How much?');
        setNameError(null);
        setAmountError(null);
        setBusy(true);
        setError(null);
        try {
            await logFood({
                day,
                meal: mealKey,
                source: 'manual',
                description,
                amount: amountNumber,
                unit,
                values: {
                    ...emptyValues(),
                    kcal: number(kcal),
                    protein: number(protein),
                    carbs: number(carbs),
                    fat: number(fat),
                },
            });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <>
            {error && <Alert tone="error">{error}</Alert>}
            <FormField label="What did you eat?" htmlFor="manualName" error={nameError ?? undefined}>
                <Input
                    id="manualName"
                    value={description}
                    onChange={(event) => {
                        setDescription(event.target.value);
                        setNameError(null);
                    }}
                    maxLength={300}
                />
            </FormField>
            <div className="food-manual-grid">
                <FormField label="How much" htmlFor="manualAmount" error={amountError ?? undefined}>
                    <Input
                        id="manualAmount"
                        type="number"
                        min="0.1"
                        step="0.1"
                        inputMode="decimal"
                        value={amount}
                        onChange={(e) => {
                            setAmount(e.target.value);
                            setAmountError(null);
                        }}
                    />
                </FormField>
                <FormField label="Unit" htmlFor="manualUnit" hint="cup, slice, serving…">
                    <Input id="manualUnit" value={unit} onChange={(event) => setUnit(event.target.value)} maxLength={40} />
                </FormField>
                <FormField label="Which meal" htmlFor="manualMeal">
                    <Select id="manualMeal" value={mealKey} onChange={(event) => setMealKey(event.target.value as MealKey)}>
                        {MEALS.map((key) => (
                            <option key={key} value={key}>
                                {MEAL_LABELS[key]}
                            </option>
                        ))}
                    </Select>
                </FormField>
            </div>
            <div className="food-manual-grid">
                <FormField label="Calories" htmlFor="manualKcal" hint="Leave blank if you don't know">
                    <Input id="manualKcal" type="number" min="0" inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} />
                </FormField>
                <FormField label="Protein (g)" htmlFor="manualProtein">
                    <Input id="manualProtein" type="number" min="0" inputMode="decimal" value={protein} onChange={(e) => setProtein(e.target.value)} />
                </FormField>
                <FormField label="Carbs (g)" htmlFor="manualCarbs">
                    <Input id="manualCarbs" type="number" min="0" inputMode="decimal" value={carbs} onChange={(e) => setCarbs(e.target.value)} />
                </FormField>
                <FormField label="Fat (g)" htmlFor="manualFat">
                    <Input id="manualFat" type="number" min="0" inputMode="decimal" value={fat} onChange={(e) => setFat(e.target.value)} />
                </FormField>
            </div>
            <div className="dialog__actions">
                <Button variant="ghost" onClick={onBack}>
                    Back
                </Button>
                <Button loading={busy} onClick={() => void save()}>
                    Add to {MEAL_LABELS[mealKey].toLowerCase()}
                </Button>
            </div>
        </>
    );
}
