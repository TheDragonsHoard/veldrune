import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Spinner } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { logCare, usePlantPeople, useHouseplants } from './houseplantApi';
import { careLabel, dueToday, plantName } from './houseplantMath';
import { PlantWeatherTips } from './PlantWeatherTips';

function localDay(): string {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

interface Props {
    householdId: string;
    /** On the overview: a compact heading and a link to the Houseplants tab. */
    compact?: boolean;
}

/**
 * Houseplant care due today or late, with Done for each. Shown on the
 * overview's Today card and at the top of Garden > Houseplants.
 */
export function CareToday({ householdId, compact = false }: Props) {
    const { plants, care, loading } = useHouseplants(householdId);
    const people = usePlantPeople(householdId);
    const names = useMemo(() => new Map(people.map((p) => [p.person_id, p.display_name])), [people]);
    const today = localDay();
    const due = useMemo(() => dueToday(care, plants, today, plantName), [care, plants, today]);
    const [busy, setBusy] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function done(careId: string) {
        setBusy(careId);
        setError(null);
        try {
            await logCare(householdId, careId, null, null);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    // The overview stays quiet for households without houseplants
    if (compact && !loading && plants.length === 0) return null;

    return (
        <section className="today-section care-today" aria-labelledby={compact ? 'today-plants' : 'care-today'}>
            <div className="today-section__head">
                <h3 id={compact ? 'today-plants' : 'care-today'} className="today-section__title">
                    {compact ? 'Houseplant care' : 'Needs care today'}
                </h3>
                {compact && (
                    <Link to={`/h/${householdId}/plants`} className="link today-section__more">
                        All houseplants
                    </Link>
                )}
            </div>
            {compact && <PlantWeatherTips householdId={householdId} compact />}
            {loading && plants.length === 0 ? (
                <Spinner />
            ) : due.length === 0 ? (
                <p className="muted">{plants.length ? 'Nothing needs doing today.' : 'No houseplants yet.'}</p>
            ) : (
                <ul className="list-reset care-list">
                    {due.map(({ routine, plant, late }) => (
                        <li key={routine.id} className="care-item">
                            <span className="care-item__text">
                                <strong>{careLabel(routine)}</strong>{' '}
                                <Link to={`/h/${householdId}/plants/${plant.id}`} className="link">
                                    {plantName(plant)}
                                </Link>
                                <span className="care-item__meta">
                                    {plant.room ? `${plant.room}` : ''}
                                    {late > 0 ? `${plant.room ? ' · ' : ''}${late === 1 ? '1 day late' : `${late} days late`}` : ''}
                                    {routine.assigned_to ? `${plant.room || late > 0 ? ' · ' : ''}${names.get(routine.assigned_to) ?? 'Someone'}` : ''}
                                </span>
                            </span>
                            <Button
                                size="sm"
                                variant="secondary"
                                loading={busy === routine.id}
                                disabled={Boolean(busy)}
                                onClick={() => void done(routine.id)}
                                aria-label={`${careLabel(routine)} ${plantName(plant)}: done`}
                            >
                                Done
                            </Button>
                        </li>
                    ))}
                </ul>
            )}
            {error && <Alert tone="error">{error}</Alert>}
        </section>
    );
}
