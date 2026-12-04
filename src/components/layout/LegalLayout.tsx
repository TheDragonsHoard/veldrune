import { Link } from 'react-router-dom';
import { Wordmark } from '../brand';
import { AnimatedOutlet } from '../motion';

/** The public Privacy and Terms pages: readable without signing in. */
export function LegalLayout() {
    return (
        <div className="auth-shell">
            <header className="auth-header">
                <Wordmark to="/" />
            </header>
            <main className="auth-main">
                <AnimatedOutlet className="legal-page" />
            </main>
            <footer className="legal-footer">
                <Link to="/privacy" className="link">
                    Privacy
                </Link>
                <Link to="/terms" className="link">
                    Terms
                </Link>
                <Link to="/app" className="link">
                    Open Veldrune
                </Link>
            </footer>
        </div>
    );
}
