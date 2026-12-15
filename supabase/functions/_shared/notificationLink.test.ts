import { describe, expect, it } from 'vitest';
import { notificationLink, type NotificationTarget } from './notificationLink';

const at = (kind: string, extra: Partial<NotificationTarget> = {}): NotificationTarget => ({
    kind,
    household_id: 'house-1',
    ...extra,
});

describe('notificationLink', () => {
    it('opens the conversation or recipe it names first', () => {
        expect(notificationLink(at('message', { conversation_id: 'c1' }))).toBe('/messages/c1');
        expect(notificationLink(at('recipe_comment', { recipe_id: 'r1' }))).toBe('/h/house-1/kitchen/r1');
    });

    it('sends each kind to its own page', () => {
        expect(notificationLink(at('budget_due'))).toBe('/h/house-1/budget');
        expect(notificationLink(at('chores_done'))).toBe('/h/house-1/chores');
        expect(notificationLink(at('pet_care'))).toBe('/h/house-1/pets');
        expect(notificationLink(at('deals'))).toBe('/h/house-1/shopping?tab=deals');
        expect(notificationLink(at('weekly_digest'))).toBe('/h/house-1');
        expect(notificationLink(at('plant_care'))).toBe('/h/house-1/plants');
        expect(notificationLink(at('garden_plant'))).toBe('/h/house-1/plants');
        expect(notificationLink(at('garden_frost'))).toBe('/h/house-1/garden');
        expect(notificationLink(at('reward_request'))).toBe('/h/house-1/chores?tab=allowance');
        expect(notificationLink(at('home_due'))).toBe('/h/house-1/chores?tab=home');
        expect(notificationLink(at('med_due'))).toBe('/h/house-1/meds');
        expect(notificationLink(at('health_appointment'))).toBe('/h/house-1/health?tab=journal');
        // The support summary belongs to the admin dashboard, not a household.
        expect(notificationLink(at('support_digest', { household_id: null }))).toBe('/admin/issues');
        expect(notificationLink(at('support_weekly', { household_id: null }))).toBe('/admin/issues');
    });

    it('opens your feature requests, with or without a household', () => {
        expect(notificationLink(at('feature_request'))).toBe('/account/requests?tab=yours');
        expect(notificationLink(at('feature_request', { household_id: null }))).toBe('/account/requests?tab=yours');
    });

    it('opens the report a recap item names', () => {
        expect(notificationLink(at('support_weekly', { household_id: null, issue_id: 'i1' }))).toBe(
            '/admin/issues?issue=i1',
        );
    });

    it('has no link without a household, and ignores the rest', () => {
        expect(notificationLink({ kind: 'deals', household_id: null })).toBeNull();
        expect(notificationLink(at('message'))).toBeNull();
        expect(notificationLink(at('chores_done', { household_id: null }))).toBeNull();
        // The sample data leaves kind out, as an older row might
        expect(notificationLink({ household_id: null })).toBeNull();
        expect(notificationLink({ household_id: 'house-1' })).toBeNull();
    });
});
