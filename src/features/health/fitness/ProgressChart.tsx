import { useState } from 'react';
import { localDay } from '../../../lib/dates';
import { BarList } from '../../trends/charts';
import { formatVolume, formatMinutes, weeklySeries, type SessionLike } from './workoutMath';

/**
 * Sessions and volume, week by week (health_fitness_phase80).
 *
 * Reuses the Trends bar list rather than a second chart library: these are
 * figures a person reads, and a ranked list with the number written out is
 * readable, printable and needs no colour legend. The switch is which figure
 * the bars show.
 */
export function ProgressChart({ sessions }: { sessions: SessionLike[] }) {
    const [measure, setMeasure] = useState<'volume' | 'minutes' | 'sessions'>('volume');
    const endDay = sessions[0]?.day ?? localDay(new Date());
    // All eight weeks, empty ones included: a quiet week is information too
    const weeks = weeklySeries(sessions, 8, endDay);

    if (sessions.length === 0) {
        return <p className="muted">Log a workout and its week appears here.</p>;
    }

    const rows = weeks.map((week) => ({
        key: week.start,
        label: week.label,
        value: measure === 'volume' ? week.volume : measure === 'minutes' ? week.minutes : week.sessions,
        note:
            measure === 'volume'
                ? `${week.sessions} session${week.sessions === 1 ? '' : 's'}`
                : measure === 'minutes'
                  ? `${week.sessions} session${week.sessions === 1 ? '' : 's'}`
                  : undefined,
    }));

    return (
        <div className="fitness-progress">
            <div className="fitness-toggle" role="group" aria-label="What the bars show">
                {(
                    [
                        ['volume', 'Volume'],
                        ['minutes', 'Minutes'],
                        ['sessions', 'Sessions'],
                    ] as const
                ).map(([key, label]) => (
                    <button
                        key={key}
                        type="button"
                        className="fitness-toggle__button"
                        aria-pressed={measure === key}
                        onClick={() => setMeasure(key)}
                    >
                        {label}
                    </button>
                ))}
            </div>
            <BarList
                rows={rows}
                format={(value) =>
                    measure === 'volume' ? formatVolume(value) : measure === 'minutes' ? formatMinutes(value) : String(value)
                }
                color="var(--chart-1)"
            />
            <p className="muted fitness-progress__note">
                Volume is sets × reps × weight, so bodyweight work adds nothing: a hard week of push-ups can look quiet. Last eight weeks.
            </p>
        </div>
    );
}
