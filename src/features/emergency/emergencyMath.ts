/*
  Emergency info cards (emergency_cards_phase56): the card's shape, and the
  small rules the page and the form share. No database import, so tests load it.
*/

import { formatLongDay, localDay } from '../../lib/dates';

/** The blood types emergency_cards.blood_type allows; keep the two in step. */
export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export type BloodType = (typeof BLOOD_TYPES)[number];

/** Contacts, and doctors, per card; emergency_people_ok() allows the same. */
export const MAX_PEOPLE = 6;

/** An emergency contact (phone required) or a doctor (phone optional). */
export interface CardPerson {
    name: string;
    relation?: string | null;
    phone?: string | null;
}

export interface EmergencyCard {
    visibility: 'household' | 'private';
    pronouns: string | null;
    language: string | null;
    communication: string | null;
    date_of_birth: string | null;
    blood_type: BloodType | null;
    organ_donor: boolean | null;
    medical_notes: string | null;
    wishes: string | null;
    hospital: string | null;
    pharmacy: string | null;
    insurance_provider: string | null;
    insurance_member_id: string | null;
    insurance_group: string | null;
    contacts: CardPerson[];
    doctors: CardPerson[];
    show_meds: boolean;
    show_conditions: boolean;
    updated_at?: string;
}

export const EMPTY_CARD: EmergencyCard = {
    visibility: 'household',
    pronouns: null,
    language: null,
    communication: null,
    date_of_birth: null,
    blood_type: null,
    organ_donor: null,
    medical_notes: null,
    wishes: null,
    hospital: null,
    pharmacy: null,
    insurance_provider: null,
    insurance_member_id: null,
    insurance_group: null,
    contacts: [],
    doctors: [],
    show_meds: false,
    show_conditions: false,
};

/** The characters emergency_people_ok() allows in a phone number; keep the two in step. */
const PHONE = /^[0-9+() .x#*-]{3,40}$/;

/** A phone number as a tel: link (digits and a leading +; an extension after x is dialled after a pause). */
export function telHref(phone: string): string {
    const [main, ext] = phone.toLowerCase().split(/x|ext\.?/);
    const digits = main.trim().replace(/(?!^\+)[^\d]/g, '');
    const extDigits = (ext ?? '').replace(/\D/g, '');
    return `tel:${digits}${extDigits ? `,${extDigits}` : ''}`;
}

/** Whole years from a date of birth (YYYY-MM-DD) to today; months under two. */
export function ageText(dob: string, today: Date): string | null {
    const [y, m, d] = dob.split('-').map(Number);
    if (!y || !m || !d) return null;
    let months = (today.getFullYear() - y) * 12 + (today.getMonth() + 1 - m);
    if (today.getDate() < d) months -= 1;
    if (months < 0) return null;
    if (months === 0) return 'Under a month old';
    if (months < 24) return months === 1 ? '1 month old' : `${months} months old`;
    const years = Math.floor(months / 12);
    return `${years} years old`;
}

/** The date as words: "March 3, 2018". Anything else is shown as it came. */
export function dateText(day: string): string {
    const [y, m, d] = day.split('-').map(Number);
    if (!y || !m || !d) return day;
    return formatLongDay(localDay(new Date(y, m - 1, d)));
}

const trimOrNull = (v: string | null | undefined) => {
    const t = (v ?? '').trim();
    return t ? t : null;
};

function cleanPeople(list: CardPerson[]): CardPerson[] {
    return list
        .map((p) => ({ name: p.name.trim(), relation: trimOrNull(p.relation), phone: trimOrNull(p.phone) }))
        .filter((p) => p.name || p.relation || p.phone);
}

/** The card as it will be saved: text trimmed, blank rows dropped. */
export function cleanCard(card: EmergencyCard): EmergencyCard {
    return {
        ...card,
        pronouns: trimOrNull(card.pronouns),
        language: trimOrNull(card.language),
        communication: trimOrNull(card.communication),
        date_of_birth: trimOrNull(card.date_of_birth),
        medical_notes: trimOrNull(card.medical_notes),
        wishes: trimOrNull(card.wishes),
        hospital: trimOrNull(card.hospital),
        pharmacy: trimOrNull(card.pharmacy),
        insurance_provider: trimOrNull(card.insurance_provider),
        insurance_member_id: trimOrNull(card.insurance_member_id),
        insurance_group: trimOrNull(card.insurance_group),
        contacts: cleanPeople(card.contacts),
        doctors: cleanPeople(card.doctors),
    };
}

/** What's wrong with a cleaned card, in words, or null when it can be saved. */
export function cardProblem(card: EmergencyCard, today: string): string | null {
    if (card.date_of_birth && card.date_of_birth > today) return "The date of birth can't be in the future.";
    for (const [list, what] of [
        [card.contacts, 'emergency contact'],
        [card.doctors, 'doctor'],
    ] as const) {
        if (list.length > MAX_PEOPLE) {
            return what === 'emergency contact' ? `Up to ${MAX_PEOPLE} emergency contacts.` : `Up to ${MAX_PEOPLE} doctors.`;
        }
        for (const p of list) {
            if (!p.name) return `Each ${what} needs a name.`;
            if (what === 'emergency contact' && !p.phone) return `Add a phone number for ${p.name}.`;
            if (p.phone && !PHONE.test(p.phone)) return `${p.name}'s phone number can only have digits, spaces, + ( ) - . and x (for an extension).`;
        }
    }
    return null;
}

/** A card as the database returns it, with anything missing filled in (null when there is none). */
export function cardFromRow(value: unknown): EmergencyCard | null {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    return { ...EMPTY_CARD, ...(value as Partial<EmergencyCard>) };
}

/** True when nothing has been filled in beyond the settings. */
export function cardIsBlank(card: EmergencyCard | null): boolean {
    if (!card) return true;
    const c = cleanCard(card);
    return (
        !c.pronouns &&
        !c.language &&
        !c.communication &&
        !c.date_of_birth &&
        !c.blood_type &&
        c.organ_donor === null &&
        !c.medical_notes &&
        !c.wishes &&
        !c.hospital &&
        !c.pharmacy &&
        !c.insurance_provider &&
        !c.insurance_member_id &&
        !c.insurance_group &&
        c.contacts.length === 0 &&
        c.doctors.length === 0
    );
}
