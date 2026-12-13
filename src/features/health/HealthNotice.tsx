import { Button, Caps } from '../../components/ui';
import { HEALTH_NOTICE, SAFETY_LINE, SUPPORT_RESOURCES } from './safety';

/**
 * The first-use notice and the support links (health_foundation_phase78).
 *
 * The notice is dismissable once, and the same links sit permanently at the
 * foot of the Health page (SupportLinks), so nothing is lost when it goes. The
 * wording lives in safety.ts with the policy it belongs to.
 */
export function HealthNotice({ onDismiss, busy = false }: { onDismiss: () => void; busy?: boolean }) {
    return (
        <aside className="health-notice" aria-labelledby="health-notice-title">
            <Caps className="eyebrow">Before you start</Caps>
            <h2 id="health-notice-title" className="health-notice__title">
                {HEALTH_NOTICE.title}
            </h2>
            <p className="health-notice__body">{HEALTH_NOTICE.body}</p>
            <p className="health-notice__support-line">{SAFETY_LINE}</p>
            <SupportLinks />
            <div className="health-notice__actions">
                <Button size="sm" variant="secondary" loading={busy} onClick={onDismiss}>
                    Got it
                </Button>
            </div>
        </aside>
    );
}

/** Where to find help, in two places that are staffed and free. */
export function SupportLinks() {
    return (
        <ul className="health-support list-reset">
            {SUPPORT_RESOURCES.map((resource) => (
                <li key={resource.href} className="health-support__item">
                    <a className="link" href={resource.href} target="_blank" rel="noreferrer">
                        {resource.name}
                    </a>
                    <span className="muted health-support__note"> {resource.note}</span>
                </li>
            ))}
        </ul>
    );
}

/**
 * The foot of the Health page: where the notice's promise is kept, on every
 * section, whether or not the notice was dismissed.
 */
export function HealthFooter() {
    return (
        <footer className="health-footer">
            <p className="muted health-footer__line">
                Suggestions here are general fitness and nutrition information, not medical advice. For a medical condition, an injury or a
                history of disordered eating, check with a clinician.
            </p>
            <SupportLinks />
        </footer>
    );
}
