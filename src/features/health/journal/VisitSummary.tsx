import { useEffect, useRef, useState } from 'react';
import { PrintIcon } from '../../../components/icons';
import { Button, Caps } from '../../../components/ui';
import { formatMonthDayYear } from '../../../lib/dates';
import type { Medication } from '../../meds/medsApi';
import type { HealthAppointment, HealthEntry } from '../healthJournalApi';
import { clockTime, dayLabel, timeLabel } from './journalText';

/**
 * The one-page summary to take to a visit: the open questions, the recent
 * episodes and notes, and the medicines. It prints black on white on its own
 * (health.css), whatever the screen theme.
 */
export function VisitSummary({
    appointment,
    personName,
    entries,
    meds,
    onBack,
}: {
    appointment: HealthAppointment;
    personName: string;
    entries: HealthEntry[];
    meds: Medication[];
    onBack: () => void;
}) {
    const [prepared] = useState(() => formatMonthDayYear(new Date()));
    const headingRef = useRef<HTMLHeadingElement>(null);

    // Opening a summary is a page change for a screen reader: start at its heading.
    useEffect(() => {
        headingRef.current?.focus();
    }, []);
    const questions = entries
        .filter((entry) => entry.kind === 'question' && entry.resolved_at === null)
        .sort((a, b) => Number(b.event_id === appointment.id) - Number(a.event_id === appointment.id));
    const episodes = entries.filter((entry) => entry.kind !== 'question').slice(0, 8);
    const activeMeds = meds.filter((med) => med.active);

    return (
        <article className="health-journal visit-summary" aria-labelledby="visitSummaryTitle">
            <div className="visit-summary__actions">
                <Button variant="ghost" size="sm" onClick={onBack}>
                    Back to the journal
                </Button>
                <Button variant="secondary" size="sm" onClick={() => window.print()}>
                    <PrintIcon /> Print
                </Button>
            </div>
            <header className="visit-summary__head">
                <Caps className="eyebrow">Health visit</Caps>
                <h1 id="visitSummaryTitle" ref={headingRef} tabIndex={-1}>
                    {appointment.title}
                </h1>
                <p>
                    {timeLabel(appointment.starts_at)} · {personName}
                </p>
                <p className="muted">Prepared {prepared}</p>
            </header>

            <section>
                <h3>Questions to ask</h3>
                {questions.length === 0 ? (
                    <p className="muted">No questions written down.</p>
                ) : (
                    <ul className="visit-summary__list">
                        {questions.slice(0, 12).map((entry) => (
                            <li key={entry.id}>
                                <strong>{entry.title}</strong>
                                <span className="muted"> · {dayLabel(entry.occurred_on)}</span>
                                {entry.event_id === appointment.id && <span className="muted"> · for this visit</span>}
                                {entry.details && <p className="health-journal__details">{entry.details}</p>}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section>
                <h3>Recent episodes and notes</h3>
                {episodes.length === 0 ? (
                    <p className="muted">Nothing recorded yet.</p>
                ) : (
                    <ul className="visit-summary__list">
                        {episodes.map((entry) => (
                            <li key={entry.id}>
                                <strong>{entry.title}</strong>
                                <span className="muted"> · {dayLabel(entry.occurred_on)}</span>
                                {entry.details && <p className="health-journal__details">{entry.details}</p>}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section>
                <h3>Medicines</h3>
                {activeMeds.length === 0 ? (
                    <p className="muted">No medicines listed.</p>
                ) : (
                    <ul className="visit-summary__list">
                        {activeMeds.map((med) => (
                            <li key={med.id}>
                                <strong>{med.name}</strong>
                                {med.dose && <span> {med.dose}</span>}
                                {med.times.length > 0 && (
                                    <span className="muted"> · {med.times.map(clockTime).join(', ')}</span>
                                )}
                                {med.instructions && <p className="health-journal__details">{med.instructions}</p>}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <p className="muted visit-summary__note">
                A record to take to the visit, not medical advice. Keep it with you, and ask your doctor about anything
                that worries you.
            </p>
        </article>
    );
}
