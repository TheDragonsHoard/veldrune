import { useState } from 'react';
import { Alert, Button, useConfirm } from '../../../components/ui';
import { ChevronDownIcon } from '../../../components/icons';
import { getErrorMessage } from '../../../lib/auth';
import { formatMonthDay } from '../../../lib/dates';
import { deleteRoutine, deleteSession, type Routine, type Session } from './fitnessApi';
import { describeSet, FELT_LABELS, formatMinutes, formatVolume, routineDays, sessionVolume } from './workoutMath';

/** One saved routine, folded away until opened. */
export function RoutineCard({ routine }: { routine: Routine }) {
    const confirm = useConfirm();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const days = routineDays(routine.items);

    async function remove() {
        if (!(await confirm(`Delete the routine “${routine.name}”? Workouts you logged stay.`))) return;
        setBusy(true);
        try {
            await deleteRoutine(routine.id);
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(false);
        }
    }

    return (
        <li className="routine">
            <details>
                <summary className="routine__summary">
                    <ChevronDownIcon className="routine__caret" />
                    <span className="routine__name">{routine.name}</span>
                    <span className="muted routine__meta">
                        {routine.daysPerWeek} {routine.daysPerWeek === 1 ? 'day' : 'days'} a week · {formatMinutes(routine.minutes)} a
                        session
                    </span>
                </summary>
                <div className="routine__body">
                    {days.length === 0 && <p className="muted">This routine has no exercises yet.</p>}
                    {days.map((day) => (
                        <div key={day.day} className="routine__day">
                            <p className="routine__day-title">Day {day.day + 1}</p>
                            <ul className="list-reset routine__items">
                                {day.items.map((item) => (
                                    <li key={item.id ?? `${day.day}-${item.position}`} className="routine__item">
                                        <span>{item.exerciseName}</span>
                                        <span className="muted">{describeSet(item)}</span>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    ))}
                    <div className="routine__actions">
                        {routine.source === 'gymfit' && (
                            <p className="muted routine__credit">
                                Exercise data by{' '}
                                <a className="link" href="https://gymfit-api.com" target="_blank" rel="noreferrer">
                                    GymFit
                                </a>
                            </p>
                        )}
                        <Button variant="ghost" size="sm" loading={busy} onClick={() => void remove()}>
                            Delete routine
                        </Button>
                    </div>
                    {error && <Alert tone="error">{error}</Alert>}
                </div>
            </details>
        </li>
    );
}

/** One logged workout, newest first, with its volume and how it felt. */
export function SessionRow({ session }: { session: Session }) {
    const confirm = useConfirm();
    const [error, setError] = useState<string | null>(null);
    const volume = sessionVolume(session.sets);

    return (
        <li className="session">
            <div>
                <p className="session__name">{session.name}</p>
                <p className="muted session__meta">
                    {formatMonthDay(session.day)} · {formatMinutes(session.minutes)}
                    {volume > 0 ? ` · ${formatVolume(volume)}` : ''}
                    {session.felt ? ` · ${FELT_LABELS[session.felt]}` : ''}
                </p>
            </div>
            <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                    void (async () => {
                        if (!(await confirm('Delete this workout?'))) return;
                        try {
                            await deleteSession(session.id);
                        } catch (err) {
                            setError(getErrorMessage(err));
                        }
                    })()
                }
            >
                Delete
            </Button>
            {error && <Alert tone="error">{error}</Alert>}
        </li>
    );
}
