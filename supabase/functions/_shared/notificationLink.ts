/*
  Where tapping a notification goes. One copy for both the bell in the app
  (notificationsApi.ts) and the phone notifications send-push builds, so a
  new kind gets its page in one place. No Deno-only APIs, so Vitest runs the
  test beside it.
*/

export interface NotificationTarget {
    /** Older rows and the sample data may leave it out. */
    kind?: string | null;
    household_id: string | null;
    conversation_id?: string | null;
    recipe_id?: string | null;
    issue_id?: string | null;
}

/** The page to open, or null if it isn't a link (no household to open it in). */
export function notificationLink(n: NotificationTarget): string | null {
    if (n.conversation_id) return `/messages/${n.conversation_id}`;
    if (n.recipe_id && n.household_id) return `/h/${n.household_id}/kitchen/${n.recipe_id}`;
    // One resolved report from the weekly recap (support_digest_extras_phase25.sql)
    if (n.issue_id) return `/admin/issues?issue=${n.issue_id}`;
    // The daily summary of support reports still waiting (support_digest_phase18.sql)
    if (n.kind === 'support_digest' || n.kind === 'support_weekly') return '/admin/issues';
    // A request's status changed, it was merged, or Support replied (stage4_feature_requests)
    if (n.kind === 'feature_request') return '/account/requests?tab=yours';
    // Bill reminders (budget_reminders_phase29.sql) open the household's budget
    if (n.kind === 'budget_due' && n.household_id) return `/h/${n.household_id}/budget`;
    // Chores and pet tasks done (chore_overview_phase35.sql), for Hosts who asked
    if (n.kind === 'chores_done' && n.household_id) return `/h/${n.household_id}/chores`;
    // Care logged for a pet by someone else, to its owner (pet_management_phase61.sql)
    if (n.kind === 'pet_care' && n.household_id) return `/h/${n.household_id}/pets`;
    // The daily deals digest (deals_phase38.sql)
    if (n.kind === 'deals' && n.household_id) return `/h/${n.household_id}/shopping?tab=deals`;
    // The Sunday summary of the week ahead (weekly_digest_phase52.sql)
    if (n.kind === 'weekly_digest' && n.household_id) return `/h/${n.household_id}`;
    // Houseplant care due (houseplants_phase51.sql)
    if ((n.kind === 'plant_care' || n.kind === 'garden_plant') && n.household_id) return `/h/${n.household_id}/plants`;
    // Frost warnings and garden jobs (garden_phase39.sql)
    if (n.kind?.startsWith('garden_') && n.household_id) return `/h/${n.household_id}/garden`;
    // Reward requests and answers (allowance_phase49.sql)
    if (n.kind?.startsWith('reward_') && n.household_id) return `/h/${n.household_id}/chores?tab=allowance`;
    // Home jobs due with nobody set to do them (home_maintenance_phase50.sql)
    if (n.kind === 'home_due' && n.household_id) return `/h/${n.household_id}/chores?tab=home`;
    // Medicines due, not marked, or running low (meds_phase48.sql)
    if (n.kind?.startsWith('med_') && n.household_id) return `/h/${n.household_id}/meds`;
    // A health appointment within the day (health_appointment_reminders_phase60.sql)
    if (n.kind === 'health_appointment' && n.household_id) return `/h/${n.household_id}/health?tab=journal`;
    return null;
}
