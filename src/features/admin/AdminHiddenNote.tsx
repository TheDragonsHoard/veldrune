/**
 * Says what the dashboard deliberately cannot show (admin_dashboard_phase9).
 * Every admin page carries it, because "why can't I see this?" is the question a
 * support tool has to answer before it is asked.
 */
export function AdminHiddenNote() {
    return (
        <aside className="admin-hidden" aria-label="What is not shown here">
            <h2 className="admin-hidden__title">What is hidden, and why</h2>
            <p>
                Support reads metadata only: counts, dates, status and who did what. Message bodies, calendar event
                contents, recipe notes and a pet&rsquo;s health details never appear here, and neither do refresh
                tokens, sync tokens or invitation tokens, because a support tool that can read people&rsquo;s private
                lives is a risk to them and to us. Google Calendar is shown as connected or not, when it last synced,
                and the last error.
            </p>
        </aside>
    );
}
