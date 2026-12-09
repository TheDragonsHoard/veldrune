import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Stack } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { MEALS, MEAL_LABELS, readTarget, type MealKey } from './foodMath';
import { saveHealthSettings, useHealthSettings, type HealthSettings } from '../healthSettingsApi';
import { SUPPORT_RESOURCES } from '../safety';

/**
 * Daily targets, and the switch that hides them (health_nutrition_journal_phase79).
 *
 * The targets are the person's own: Veldrune never works out a deficit or a
 * rate of loss, and it never changes them by itself. The switch beneath the
 * fields is the whole safety rule — self-report only, no log is ever read to
 * decide whether to hide a number.
 */
export function TargetsDialog({ trigger }: { trigger: React.ReactNode }) {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">Daily targets</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        A reference to compare with, if you want one. Leave any of them blank.
                    </Dialog.Description>
                    {open && <TargetsBody onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

/** The form starts from the saved settings, so it is mounted only once they're here. */
function TargetsBody({ onDone }: { onDone: () => void }) {
    const { settings, loading } = useHealthSettings();
    if (loading || !settings) return <p className="muted">Loading your targets…</p>;
    return <TargetsForm settings={settings} onDone={onDone} />;
}

function TargetsForm({ settings, onDone }: { settings: HealthSettings; onDone: () => void }) {
    const [calories, setCalories] = useState(settings.targets.calories?.toString() ?? '');
    const [protein, setProtein] = useState(settings.targets.proteinG?.toString() ?? '');
    const [carbs, setCarbs] = useState(settings.targets.carbsG?.toString() ?? '');
    const [fat, setFat] = useState(settings.targets.fatG?.toString() ?? '');
    const [fiber, setFiber] = useState(settings.targets.fiberG?.toString() ?? '');
    const [sodium, setSodium] = useState(settings.targets.sodiumMg?.toString() ?? '');
    const [hidden, setHidden] = useState(settings.targetsHidden);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function save() {
        setBusy(true);
        setError(null);
        try {
            await saveHealthSettings({
                targetsSource: 'manual',
                targetsHidden: hidden,
                targets: {
                    calories: readTarget(calories),
                    proteinG: readTarget(protein),
                    carbsG: readTarget(carbs),
                    fatG: readTarget(fat),
                    fiberG: readTarget(fiber),
                    sodiumMg: readTarget(sodium),
                },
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
                <div className="food-values-grid">
                    <FormField label="Calories a day" htmlFor="targetKcal">
                        <Input id="targetKcal" type="number" min="0" inputMode="numeric" value={calories} onChange={(e) => setCalories(e.target.value)} />
                    </FormField>
                    <FormField label="Protein (g)" htmlFor="targetProtein">
                        <Input id="targetProtein" type="number" min="0" inputMode="numeric" value={protein} onChange={(e) => setProtein(e.target.value)} />
                    </FormField>
                    <FormField label="Carbs (g)" htmlFor="targetCarbs">
                        <Input id="targetCarbs" type="number" min="0" inputMode="numeric" value={carbs} onChange={(e) => setCarbs(e.target.value)} />
                    </FormField>
                    <FormField label="Fat (g)" htmlFor="targetFat">
                        <Input id="targetFat" type="number" min="0" inputMode="numeric" value={fat} onChange={(e) => setFat(e.target.value)} />
                    </FormField>
                    <FormField label="Fibre (g)" htmlFor="targetFiber">
                        <Input id="targetFiber" type="number" min="0" inputMode="numeric" value={fiber} onChange={(e) => setFiber(e.target.value)} />
                    </FormField>
                    <FormField label="Sodium (mg)" htmlFor="targetSodium">
                        <Input id="targetSodium" type="number" min="0" inputMode="numeric" value={sodium} onChange={(e) => setSodium(e.target.value)} />
                    </FormField>
                </div>

                <fieldset className="food-fieldset">
                    <legend>What this page shows</legend>
                    <label className="med-check">
                        <input type="checkbox" checked={hidden} onChange={(event) => setHidden(event.target.checked)} />
                        Don’t show me calorie or weight targets
                    </label>
                    <p className="muted">
                        Your log stays exactly as it is; only the target figures are hidden. Turn this back on whenever you like. This
                        switch is yours alone, and nothing you log can change it.
                    </p>
                    <p className="muted">
                        If numbers like these are hard to see, you don’t have to use them.{' '}
                        <a className="link" href={SUPPORT_RESOURCES[0].href} target="_blank" rel="noreferrer">
                            {SUPPORT_RESOURCES[0].name}
                        </a>{' '}
                        is free and staffed by clinicians.
                    </p>
                </fieldset>

                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="ghost">Cancel</Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        Save
                    </Button>
                </div>
            </Stack>
        </form>
    );
}

/** Shown where targets would be, when the person has hidden them. */
export function HiddenTargetsNote() {
    return (
        <div className="food-hidden-targets">
            <p className="muted">
                You asked not to see calorie or weight targets, so they are hidden. Your log is unchanged.
            </p>
            <TargetsDialog trigger={<Button variant="ghost" size="sm">Show them again</Button>} />
        </div>
    );
}

/** A select of the meals, for the entry editor and the log dialog. */export function MealSelect({
    id,
    value,
    onChange,
}: {
    id: string;
    value: MealKey;
    onChange: (meal: MealKey) => void;
}) {
    return (
        <select id={id} className="input" value={value} onChange={(event) => onChange(event.target.value as MealKey)}>
            {MEALS.map((key) => (
                <option key={key} value={key}>
                    {MEAL_LABELS[key]}
                </option>
            ))}
        </select>
    );
}
