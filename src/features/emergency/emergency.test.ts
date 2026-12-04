import { describe, expect, it } from 'vitest';
import { ageText, cardFromRow, cardIsBlank, cardProblem, cleanCard, EMPTY_CARD, telHref } from './emergencyMath';

describe('phone links', () => {
    it('keeps digits and a leading plus', () => {
        expect(telHref('(615) 555-0100')).toBe('tel:6155550100');
        expect(telHref('+44 20 7946 0958')).toBe('tel:+442079460958');
    });
    it('dials an extension after a pause', () => {
        expect(telHref('615-555-0100 x12')).toBe('tel:6155550100,12');
        expect(telHref('615-555-0100 ext. 7')).toBe('tel:6155550100,7');
    });
});

describe('age', () => {
    const today = new Date(2026, 11, 4);
    it('counts whole years', () => {
        expect(ageText('2018-12-04', today)).toBe('8 years old');
        expect(ageText('2018-12-05', today)).toBe('7 years old');
    });
    it('counts months for little ones', () => {
        expect(ageText('2026-03-01', today)).toBe('9 months old');
        expect(ageText('2026-11-20', today)).toBe('Under a month old');
        expect(ageText('2026-11-01', today)).toBe('1 month old');
        expect(ageText('2025-01-10', today)).toBe('22 months old');
    });
    it('refuses a future date', () => {
        expect(ageText('2027-01-01', today)).toBeNull();
    });
});

describe('saving a card', () => {
    it('trims text and drops blank rows', () => {
        const c = cleanCard({ ...EMPTY_CARD, pronouns: '  she/her ', contacts: [{ name: ' Sam ', phone: ' 615 555 0100 ' }, { name: '', phone: '' }] });
        expect(c.pronouns).toBe('she/her');
        expect(c.contacts).toEqual([{ name: 'Sam', relation: null, phone: '615 555 0100' }]);
    });
    it('needs a phone for each emergency contact, not for doctors', () => {
        expect(cardProblem(cleanCard({ ...EMPTY_CARD, contacts: [{ name: 'Sam' }] }), '2026-12-04')).toBe('Add a phone number for Sam.');
        expect(cardProblem(cleanCard({ ...EMPTY_CARD, doctors: [{ name: 'Dr. Lee' }] }), '2026-12-04')).toBeNull();
    });
    it('refuses odd phone characters and future birthdays', () => {
        expect(cardProblem(cleanCard({ ...EMPTY_CARD, contacts: [{ name: 'Sam', phone: 'call me' }] }), '2026-12-04')).toMatch(/only have digits/);
        expect(cardProblem({ ...EMPTY_CARD, date_of_birth: '2027-01-01' }, '2026-12-04')).toMatch(/future/);
    });
    it('fills in a card that came back from the database', () => {
        expect(cardFromRow({ blood_type: 'A+' })).toMatchObject({ blood_type: 'A+', visibility: 'household', contacts: [] });
        expect(cardFromRow(null)).toBeNull();
        expect(cardFromRow('not a card')).toBeNull();
        expect(cardFromRow([])).toBeNull();
    });
    it('knows a blank card', () => {
        expect(cardIsBlank(null)).toBe(true);
        expect(cardIsBlank({ ...EMPTY_CARD, show_meds: true, visibility: 'private' })).toBe(true);
        expect(cardIsBlank({ ...EMPTY_CARD, organ_donor: false })).toBe(false);
    });
});
