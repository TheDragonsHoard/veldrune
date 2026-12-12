import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Stack } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { emptyValues, formatValue, type JournalNutrient, type Values } from './foodMath';
import { saveCustomFood, type CustomFood } from './foodApi';

const FIELDS: { key: JournalNutrient; label: string; hint?: string }[] = [
    { key: 'kcal', label: 'Calories' },
    { key: 'protein', label: 'Protein (g)' },
    { key: 'carbs', label: 'Carbs (g)' },
    { key: 'fat', label: 'Fat (g)' },
    { key: 'fiber', label: 'Fibre (g)' },
    { key: 'sugar', label: 'Sugars (g)' },
    { key: 'satFat', label: 'Saturated fat (g)' },
    { key: 'sodium', label: 'Sodium (mg)' },
    { key: 'potassium', label: 'Potassium (mg)' },
    { key: 'calcium', label: 'Calcium (mg)' },
    { key: 'iron', label: 'Iron (mg)' },
    { key: 'vitaminC', label: 'Vitamin C (mg)' },
    { key: 'vitaminA', label: 'Vitamin A (µg)' },
    { key: 'vitaminD', label: 'Vitamin D (µg)' },
    { key: 'cholesterol', label: 'Cholesterol (mg)' },
];

/**
 * A food of your own (health_nutrition_journal_phase79).
 *
 * For the things USDA doesn't hold — a family recipe's portion, a local brand,
 * a shake you mix yourself. The values are per serving, as the packet or the
 * kitchen gives them, and the grams per serving are optional so a portion can
 * still be weighed later.
 */
export function CustomFoodDialog({ item, trigger }: { item?: CustomFood; trigger: React.ReactNode }) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close food-custom-dialog">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">{item ? `Edit ${item.name}` : 'A food of my own'}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Values for one serving, as the label gives them. Only you see this.
                    </Dialog.Description>
                    {open && <CustomFoodForm item={item} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function CustomFoodForm({ item, onDone }: { item?: CustomFood; onDone: () => void }) {
    const [name, setName] = useState(item?.name ?? '');
    const [nameError, setNameError] = useState<string | null>(null);
    const [brand, setBrand] = useState(item?.brand ?? '');
    const [servingUnit, setServingUnit] = useState(item?.servingUnit ?? 'serving');
    const [grams, setGrams] = useState(item?.gramsPerServing?.toString() ?? '');
    const [values, setValues] = useState<Record<JournalNutrient, string>>(() => {
        const base = item?.values ?? emptyValues();
        const out = {} as Record<JournalNutrient, string>;
        for (const field of FIELDS) out[field.key] = base[field.key] === null ? '' : String(base[field.key]);
        return out;
    });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function number(value: string): number | null {
        if (!value.trim()) return null;
        const parsed = Number(value);
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
    }

    async function save() {
        if (!name.trim()) return setNameError('What is the food called?');
        setNameError(null);
        setBusy(true);
        setError(null);
        try {
            const parsed = {} as Values;
            for (const field of FIELDS) parsed[field.key] = number(values[field.key]);
            await saveCustomFood({
                id: item?.id,
                name,
                brand: brand || null,
                servingAmount: 1,
                servingUnit: servingUnit || 'serving',
                gramsPerServing: number(grams),
                values: parsed,
            });
            onDone();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <form
            onSubmit={(event) => {
                event.preventDefault();
                void save();
            }}
        >
            <Stack gap="md">
                <div className="food-manual-grid">
                    <FormField label="Name" htmlFor="cfName" error={nameError ?? undefined}>
                        <Input
                            id="cfName"
                            value={name}
                            onChange={(event) => {
                                setName(event.target.value);
                                setNameError(null);
                            }}
                            maxLength={200}
                            required
                        />
                    </FormField>
                    <FormField label="Brand" htmlFor="cfBrand" hint="Optional">
                        <Input id="cfBrand" value={brand} onChange={(event) => setBrand(event.target.value)} maxLength={200} />
                    </FormField>
                </div>
                <div className="food-manual-grid">
                    <FormField label="One serving is called" htmlFor="cfUnit" hint="cup, slice, scoop…">
                        <Input id="cfUnit" value={servingUnit} onChange={(event) => setServingUnit(event.target.value)} maxLength={40} />
                    </FormField>
                    <FormField label="Grams a serving" htmlFor="cfGrams" hint="Optional, so it can be weighed later">
                        <Input id="cfGrams" type="number" min="1" inputMode="decimal" value={grams} onChange={(event) => setGrams(event.target.value)} />
                    </FormField>
                </div>
                <fieldset className="food-fieldset">
                    <legend>Per serving</legend>
                    <div className="food-values-grid">
                        {FIELDS.map((field) => (
                            <FormField key={field.key} label={field.label} htmlFor={`cf-${field.key}`}>
                                <Input
                                    id={`cf-${field.key}`}
                                    type="number"
                                    min="0"
                                    step="any"
                                    inputMode="decimal"
                                    value={values[field.key]}
                                    onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
                                />
                            </FormField>
                        ))}
                    </div>
                    <p className="muted">
                        Leave anything blank that the label doesn't give. A blank is counted as “not said”, not as zero, so the totals stay honest.
                    </p>
                    <p className="food-preview">
                        {formatValue('kcal', number(values.kcal))} · {formatValue('protein', number(values.protein))} protein
                    </p>
                </fieldset>

                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="ghost">Cancel</Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        {item ? 'Save' : 'Save this food'}
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
