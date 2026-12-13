import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Caps, Card, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { cn } from '../../lib/cn';
import { formatAmount, MULTIPLIERS, undoCooking, type PantryCook } from './cookingApi';

const dayFormat = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

/** "Today, 6:40 PM", "Yesterday, 12:05 PM" or "Sat, Nov 28" */
function formatWhen(iso: string): string {
    const when = new Date(iso);
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const days = Math.floor((startOfToday.getTime() - when.getTime()) / 86_400_000) + 1;
    if (when >= startOfToday) return `Today, ${timeFormat.format(when)}`;
    if (days === 1) return `Yesterday, ${timeFormat.format(when)}`;
    return dayFormat.format(when);
}

interface RecentlyMadeProps {
    householdId: string;
    cooks: PantryCook[];
    names: Map<string, string>;
    myPersonId: string | null;
    canManage: boolean;
}

/** What recipes took from the pantry in the last 30 days, with undo. */
export function RecentlyMade({ householdId, cooks, names, myPersonId, canManage }: RecentlyMadeProps) {
    const [busyId, setBusyId] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    async function handleUndo(cook: PantryCook) {
        setBusyId(cook.id);
        setError(null);
        try {
            await undoCooking(householdId, cook.id);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusyId(null);
        }
    }

    return (
        <Card>
            <Stack gap="md">
                <header className="page-heading">
                    <Caps className="eyebrow">From the kitchen</Caps>
                    <h3>Recently made</h3>
                </header>

                {error && <Alert tone="error">{error}</Alert>}

                {cooks.length === 0 ? (
                    <p className="muted">
                        Nothing yet. Press We made this on a recipe and what it used comes out of the pantry.
                    </p>
                ) : (
                    <ul className="list-reset cooked-list">
                        {cooks.map((cook) => {
                            const undone = cook.undone_at !== null;
                            const canUndo = !undone && (cook.cooked_by === myPersonId || canManage);
                            const amount = MULTIPLIERS.find((m) => m.value === Number(cook.multiplier));
                            const who = cook.cooked_by ? names.get(cook.cooked_by) : undefined;

                            return (
                                <li key={cook.id} className={cn('cooked', undone && 'cooked--undone')}>
                                    <div className="cooked__head">
                                        <span className="cooked__title">
                                            {cook.recipe_id ? (
                                                <Link to={`/h/${householdId}/kitchen/${cook.recipe_id}`} className="link">
                                                    {cook.recipe_title}
                                                </Link>
                                            ) : (
                                                cook.recipe_title
                                            )}
                                        </span>
                                        <span className="muted cooked__meta">
                                            {[
                                                formatWhen(cook.cooked_at),
                                                who,
                                                Number(cook.multiplier) !== 1 ? amount?.label.toLowerCase() : null,
                                                undone ? 'undone' : null,
                                            ]
                                                .filter(Boolean)
                                                .join(' · ')}
                                        </span>
                                        {canUndo && (
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                loading={busyId === cook.id}
                                                onClick={() => void handleUndo(cook)}
                                            >
                                                Undo
                                            </Button>
                                        )}
                                    </div>
                                    {cook.pantry_usage.length > 0 ? (
                                        <ul className="list-reset cooked__usage">
                                            {cook.pantry_usage.map((use) => (
                                                <li key={use.id}>
                                                    <span>{use.item_name}</span>
                                                    <span className="cooked__amount">
                                                        −{formatAmount(use.amount_used)} {use.unit}
                                                        <span className="muted">
                                                            {' '}
                                                            ({formatAmount(use.quantity_before)} → {formatAmount(use.quantity_after)})
                                                        </span>
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    ) : (
                                        <p className="muted cooked__none">Nothing was taken from the pantry.</p>
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </Stack>
        </Card>
    );
}
