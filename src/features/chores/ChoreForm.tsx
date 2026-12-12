import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Input, Select, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import {
    FREQUENCY_LABELS,
    WEEKDAY_LABELS,
    type ChoreDefinition,
    type ChoreInput,
    type Frequency,
} from './choreApi';

interface ChoreFormProps {
    initial: ChoreDefinition | null;
    onSave: (input: ChoreInput) => Promise<void>;
    onCancel: () => void;
}

export function ChoreForm({ initial, onSave, onCancel }: ChoreFormProps) {
    const [title, setTitle] = useState(initial?.title ?? '');
    const [titleError, setTitleError] = useState<string | null>(null);
    const [description, setDescription] = useState(initial?.description ?? '');
    const [frequency, setFrequency] = useState<Frequency>(initial?.frequency ?? 'weekly');
    const [weekdays, setWeekdays] = useState<number[]>(initial?.weekdays ?? []);
    const [monthDay, setMonthDay] = useState(initial?.month_day ? String(initial.month_day) : '1');
    const [minutes, setMinutes] = useState(initial?.minutes ? String(initial.minutes) : '');
    const [active, setActive] = useState(initial?.active ?? true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function toggleDay(day: number, checked: boolean) {
        setWeekdays((prev) =>
            checked ? [...new Set([...prev, day])].sort((a, b) => a - b) : prev.filter((d) => d !== day),
        );
    }

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError(null);

        if (!title.trim()) {
            setTitleError('Give the chore a name.');
            return;
        }
        setTitleError(null);

        setBusy(true);
        try {
            await onSave({
                id: initial?.id ?? null,
                title: title.trim(),
                description: description.trim(),
                frequency,
                weekdays,
                monthDay: frequency === 'monthly' ? Number(monthDay) : null,
                minutes: minutes === '' ? null : Number(minutes),
                active,
            });
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <form className="chore-form" onSubmit={handleSubmit}>
            <Stack gap="md">
                {error && <Alert tone="error">{error}</Alert>}

                <div className="chore-form__grid">
                    <FormField label="Chore" htmlFor="choreTitle" error={titleError ?? undefined}>
                        <Input
                            id="choreTitle"
                            required
                            maxLength={120}
                            placeholder="Clean the bathroom"
                            value={title}
                            onChange={(e) => {
                                setTitle(e.target.value);
                                setTitleError(null);
                            }}
                        />
                    </FormField>

                    <FormField label="How often" htmlFor="choreFrequency">
                        <Select
                            id="choreFrequency"
                            value={frequency}
                            onChange={(e) => setFrequency(e.target.value as Frequency)}
                        >
                            {(Object.keys(FREQUENCY_LABELS) as Frequency[]).map((key) => (
                                <option key={key} value={key}>
                                    {FREQUENCY_LABELS[key]}
                                </option>
                            ))}
                        </Select>
                    </FormField>

                    {frequency === 'monthly' && (
                        <FormField label="Day of the month" htmlFor="choreMonthDay" hint="1 to 28">
                            <Input
                                id="choreMonthDay"
                                type="number"
                                min={1}
                                max={28}
                                value={monthDay}
                                onChange={(e) => setMonthDay(e.target.value)}
                            />
                        </FormField>
                    )}

                    <FormField label="Minutes" htmlFor="choreMinutes" hint="Optional">
                        <Input
                            id="choreMinutes"
                            type="number"
                            min={1}
                            value={minutes}
                            onChange={(e) => setMinutes(e.target.value)}
                        />
                    </FormField>
                </div>

                {frequency === 'weekly' && (
                    <FormField label="Days" htmlFor="choreDays" hint="Leave all unchecked to do it once a week on any day.">
                        <div id="choreDays" className="weekday-picker">
                            {WEEKDAY_LABELS.map((label, index) => (
                                <label key={label}>
                                    <input
                                        type="checkbox"
                                        checked={weekdays.includes(index)}
                                        onChange={(e) => toggleDay(index, e.target.checked)}
                                    />
                                    {label}
                                </label>
                            ))}
                        </div>
                    </FormField>
                )}

                <FormField label="Notes" htmlFor="choreDescription" hint="Optional">
                    <Input
                        id="choreDescription"
                        maxLength={500}
                        placeholder="Use the green bottle and the back brush"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                    />
                </FormField>

                <label className="share-option">
                    <input
                        type="checkbox"
                        checked={active}
                        onChange={(e) => setActive(e.target.checked)}
                    />
                    <span>Include in schedules</span>
                </label>

                <div className="row">
                    <Button type="submit" loading={busy}>
                        {initial ? 'Save changes' : 'Add chore'}
                    </Button>
                    <Button variant="ghost" onClick={onCancel}>
                        Cancel
                    </Button>
                </div>
            </Stack>
        </form>
    );
}
