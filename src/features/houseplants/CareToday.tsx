import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Row, RowList, Spinner } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { revealRow } from '../../lib/listReveal';
import { logCare, usePlantPeople, useHouseplants } from './houseplantApi';
import { careLabel, dueToday, plantName } from './houseplantMath';
import { PlantWeatherTips } from './PlantWeatherTips';
import { localDay } from '../../lib/dates';

interface Props {
    householdId: string;
    /** On the overview: a compact heading and a link to the Houseplants tab. */
    compact?: boolean;
}

/**
 * Houseplant care due today or late, with Done for each. Shown on the
 * overview's Today panel and at the top of Garden > Houseplants; both use the
 * design system's ruled rows.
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
        <section className={compact ? 'dash-block care-today' : 'section care-today'} aria-labelledby={compact ? 'today-plants' : 'care-today'}>
            {compact ? (
                <div className="dash-head">
                    <h3 id="today-plants" className="dash-head__title">
                        Houseplant care
                    </h3>
                    <Link to={`/h/${householdId}/plants`} className="link dash-head__more">
                        All houseplants
                    </Link>
                </div>
            ) : (
                <div className="section-head">
                    <h2 id="care-today" className="section-head__title">
                        Needs care today
                    </h2>
                    {due.length > 0 && <span className="section-head__figure">{due.length}</span>}
                </div>
            )}
            {compact && <PlantWeatherTips householdId={householdId} compact />}
            {loading && plants.length === 0 ? (
                <Spinner />
            ) : due.length === 0 ? (
                <p className="empty-line">{plants.length ? 'Nothing needs doing today.' : 'No houseplants yet.'}</p>
            ) : (
                <RowList>
                    {due.map(({ routine, plant, late }) => {
                        const meta = [
                            plant.room,
                            late > 0 ? (late === 1 ? '1 day late' : `${late} days late`) : null,
                            routine.assigned_to ? (names.get(routine.assigned_to) ?? 'Someone') : null,
                        ]
                            .filter(Boolean)
                            .join(' · ');

                        return (
                            <Row
                                key={routine.id}
                                ref={revealRow}
                                title={
                                    <>
                                        <strong>{careLabel(routine)}</strong>{' '}
                                        <Link to={`/h/${householdId}/plants/${plant.id}`} className="link">
                                            {plantName(plant)}
                                        </Link>
                                    </>
                                }
                                meta={meta || undefined}
                                actions={
                                    <Button
                                        size="sm"
                                        variant="ghost"
                                        loading={busy === routine.id}
                                        disabled={Boolean(busy)}
                                        onClick={() => void done(routine.id)}
                                        aria-label={`${careLabel(routine)} ${plantName(plant)}: done`}
                                    >
                                        Done
                                    </Button>
                                }
                            />
                        );
                    })}
                </RowList>
            )}
            {error && <Alert tone="error">{error}</Alert>}
        </section>
    );
}
