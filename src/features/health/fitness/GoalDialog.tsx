import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { Alert, Button, DialogCloseButton, FormField, Input, Select, Stack } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { localDay } from '../../../lib/dates';
import { saveGoal, type Goal } from './fitnessApi';
import { GOAL_KINDS, type GoalKind } from './workoutMath';

/** Adding a goal, or changing one. A goal is what the person typed, nothing inferred. */
export function GoalDialog({
    goal,
    open: controlledOpen,
    onOpenChange: controlledChange,
    trigger,
}: {
    goal?: Goal;
    open?: boolean;
    onOpenChange?: (open: boolean) => void;
    trigger?: React.ReactNode;
}) {
    const [ownOpen, setOwnOpen] = useState(false);
    const open = controlledOpen ?? ownOpen;
    const setOpen = controlledChange ?? setOwnOpen;

    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}
            <Dialog.Portal>
                <Dialog.Overlay className="dialog-overlay" />
                <Dialog.Content className="dialog dialog--with-close">
                    <DialogCloseButton />
                    <Dialog.Title className="dialog__title">{goal ? 'Edit goal' : 'A goal of your own'}</Dialog.Title>
                    <Dialog.Description className="dialog__description">
                        Anything you want to keep an eye on. Only you see it unless you share your goals.
                    </Dialog.Description>
                    {open && <GoalForm goal={goal} onDone={() => setOpen(false)} />}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function GoalForm({ goal, onDone }: { goal?: Goal; onDone: () => void }) {
    const [kind, setKind] = useState<GoalKind>(goal?.kind ?? 'habit');
    const [title, setTitle] = useState(goal?.title ?? '');
    const [start, setStart] = useState(goal?.startValue?.toString() ?? '');
    const [current, setCurrent] = useState(goal?.currentValue?.toString() ?? '');
    const [target, setTarget] = useState(goal?.targetValue?.toString() ?? '');
    const [unit, setUnit] = useState(goal?.targetUnit ?? GOAL_KINDS.find((item) => item.key === (goal?.kind ?? 'habit'))?.unit ?? '');
    const [date, setDate] = useState(goal?.targetDate ?? '');
    const [notes, setNotes] = useState(goal?.notes ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [titleError, setTitleError] = useState<string | null>(null);

    function parse(value: string): number | null {
        if (!value.trim()) return null;
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : null;
    }

    async function save() {
        if (!title.trim()) return setTitleError('What is the goal?');
        setTitleError(null);
        setBusy(true);
        setError(null);
        try {
            await saveGoal({
                id: goal?.id,
                kind,
                title,
                startValue: parse(start),
                currentValue: parse(current),
                targetValue: parse(target),
                targetUnit: unit || null,
                targetDate: date || null,
                notes,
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
                <div className="fitness-grid">
                    <FormField label="Kind" htmlFor="goalKind">
                        <Select
                            id="goalKind"
                            value={kind}
                            onChange={(event) => {
                                const next = event.target.value as GoalKind;
                                setKind(next);
                                const suggested = GOAL_KINDS.find((item) => item.key === next)?.unit;
                                if (!unit && suggested) setUnit(suggested);
                            }}
                        >
                            {GOAL_KINDS.map((item) => (
                                <option key={item.key} value={item.key}>
                                    {item.label}
                                </option>
                            ))}
                        </Select>
                    </FormField>
                    <FormField label="The goal" htmlFor="goalTitle" error={titleError ?? undefined}>
                        <Input
                            id="goalTitle"
                            value={title}
                            onChange={(event) => {
                                setTitle(event.target.value);
                                setTitleError(null);
                            }}
                            maxLength={120}
                            required
                        />
                    </FormField>
                </div>
                <div className="fitness-grid">
                    <FormField label="Start" htmlFor="goalStart" hint="Where it was when you began">
                        <Input id="goalStart" type="number" step="any" inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} />
                    </FormField>
                    <FormField label="Now" htmlFor="goalCurrent">
                        <Input id="goalCurrent" type="number" step="any" inputMode="decimal" value={current} onChange={(e) => setCurrent(e.target.value)} />
                    </FormField>
                    <FormField label="Target" htmlFor="goalTarget">
                        <Input id="goalTarget" type="number" step="any" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
                    </FormField>
                    <FormField label="Unit" htmlFor="goalUnit" hint="kg, cm, min…">
                        <Input id="goalUnit" value={unit} onChange={(event) => setUnit(event.target.value)} maxLength={20} />
                    </FormField>
                    <FormField label="By when" htmlFor="goalDate" hint="Optional">
                        <Input id="goalDate" type="date" value={date} min={localDay(new Date())} onChange={(event) => setDate(event.target.value)} />
                    </FormField>
                </div>
                <FormField label="Notes" htmlFor="goalNotes" hint="Optional">
                    <Input id="goalNotes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={1000} />
                </FormField>
                <p className="muted">
                    Veldrune won’t suggest a rate or a deadline. A goal is a direction you chose, and it can be changed whenever you like.
                </p>
                {error && <Alert tone="error">{error}</Alert>}
                <div className="dialog__actions">
                    <Dialog.Close asChild>
                        <Button variant="ghost">Cancel</Button>
                    </Dialog.Close>
                    <Button type="submit" loading={busy}>
                        {goal ? 'Save' : 'Add this goal'}
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
