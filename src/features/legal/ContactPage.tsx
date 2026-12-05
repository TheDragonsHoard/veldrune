import { Link } from 'react-router-dom';
import { ContactLine } from './contact';

/*
  Where people write with privacy questions and requests, /contact. The address
  comes from VITE_CONTACT_EMAIL in contact.tsx; without it the line sends people
  to the Account page instead. Nothing here promises a reply time.
*/
export function ContactPage() {
    return (
        <article className="legal">
            <header className="page-heading">
                <p className="eyebrow">Veldrune</p>
                <h1>Contact</h1>
            </header>

            <ContactLine />

            <h2>What to include</h2>
            <ul>
                <li>What you need help with, and the email you sign in with. Never send your password.</li>
                <li>
                    For a privacy request: the page or feature it's about, and what you'd like changed, exported or
                    deleted.
                </li>
                <li>For a bug: what you did, what happened, and the page's address if you have it.</li>
            </ul>

            <h2>Your account</h2>
            <p>
                You don't need to write to download or delete your account. Sign in, open the Account page, and choose
                Download my data or Delete my account. Your own things are removed at once; what you added to a household
                that others still use stays there, shown as from "Former member".
            </p>
            <p>
                Private lists, rewards cards and health conditions are yours alone until you share them. Each
                household's Host sets its roles and who can see what.
            </p>

            <p>
                See also the <Link className="link" to="/privacy">Privacy</Link> and{' '}
                <Link className="link" to="/terms">Terms</Link>.
            </p>
        </article>
    );
}
