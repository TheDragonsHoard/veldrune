import { Link } from 'react-router-dom';
import { Page } from '../../components/ui';
import { ContactLine, Updated } from './contact';

/* The terms of use, in plain words. */
export function TermsPage() {
    return (
        <article className="legal">
            <Page eyebrow="Veldrune" title="Terms" frame="read">
                <Updated />

            <p>
                By creating an account or using Veldrune you agree to these terms. They're written to be read; if
                anything is unclear, ask.
            </p>

            <h2>Your account</h2>
            <ul>
                <li>You must be 13 or older to have an account. Younger children can be added to a household without a login.</li>
                <li>Keep your sign-in to yourself. You're responsible for what's done with your account.</li>
                <li>Hosts decide who is in their household and what each role may do. Invite only people you mean to share with.</li>
            </ul>

            <h2>Your content</h2>
            <ul>
                <li>
                    What you add stays yours. You let Veldrune store it and show it to the people it's shared with, which
                    is all it's used for.
                </li>
                <li>Only add photos, recipes and files you have the right to share.</li>
                <li>
                    Recipes found in the library or imported from websites belong to their authors. Veldrune keeps a copy
                    for your household's own cooking, with a link to where it came from.
                </li>
            </ul>

            <h2>Fair use</h2>
            <ul>
                <li>Don't use Veldrune to harass anyone, to break the law, or to get at households or data that aren't yours.</li>
                <li>Don't try to overload it, get around its permissions, or read it automatically in bulk.</li>
                <li>Accounts that do may be suspended or removed.</li>
            </ul>

            <h2>What Veldrune is and isn't</h2>
            <ul>
                <li>
                    Health flags, nutrition, ingredient swaps, garden and pet-safety notes are general information, not
                    medical, dietary or veterinary advice. Check labels, and ask a professional about your own situation.
                    In a pet poisoning emergency, call your vet or the ASPCA Animal Poison Control Center at (888) 426-4435.
                </li>
                <li>
                    Prices, sales, weekly ads and frost forecasts come from other services and from what people enter.
                    They can be out of date or wrong.
                </li>
                <li>The budget is a record. No money moves through Veldrune.</li>
                <li>
                    Veldrune is provided as it is. It's looked after carefully and backed up, but it may sometimes be
                    unavailable, and it can't promise to be free of mistakes. To the extent the law allows, Veldrune isn't
                    liable for losses that come from using it.
                </li>
            </ul>

            <h2>Software</h2>
            <p>
                The Veldrune software is open-source, licensed under the{' '}
                <a
                    className="link"
                    href="https://www.gnu.org/licenses/agpl-3.0.html"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    GNU Affero General Public License v3.0
                </a>
                . The source code is linked from the footer of this page.
            </p>

            <h2>Leaving</h2>
            <p>
                You can download your data and delete your account at any time on the Account page. See{' '}
                <Link className="link" to="/privacy">
                    Privacy
                </Link>{' '}
                for what happens to what you shared.
            </p>

            <h2>Changes</h2>
            <p>If these terms change in a way that matters, Veldrune will say so in the app before they take effect.</p>

            <ContactLine />
            </Page>
        </article>
    );
}
