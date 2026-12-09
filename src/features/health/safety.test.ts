import { describe, expect, it } from 'vitest';
import { HEALTH_NOTICE, SAFETY_LINE, SUPPORT_RESOURCES, showTargets } from './safety';

describe('showing calorie and weight targets', () => {
    it('shows them by default', () => {
        expect(showTargets(null)).toBe(true);
        expect(showTargets(undefined)).toBe(true);
        expect(showTargets({ targetsHidden: false })).toBe(true);
    });

    it('hides them when the person turned the switch on', () => {
        expect(showTargets({ targetsHidden: true })).toBe(false);
    });

    it('takes nothing but that switch: there is no other input to consult', () => {
        // A log, a streak or a note cannot hide targets; only the person can
        expect(showTargets({ targetsHidden: null })).toBe(true);
    });
});

describe('the notice and where to find support', () => {
    it('says it is general information, not medical advice', () => {
        expect(HEALTH_NOTICE.title).toMatch(/not medical advice/);
    });

    it('names the conditions, injuries and disordered eating it is about', () => {
        expect(HEALTH_NOTICE.body).toMatch(/medical condition/);
        expect(HEALTH_NOTICE.body).toMatch(/injury/);
        expect(HEALTH_NOTICE.body).toMatch(/disordered eating/);
        expect(HEALTH_NOTICE.body).toMatch(/clinician/);
    });

    it('keeps a way to find the notice again after dismissing it', () => {
        expect(HEALTH_NOTICE.permanent).toMatch(/foot of the Health page/);
    });

    it('offers free support that opens outside the app', () => {
        expect(SUPPORT_RESOURCES.length).toBeGreaterThanOrEqual(2);
        for (const resource of SUPPORT_RESOURCES) {
            expect(resource.href.startsWith('https://')).toBe(true);
            expect(resource.name.length).toBeGreaterThan(3);
            expect(resource.note.length).toBeGreaterThan(3);
        }
    });

    it('says plainly that Veldrune cannot help with this', () => {
        expect(SAFETY_LINE).toMatch(/clinician/);
    });
});
