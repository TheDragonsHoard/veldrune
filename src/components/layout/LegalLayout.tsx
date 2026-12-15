import { Link } from 'react-router-dom';
import { Wordmark } from '../brand';
import { AnimatedOutlet } from '../motion';

/** The public Welcome, Privacy, Terms and Contact pages: readable without signing in. */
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
                <Link to="/welcome" className="link">
                    Welcome
                </Link>
                <Link to="/privacy" className="link">
                    Privacy
                </Link>
                <Link to="/terms" className="link">
                    Terms
                </Link>
                <Link to="/contact" className="link">
                    Contact
                </Link>
                <a
                    href="https://codeberg.org/TheDragonsHoard/veldrune"
                    className="link"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    Source code
                </a>
                <Link to="/app" className="link">
                    Open Veldrune
                </Link>
            </footer>
        </div>
    );
}
