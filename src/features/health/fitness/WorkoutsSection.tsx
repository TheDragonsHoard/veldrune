import { useState } from 'react';
import { Alert, Button, Spinner } from '../../../components/ui';
import { localDay } from '../../../lib/dates';
import { useGoals, useRoutines, useSessions } from './fitnessApi';
import { useMyProfile } from '../healthApi';
import { MeasurementsPanel } from './MeasurementsPanel';
import { ProgressChart } from './ProgressChart';
import { SessionDialog } from './SessionDialog';
import { SuggestDialog } from './SuggestDialog';
import { RoutineCard, SessionRow } from './WorkoutRows';
import { sessionVolume, weekStart } from './workoutMath';
import { workoutNotes } from './workoutNotes';

/**
 * Workouts (health_fitness_phase80).
 *
 * A week can come from GymFit's catalog through health-workouts, or be written
 * by hand. The composed week is Veldrune's own `_shared/workoutPlan.ts`; GymFit
 * supplies exercises, instructions and the credit their terms require.
 *
 * With no GymFit key the Suggest step says so plainly and the by-hand routine
 * still works, so the section is never a dead end.
 *
 * The rows and the two dialogs live beside this file; what stays here is the
 * section's own order: head, worth knowing, routines, sessions, progress.
 */
export function WorkoutsSection() {
    const { routines, loading, error } = useRoutines();
    const { sessions } = useSessions();
    const { goals } = useGoals();
    const { data: profile } = useMyProfile();
    const [suggestOpen, setSuggestOpen] = useState(false);
    const [sessionOpen, setSessionOpen] = useState(false);

    // The week's lines (part 4): a clinician note, a plant-based diet note and the
    // sessions done so far. The protein line needs the food week, so it waits for
    // the suggestion dialog rather than adding a request to this page.
    const weekFrom = weekStart(localDay(new Date()));
    const sessionsThisWeek = sessions.filter((session) => session.day >= weekFrom).length;
    const notes = profile
        ? workoutNotes({ conditions: profile.conditions, diets: profile.diets, goals, sessionsThisWeek })
        : [];

    return (
        <section className="fitness-section" aria-labelledby="workouts-title">
            <div className="fitness-head">
                <div>
                    <h2 id="workouts-title" className="fitness-head__title">
                        Workouts
                    </h2>
                    <p className="muted">A week to follow, and the sessions you actually did. Only you see them.</p>
                </div>
                <div className="fitness-head__actions">
                    <Button variant="secondary" onClick={() => setSuggestOpen(true)}>
                        Suggest a week
                    </Button>
                    <Button onClick={() => setSessionOpen(true)}>Log a workout</Button>
                </div>
            </div>

            {error && <Alert tone="error">{error}</Alert>}

            {notes.length > 0 && (
                <ul className="list-reset fitness-notes" aria-label="Worth knowing">
                    {notes.map((note) => (
                        <li key={note} className="fitness-notes__line">
                            {note}
                        </li>
                    ))}
                </ul>
            )}

            <section className="fitness-panel" aria-labelledby="routines-title">
                <h3 id="routines-title" className="fitness-panel__title">
                    My routines
                </h3>
                {loading && routines.length === 0 && <Spinner />}
                {!loading && routines.length === 0 && (
                    <p className="muted">No routine saved yet. Suggest a week, or build one by hand.</p>
                )}
                <ul className="list-reset fitness-route-list">
                    {routines.map((routine) => (
                        <RoutineCard key={routine.id} routine={routine} />
                    ))}
                </ul>
            </section>

            <section className="fitness-panel" aria-labelledby="sessions-title">
                <h3 id="sessions-title" className="fitness-panel__title">
                    Recent workouts
                </h3>
                {sessions.length === 0 ? (
                    <p className="muted">Nothing logged yet.</p>
                ) : (
                    <ul className="list-reset session-list">
                        {sessions.slice(0, 6).map((session) => (
                            <SessionRow key={session.id} session={session} />
                        ))}
                    </ul>
                )}
            </section>

            <section className="fitness-panel" aria-labelledby="progress-title">
                <h3 id="progress-title" className="fitness-panel__title">
                    Progress
                </h3>
                <ProgressChart
                    sessions={sessions.map((session) => ({
                        day: session.day,
                        minutes: session.minutes,
                        volume: sessionVolume(session.sets),
                    }))}
                />
            </section>

            <MeasurementsPanel />

            <SuggestDialog open={suggestOpen} onOpenChange={setSuggestOpen} />
            <SessionDialog open={sessionOpen} onOpenChange={setSessionOpen} routines={routines} />
        </section>
    );
}
