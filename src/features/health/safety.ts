/**
 * The health safety policy, in one place (health_foundation_phase78).
 *
 * Owner's decision, Dec 8, 2026: self-report only. Veldrune never reads a log,
 * a note or a meal label to guess how someone is doing — no thresholds, no day
 * counts, no phrase matching, no automatic hiding. A false positive would be a
 * painful thing to do to someone, and quietly reading their notes to infer an
 * illness is worse than the feature is worth.
 *
 * What is left is a switch the person controls (health_settings.targets_hidden)
 * and support links that are always reachable. No database import, so the tests
 * load it.
 */

export const HEALTH_NOTICE = {
    title: 'Suggestions here are general information, not medical advice.',
    body:
        'Veldrune suggests meals, targets and workouts from general fitness and nutrition guidance. ' +
        'If you have a medical condition, an injury, or a history of disordered eating, talk to a clinician ' +
        'before you change how you eat or train.',
    /** Where the notice can always be found again, once dismissed. */
    permanent: 'This notice stays at the foot of the Health page, and its support links with it.',
} as const;

export const SAFETY_LINE = 'Veldrune can’t help with this. A clinician can.';

export interface SupportResource {
    name: string;
    href: string;
    note: string;
}

/**
 * Two places to start, both free and staffed. US numbers, matching the rest of
 * the app (USDA, miles); the links open in a new tab so the journal stays put.
 */
export const SUPPORT_RESOURCES: SupportResource[] = [
    {
        name: 'National Alliance for Eating Disorders helpline',
        href: 'https://www.allianceforeatingdisorders.com/contact/',
        note: 'A helpline staffed by clinicians, weekdays.',
    },
    {
        name: '988 Suicide & Crisis Lifeline',
        href: 'https://988lifeline.org/',
        note: 'Call or text 988 in the US, any time.',
    },
];

/**
 * Whether calorie and weight targets may be shown. The only input is the
 * person's own choice: nothing in a log can change this.
 */
export function showTargets(settings: { targetsHidden?: boolean | null } | null | undefined): boolean {
    return !(settings?.targetsHidden ?? false);
}
