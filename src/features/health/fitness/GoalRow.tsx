import { useState } from 'react';
import { Alert, Button, Input, useConfirm } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { formatMonthDayYear } from '../../../lib/dates';
import { completeGoal, setGoalProgress, type Goal } from './fitnessApi';
import { GOAL_KINDS, goalProgress, goalState } from './workoutMath';

/** One goal: where it stands, a bar to its target, and what can be done with it. */
export function GoalRow({
    goal,
    onEdit,
    onDelete,
    done = false,
    shared = false,
}: {
    goal: Goal;
    onEdit?: () => void;
    onDelete?: () => void;
    done?: boolean;
    shared?: boolean;
}) {
    const confirm = useConfirm();
    const [updating, setUpdating] = useState(false);
    const [value, setValue] = useState(goal.currentValue?.toString() ?? '');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const percent = goalProgress(goal.startValue, goal.currentValue, goal.targetValue);
    const kind = GOAL_KINDS.find((item) => item.key === goal.kind)?.label ?? 'Goal';

    async function saveProgress() {
        const parsed = value.trim() ? Number(value) : null;
        if (parsed !== null && !Number.isFinite(parsed)) return setError('That is not a number.');
        setBusy(true);
        setError(null);
        try {
            await setGoalProgress(goal.id, parsed);
            setUpdating(false);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <li className={done ? 'goal-row goal-row--done' : 'goal-row'}>
            <div className="goal-row__head">
                <div>
                    <p className="goal-row__title">{goal.title}</p>
                    <p className="muted goal-row__meta">
                        {kind}
                        {goal.targetDate ? ` · by ${formatMonthDayYear(goal.targetDate)}` : ''} · {goalState({
                            start_value: goal.startValue,
                            current_value: goal.currentValue,
                            target_value: goal.targetValue,
                            target_unit: goal.targetUnit,
                        })}
                    </p>
                </div>
                {percent !== null && !shared && (
                    <span className="goal-row__percent" aria-hidden="true">
                        {percent}%
                    </span>
                )}
            </div>

            {percent !== null && (
                <div
                    className="goal-row__bar"
                    role="img"
                    aria-label={`${goal.title}: ${percent} per cent of the way to its target`}
                >
                    <span style={{ width: `${percent}%` }} />
                </div>
            )}

            {goal.notes && <p className="muted goal-row__notes">{goal.notes}</p>}
            {error && <Alert tone="error">{error}</Alert>}

            {!shared && (
                <div className="goal-row__actions">
                    {!done && (
                        <>
                            {updating ? (
                                <span className="goal-row__update">
                                    <Input
                                        aria-label="Where it stands now"
                                        type="number"
                                        step="any"
                                        inputMode="decimal"
                                        value={value}
                                        onChange={(event) => setValue(event.target.value)}
                                    />
                                    <Button size="sm" loading={busy} onClick={() => void saveProgress()}>
                                        Save
                                    </Button>
                                    <Button size="sm" variant="ghost" onClick={() => setUpdating(false)}>
                                        Cancel
                                    </Button>
                                </span>
                            ) : (
                                <Button size="sm" variant="ghost" onClick={() => setUpdating(true)}>
                                    Update progress
                                </Button>
                            )}
                            <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                    void (async () => {
                                        if (!(await confirm(`Mark “${goal.title}” done?`))) return;
                                        try {
                                            await completeGoal(goal.id);
                                        } catch (err) {
                                            setError(getErrorMessage(err));
                                        }
                                    })()
                                }
                            >
                                Mark done
                            </Button>
                        </>
                    )}
                    {onEdit && (
                        <Button size="sm" variant="ghost" onClick={onEdit}>
                            Edit
                        </Button>
                    )}
                    {onDelete && (
                        <Button size="sm" variant="ghost" onClick={onDelete}>
                            Delete
                        </Button>
                    )}
                </div>
            )}
        </li>
    );
}
