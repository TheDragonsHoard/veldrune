import { formatMomentTime, formatMonthDay, formatMonthDayYear, formatTime } from '../../../lib/dates';
import type { HealthEntryKind } from '../healthJournalApi';

/** What the in-place editor changes on an entry. */
export interface EntryInput {
    kind: HealthEntryKind;
    day: string;
    title: string;
    details: string;
    eventId: string | null;
    medicationId: string | null;
}

export const KINDS: { key: HealthEntryKind; label: string }[] = [
    { key: 'episode', label: 'Something that happened' },
    { key: 'note', label: 'Note' },
    { key: 'question', label: 'To ask the doctor' },
];

/** The kinds of doctor offered when adding an appointment; the calendar has no column for it. */
export const DOCTOR_KINDS = [
    'Primary care',
    'Pediatrician',
    'Dentist',
    'Eye doctor',
    'Dermatologist',
    'Cardiologist',
    'Neurologist',
    'Orthopedist',
    "Women's health",
    'Mental health',
    'Ear, nose and throat',
    'Allergist',
    'Gastroenterologist',
    'Endocrinologist',
    'Urologist',
    'Foot doctor',
    'Physical therapy',
    'Chiropractor',
];

/** "Dec 6, 2026". The days in the journal are already local YYYY-MM-DD. */
export function dayLabel(day: string): string {
    return formatMonthDayYear(day);
}

/** "Dec 9, 10:00 AM", a visit's moment in the reader's clock. */
export function timeLabel(startsAt: string): string {
    return `${formatMonthDay(startsAt)}, ${formatMomentTime(startsAt)}`;
}

/** "09:00" as the reader's clock: "9:00 AM". */
export function clockTime(time: string): string {
    return formatTime(time);
}
