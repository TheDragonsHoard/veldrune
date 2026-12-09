import { useState } from 'react';
import { Alert, Button, FormField, Input, Ledger, Spinner, Stack, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { formatMonthDayYear, localDay } from '../../../lib/dates';
import { deleteMeasurement, saveMeasurement, useMeasurements } from './fitnessApi';
import { useHealthSettings } from '../healthSettingsApi';
import { formatWeight, lbToKg } from './workoutMath';

function number(value: string): number | null {
    if (!value.trim()) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

/**
 * Weight, waist and the rest, kept as a record (health_fitness_phase80).
 *
 * One row a day, editable, and only ever yours. The weight is entered in the
 * person's own units and stored in kilograms, so the figures compare.
 */
export function MeasurementsPanel() {
    const { measurements, loading, error } = useMeasurements();
    const { settings } = useHealthSettings();
    const confirm = useConfirm();
    const units = settings?.unitSystem === 'metric' ? 'metric' : 'imperial';
    const [day, setDay] = useState(localDay(new Date()));
    const [weight, setWeight] = useState('');
    const [waist, setWaist] = useState('');
    const [bodyFat, setBodyFat] = useState('');
    const [restingHr, setRestingHr] = useState('');
    const [busy, setBusy] = useState(false);
    const [saveError, setSaveError] = useState<string | null>(null);

    async function save() {
        setBusy(true);
        setSaveError(null);
        try {
            const weightNumber = number(weight);
            await saveMeasurement({
                day,
                weightKg: weightNumber === null ? null : units === 'imperial' ? lbToKg(weightNumber) : weightNumber,
                waistCm: number(waist),
                bodyFatPct: number(bodyFat),
                restingHr: number(restingHr),
                notes: null,
            });
            setWeight('');
            setWaist('');
            setBodyFat('');
            setRestingHr('');
        } catch (err) {
            setSaveError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    async function remove(id: string) {
        if (!(await confirm('Delete this measurement? It comes off your record.'))) return;
        try {
            await deleteMeasurement(id);
        } catch (err) {
            setSaveError(getErrorMessage(err));
        }
    }

    return (
        <section className="fitness-panel" aria-labelledby="measurements-title">
            <h3 id="measurements-title" className="fitness-panel__title">
                Measurements
            </h3>
            <p className="muted">Only you see these. A weight is recorded in kilograms; you can type pounds.</p>

            {error && <Alert tone="error">{error}</Alert>}
            {saveError && <Alert tone="error">{saveError}</Alert>}

            <Stack gap="md">
                <div className="fitness-grid">
                    <FormField label="Day" htmlFor="measureDay">
                        <Input id="measureDay" type="date" value={day} max={localDay(new Date())} onChange={(event) => setDay(event.target.value)} />
                    </FormField>
                    <FormField label={units === 'metric' ? 'Weight (kg)' : 'Weight (lb)'} htmlFor="measureWeight">
                        <Input id="measureWeight" type="number" min="0" step="0.1" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} />
                    </FormField>
                    <FormField label="Waist (cm)" htmlFor="measureWaist">
                        <Input id="measureWaist" type="number" min="0" step="0.1" inputMode="decimal" value={waist} onChange={(e) => setWaist(e.target.value)} />
                    </FormField>
                    <FormField label="Body fat (%)" htmlFor="measureFat">
                        <Input id="measureFat" type="number" min="0" step="0.1" inputMode="decimal" value={bodyFat} onChange={(e) => setBodyFat(e.target.value)} />
                    </FormField>
                    <FormField label="Resting heart rate" htmlFor="measureHr">
                        <Input id="measureHr" type="number" min="0" inputMode="numeric" value={restingHr} onChange={(e) => setRestingHr(e.target.value)} />
                    </FormField>
                </div>
                <div>
                    <Button loading={busy} onClick={() => void save()}>
                        Save this day
                    </Button>
                </div>
            </Stack>

            {loading && measurements.length === 0 && <Spinner />}
            {measurements.length > 0 && (
                <Ledger
                    caption="Your measurements"
                    className="measurements-table"
                    columns={[
                        { key: 'day', label: 'Day' },
                        { key: 'weight', label: 'Weight', numeric: true },
                        { key: 'waist', label: 'Waist', numeric: true },
                        { key: 'fat', label: 'Body fat', numeric: true },
                        { key: 'hr', label: 'Resting HR', numeric: true },
                        { key: 'actions', label: 'Actions' },
                    ]}
                >
                    {measurements.map((row) => (
                        <tr key={row.id}>
                            <th scope="row">{formatMonthDayYear(row.day)}</th>
                            <td className="ledger__num" data-label="Weight">
                                {formatWeight(row.weightKg, units)}
                            </td>
                            <td className="ledger__num" data-label="Waist">
                                {row.waistCm === null ? '—' : `${row.waistCm} cm`}
                            </td>
                            <td className="ledger__num" data-label="Body fat">
                                {row.bodyFatPct === null ? '—' : `${row.bodyFatPct}%`}
                            </td>
                            <td className="ledger__num" data-label="Resting HR">
                                {row.restingHr === null ? '—' : row.restingHr}
                            </td>
                            <td>
                                <Button variant="ghost" size="sm" onClick={() => void remove(row.id)}>
                                    Delete
                                </Button>
                            </td>
                        </tr>
                    ))}
                </Ledger>
            )}
            {!loading && measurements.length === 0 && <p className="muted">Nothing recorded yet.</p>}
        </section>
    );
}
