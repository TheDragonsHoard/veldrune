import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Alert, Button } from '../../components/ui';
import { cn } from '../../lib/cn';
import { getErrorMessage } from '../../lib/auth';
import { pageVariants } from '../../lib/motion';
import {
    setEventShare,
    type CalendarEvent,
    type HouseholdMember,
    type SyncResult,
} from './calendarApi';

interface EventShareMenuProps {
    event: CalendarEvent;
    members: HouseholdMember[];
    sharedPersonIds: Set<string>;
    myPersonId: string | null;
    onChanged: () => Promise<void>;
}

interface Note {
    text: string;
    tone: 'success' | 'info' | 'error';
}

function describeResult(result: SyncResult, members: HouseholdMember[]): Note {
    const name = members.find((m) => m.person_id === result.personId)?.display_name ?? 'This person';

    if (result.status === 'synced') {
        return { text: `Added to ${name}'s Google Calendar.`, tone: 'success' };
    }
    if (result.status === 'removed') {
        return { text: `Removed from ${name}'s Google Calendar.`, tone: 'info' };
    }
    if (result.status === 'not_connected') {
        return {
            text: `${name} hasn't connected Google Calendar, so this can't reach them there yet.`,
            tone: 'info',
        };
    }
    return {
        text: `Couldn't update ${name}'s Google Calendar. ${result.message ?? ''}`.trim(),
        tone: 'error',
    };
}

export function EventShareMenu({
                                   event,
                                   members,
                                   sharedPersonIds,
                                   myPersonId,
                                   onChanged,
                               }: EventShareMenuProps) {
    const [open, setOpen] = useState(false);
    const [pendingId, setPendingId] = useState<string | null>(null);
    const [notes, setNotes] = useState<Note[]>([]);
    const [error, setError] = useState<string | null>(null);

    async function handleToggle(member: HouseholdMember, shared: boolean) {
        setPendingId(member.person_id);
        setError(null);
        setNotes([]);
        try {
            const results = await setEventShare(event.id, member.person_id, shared);
            setNotes(results.map((r) => describeResult(r, members)));
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            // Refresh even on failure, since the share may have been saved before the push failed
            await onChanged();
            setPendingId(null);
        }
    }

    return (
        <div className="share-menu">
            <Button
                variant="ghost"
                size="sm"
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
            >
                {open ? 'Done' : 'Share to Google'}
            </Button>

            <AnimatePresence initial={false}>
                {open && (
                    <motion.div
                        key="share-panel"
                        className="share-menu__panel"
                        variants={pageVariants}
                        initial="initial"
                        animate="animate"
                        exit="exit"
                    >
                        <ul className="share-menu__list list-reset">
                            {members.map((member) => {
                                const checked = sharedPersonIds.has(member.person_id);
                                const unavailable = !member.has_calendar && !checked;

                                return (
                                    <li key={member.person_id}>
                                        <label
                                            className={cn('share-option', unavailable && 'share-option--disabled')}
                                        >
                                            <input
                                                type="checkbox"
                                                checked={checked}
                                                disabled={pendingId !== null || unavailable}
                                                onChange={(e) => handleToggle(member, e.target.checked)}
                                            />
                                            <span>
                        {member.display_name}
                                                {member.person_id === myPersonId ? ' (you)' : ''}
                      </span>
                                            {!member.has_calendar && (
                                                <span className="share-option__hint">Not connected</span>
                                            )}
                                        </label>
                                    </li>
                                );
                            })}
                        </ul>

                        {error && <Alert tone="error">{error}</Alert>}

                        {notes.length > 0 && (
                            <div className="share-menu__notes">
                                {notes.map((note) => (
                                    <Alert key={note.text} tone={note.tone}>
                                        {note.text}
                                    </Alert>
                                ))}
                            </div>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
