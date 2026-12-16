import { Link } from 'react-router-dom';
import { Page } from '../../components/ui';

/*
  The public introduction, /welcome: what Veldrune is, what it keeps, and why it's
  safe to invite people to. Keep it true to PrivacyPage: when a feature or a free
  service changes, update the list or the note here too.

  Laid out as the ledger's first page (Dec 6, 2026): one title, ruled lists, no
  frames around each feature.
*/

const FEATURES = [
    {
        title: 'Today',
        text: "The date, today's weather and events, your next health appointment, today's medicines and your houseplants' care, at a glance.",
    },
    {
        title: 'A calendar that keeps up',
        text: 'A month at a glance with a seven-day forecast in the grid, and two-way sync with Google Calendar when you want it.',
    },
    {
        title: 'A shopping list everyone can see',
        text: 'The list updates live for the household. Add items by speaking them while you cook, or scan a barcode to stock the pantry.',
    },
    {
        title: 'Know what you spent',
        text: 'Prices and coupons on the list, totals to buy, spending by month and by store, and receipts typed in or read from a photo on your phone.',
    },
    {
        title: 'Real deals, not ads',
        text: 'Veldrune watches the groceries you actually buy and checks your stores for sales, then shows the weekly ad. Free sources first.',
    },
    {
        title: 'A recipe book that knows your pantry',
        text: "Keep several books, save variations, see nutrition, and tailor each recipe to who's eating. Planning a meal? Send its ingredients to the list once.",
    },
    {
        title: 'Chores, allowance, pets and plants',
        text: 'A weekly plan, home jobs and points paid out; routines, care logs and medical notes for pets; frost warnings, a planting calendar and care guides for the garden.',
    },
    {
        title: 'Budget, health and messages',
        text: "Bills, each person's share, balances and reminders (a record, not a transfer); medicines, appointments and a private health journal; household conversations.",
    },
];

const STEPS = [
    'Make your household. Give it a name and, if you like, the ZIP code for your weather and garden.',
    'Invite the people. Everyone can have their own login, or be managed without one — a child whose chores and medicines you look after.',
    'Add your week. The calendar, the list, the meals and the chores are ready when you are.',
];

const QUESTIONS = [
    {
        question: 'Is Veldrune free?',
        answer: 'It’s free to use today, with no ads and no tracking. If a paid extra ever arrives, it will be a choice, not a requirement.',
    },
    {
        question: 'Who can see what I add?',
        answer: 'Your household, as your household’s roles allow. Some things are yours alone: private lists, your rewards cards, and health conditions unless you share them.',
    },
    {
        question: 'Do I need a Google account?',
        answer: 'No. You can sign in with an email and password. Connecting Google Calendar is optional, and you can disconnect it whenever you like.',
    },
    {
        question: 'Does it work offline?',
        answer: 'Pages you’ve opened still read, and shopping list ticks are saved and sent when you’re back online. Other changes wait for a signal and tell you so.',
    },
    {
        question: 'What leaves Veldrune?',
        answer: 'Only what a feature needs: an ingredient name for nutrition, a barcode for a product name, a ZIP code for weather, a plant name for its classification, or a condition’s code for a plain-language summary. Never your name or email.',
    },
    {
        question: 'What if I want to leave?',
        answer: 'Download everything about you as one file, or delete your account, on the Account page.',
    },
];

export function WelcomePage() {
    return (
        <div className="welcome">
            <Page
                eyebrow="For families, roommates and multigenerational homes"
                title="One calm place for everything your household runs on."
                purpose="Veldrune brings the calendar, the shopping list, the recipe book, the chores, the pets, the garden, the budget and the messages into one home — and keeps them private to your household."
                frame="read"
            >
                {/* Under the lede, not beside the title: two long buttons would
                    squeeze a large title into a column */}
                <div className="welcome__actions">
                    <Link className="btn btn--primary btn--lg" to="/app">
                        Open Veldrune
                    </Link>
                    <Link className="btn btn--secondary btn--lg" to="/privacy">
                        How privacy works
                    </Link>
                </div>
                <p className="welcome__note">Free to use. No ads, no tracking, and no selling your information.</p>

                <section className="welcome-section" aria-labelledby="welcome-everything">
                    <h2 id="welcome-everything">Everything a household juggles, in one place.</h2>
                    <ul className="list-reset welcome-list">
                        {FEATURES.map((feature) => (
                            <li key={feature.title} className="welcome-item">
                                <h3>{feature.title}</h3>
                                <p>{feature.text}</p>
                            </li>
                        ))}
                    </ul>
                </section>

                <section className="welcome-section" aria-labelledby="welcome-private">
                    <h2 id="welcome-private">Your household’s business stays your household’s.</h2>
                    <ul>
                        <li>
                            What you add is seen by your household, as the roles and permissions the Host sets allow.
                            Private lists, rewards cards, health conditions, and your food journal, goals and workouts are yours alone unless you choose to share them.
                        </li>
                        <li>
                            These rules are enforced by the database itself, not just hidden in the app, and they’re tested
                            automatically.
                        </li>
                        <li>
                            No ads, no selling or renting your information, and no tracking across other sites. A few free
                            services are asked a question when a feature needs it — a barcode, a ZIP code, a plant name — and
                            they’re never told who is asking. The{' '}
                            <Link className="link" to="/privacy">
                                Privacy page
                            </Link>{' '}
                            lists every one.
                        </li>
                        <li>Download everything about you, or delete your account, at any time on the Account page.</li>
                    </ul>
                </section>

                <section className="welcome-section" aria-labelledby="welcome-google">
                    <h2 id="welcome-google">Google Calendar, when you want it.</h2>
                    <p>
                        Connecting Google Calendar is optional. A household Host can connect one calendar so events sync
                        both ways: household events from Veldrune are added to Google Calendar, and events from Google
                        appear in Veldrune, with edits and deletions brought back. Veldrune asks only for the{' '}
                        <code>calendar.events</code> scope. The Google refresh token is kept on the server, never in the
                        browser, and calendar data is used only for your household&rsquo;s calendar — never sold, never used
                        for ads, and never shared with others. A Host can disconnect at any time from the Calendar tab.
                        Read the{' '}
                        <Link className="link" to="/privacy">
                            Privacy page
                        </Link>{' '}
                        for what Google data Veldrune keeps.
                    </p>
                </section>

                <section className="welcome-section" aria-labelledby="welcome-free">
                    <h2 id="welcome-free">Free to use, and free of ads.</h2>
                    <p>
                        The data behind the weather, nutrition, recipes, deals and plant guides comes from free public
                        services: the National Weather Service and the USDA plant hardiness zone map, Open Food Facts and Open
                        Prices, TheMealDB, USDA FoodData Central, iNaturalist, GBIF and Wikidata, Kroger’s free official API
                        for store locations, and store flyers where available. No ad networks, and no paid search.
                    </p>
                </section>

                <section className="welcome-section" aria-labelledby="welcome-where">
                    <h2 id="welcome-where">On your phone, and on a bad signal.</h2>
                    <ul>
                        <li>Add Veldrune to your home screen and it opens full screen, like an app.</li>
                        <li>
                            It keeps working offline: pages you’ve opened still read, and shopping list ticks are saved and
                            sent when the signal returns.
                        </li>
                        <li>
                            Turn on phone notifications for messages, chores, bills, appointments, frost warnings and more —
                            and choose exactly what buzzes.
                        </li>
                    </ul>
                </section>

                <section className="welcome-section" aria-labelledby="welcome-how">
                    <h2 id="welcome-how">How it works</h2>
                    <ol className="welcome-steps">
                        {STEPS.map((step) => (
                            <li key={step}>{step}</li>
                        ))}
                    </ol>
                </section>

                <section className="welcome-section" aria-labelledby="welcome-questions">
                    <h2 id="welcome-questions">Questions</h2>
                    <ul className="list-reset welcome-list">
                        {QUESTIONS.map((item) => (
                            <li key={item.question} className="welcome-item">
                                <h3>{item.question}</h3>
                                <p>{item.answer}</p>
                            </li>
                        ))}
                    </ul>
                </section>

                <footer className="welcome__footer">
                    <p>Ready when you are.</p>
                    <div className="welcome__actions">
                        <Link className="btn btn--primary btn--md" to="/app">
                            Open Veldrune
                        </Link>
                        <Link className="btn btn--ghost btn--md" to="/contact">
                            Contact
                        </Link>
                    </div>
                    <p className="welcome__note">
                        See also the{' '}
                        <Link className="link" to="/privacy">
                            Privacy
                        </Link>{' '}
                        and{' '}
                        <Link className="link" to="/terms">
                            Terms
                        </Link>
                        . The{' '}
                        <a
                            className="link"
                            href="https://codeberg.org/TheDragonsHoard/veldrune"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            source code
                        </a>{' '}
                        is available on Codeberg under the AGPL-3.0.
                    </p>
                </footer>
            </Page>
        </div>
    );
}
