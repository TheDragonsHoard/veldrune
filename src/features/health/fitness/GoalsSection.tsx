import { useState } from 'react';
import { Alert, Button, Spinner, Stat, StatStrip, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { useMyPersonId } from '../../calendar/calendarApi';
import { useAccess } from '../../members/useAccess';
import { saveHealthSettings, useHealthSettings } from '../healthSettingsApi';
import { deleteGoal, useGoals, useHouseholdSummary, type Goal } from './fitnessApi';
import { GoalDialog } from './GoalDialog';
import { GoalRow } from './GoalRow';
import { HouseholdGoalCard } from './HouseholdGoalCard';

/**
 * Goals (health_fitness_phase80).
 *
 * Yours, unless you turn on sharing — then the Host of your household can read
 * them, and nobody else can. The household's shared goal is the one thing a
 * group does together: the Host writes it, everyone joins for themselves.
 *
 * The page never sets a deficit, a rate or a deadline by itself: a goal is what
 * the person typed, and the progress bar only says where it stands.
 *
 * A row, the goal dialog and the household card each have their own file; what
 * is here is the order of the page and the one sharing switch.
 */
export function GoalsSection({ householdId }: { householdId: string }) {
    const { goals, loading, error } = useGoals();
    const { data: me } = useMyPersonId();
    const { settings } = useHealthSettings();
    const { can } = useAccess(householdId);
    const isHost = can('manage_household');
    const { summary } = useHouseholdSummary(householdId, isHost);
    const confirm = useConfirm();

    const [sharingBusy, setSharingBusy] = useState(false);
    const [sharingError, setSharingError] = useState<string | null>(null);
    const [editing, setEditing] = useState<Goal | null>(null);

    const myId = me ?? '';
    const mine = goals.filter((goal) => goal.personId === myId);
    const shared = goals.filter((goal) => goal.personId !== myId);
    const active = mine.filter((goal) => goal.status !== 'done');
    const done = mine.filter((goal) => goal.status === 'done');

    async function toggleSharing(next: boolean) {
        setSharingBusy(true);
        setSharingError(null);
        try {
            await saveHealthSettings({ shareGoals: next });
        } catch (err) {
            setSharingError(getErrorMessage(err));
        } finally {
            setSharingBusy(false);
        }
    }

    async function removeGoal(goal: Goal) {
        if (!(await confirm(`Delete “${goal.title}”? It is only a goal; nothing else changes.`))) return;
        try {
            await deleteGoal(goal.id);
        } catch (err) {
            setSharingError(getErrorMessage(err));
        }
    }

    return (
        <section className="fitness-section" aria-labelledby="goals-title">
            <div className="fitness-head">
                <div>
                    <h2 id="goals-title" className="fitness-head__title">
                        Goals
                    </h2>
                    <p className="muted">Yours alone unless you share them. No target is ever set for you.</p>
                </div>
                <GoalDialog trigger={<Button>New goal</Button>} />
            </div>

            {error && <Alert tone="error">{error}</Alert>}
            {sharingError && <Alert tone="error">{sharingError}</Alert>}

            <label className="med-check">
                <input
                    type="checkbox"
                    checked={settings?.shareGoals ?? false}
                    disabled={sharingBusy || !settings}
                    onChange={(event) => void toggleSharing(event.target.checked)}
                />
                Let the Host of this household see my goals
            </label>

            {isHost && summary && (
                <>
                    <StatStrip>
                        <Stat label="People" value={summary.people} />
                        <Stat label="With goals" value={summary.with_goals} hint="counted, never read" />
                        <Stat label="Workouts this week" value={summary.sessions_this_week} />
                        <Stat label="Household goals" value={summary.household_goals} />
                    </StatStrip>
                    <p className="muted fitness-note">
                        Counts only: the Host never sees a goal’s title, a weight or an exercise unless that person shares their goals.
                    </p>
                </>
            )}

            {loading && goals.length === 0 && <Spinner />}

            {!loading && active.length === 0 && (
                <div className="fitness-empty">
                    <p className="fitness-empty__title">No goals yet.</p>
                    <p className="muted">A goal can be anything you want to keep an eye on: a weight, a lift, a habit.</p>
                </div>
            )}

            {active.length > 0 && (
                <ul className="list-reset goal-list">
                    {active.map((goal) => (
                        <GoalRow key={goal.id} goal={goal} onEdit={() => setEditing(goal)} onDelete={() => void removeGoal(goal)} />
                    ))}
                </ul>
            )}

            {done.length > 0 && (
                <>
                    <h3 className="fitness-panel__title">Done</h3>
                    <ul className="list-reset goal-list">
                        {done.map((goal) => (
                            <GoalRow key={goal.id} goal={goal} onDelete={() => void removeGoal(goal)} done />
                        ))}
                    </ul>
                </>
            )}

            {shared.length > 0 && (
                <>
                    <h3 className="fitness-panel__title">Shared with you</h3>
                    <ul className="list-reset goal-list">
                        {shared.map((goal) => (
                            <GoalRow key={goal.id} goal={goal} shared />
                        ))}
                    </ul>
                </>
            )}

            <HouseholdGoalCard householdId={householdId} isHost={isHost} />

            {editing && (
                <GoalDialog
                    goal={editing}
                    open
                    onOpenChange={(open) => {
                        if (!open) setEditing(null);
                    }}
                />
            )}
        </section>
    );
}
