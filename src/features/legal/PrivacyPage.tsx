import { Link } from 'react-router-dom';
import { Page } from '../../components/ui';
import { ContactLine, Updated } from './contact';
import { RECIPE_LIBRARY_ENABLED } from '../kitchen/mealDbApi';

/*
  The privacy policy, in plain words. Keep it true: when a feature starts sending
  something new anywhere, add it to "What leaves Veldrune".
*/
export function PrivacyPage() {
    return (
        <article className="legal">
            <Page eyebrow="Veldrune" title="Privacy" frame="read">
                <Updated />

            <p>
                Veldrune is a home for your household's calendar, lists, kitchen, chores, pets, garden, budget and
                messages. This page says what it keeps, who can see it, what leaves it, and how to take it with you or
                remove it.
            </p>

            <h2>The short version</h2>
            <ul>
                <li>
                    No ads, no selling or renting your information, no tracking across other sites. Veldrune works out a
                    few totals across households, never about one person or one household (see{' '}
                    <a className="link" href="#totals">
                        Totals Veldrune works out
                    </a>
                    ).
                </li>
                <li>What you add is seen by your household, as your household's roles allow. Some things are yours alone.</li>
                <li>A few free services are asked questions (an ingredient name, a barcode, a ZIP code). They aren't told who is asking.</li>
                <li>You can download everything about you, or delete your account, at any time on the Account page.</li>
            </ul>

            <h2>What Veldrune keeps</h2>
            <ul>
                <li>Your account: your email, your name, and how you sign in (a password, kept only as a secure hash, or Google sign-in).</li>
                <li>
                    What you and your household add: events, lists, shopping, prices and receipts you enter, recipes and their
                    photos, pantry, meal plans, chores, pet care, garden, budget, messages and their attachments.
                </li>
                <li>
                    Health details you choose to enter: diets, allergies and health conditions, used only to suggest and flag
                    recipes; and, if you use the health build, a food journal, goals, workouts, measurements, and any foods or
                    recipes you write for yourself.
                </li>
                <li>
                    Medicines and their schedules, appointments, a private health journal, and emergency cards (date of
                    birth, blood type, insurance numbers, emergency contacts and medical notes), for the people you add
                    them for. A pet&rsquo;s medical notes and its owner.
                </li>
                <li>Rewards card numbers you add, and the devices you turn phone notifications on for.</li>
                <li>
                    The day you last opened Veldrune, used only to count how many people use it each week. It is
                    replaced each day, not kept as a history. For your household, the weeks in which anyone in it
                    opened Veldrune are kept, to count active households and how many keep using it; not who, and not
                    what they did.
                </li>
                <li>
                    Feature requests you send: the title, what you wrote, the category, the household you chose, an
                    optional screenshot, and your votes. Veldrune Support sees these with your sign-in address. If you
                    make a request public, other people see only its title, status and number of votes; never who
                    asked. A screenshot is seen only by you and Veldrune Support.
                </li>
                <li>
                    A count of how often each screen is opened each day (for example, the shopping list). Only the
                    screen and the day are kept, never who opened it, which household, or what was on it.
                </li>
                <li>
                    Problems you report: the title, what you wrote, the category, the household you chose, and the
                    replies. Veldrune Support sees these with your name and sign-in address so they can answer you.
                </li>
                <li>
                    If you connect Google Calendar, a key that lets Veldrune read and add events on that calendar. It's
                    kept on the server only and never shown to the app.
                </li>
            </ul>
            <p>
                Receipt photos are read on your own phone and aren't uploaded or kept. Barcode scans use your camera on
                your device; only the number is used. A flyer photo on the Offers tab is read on your phone too, and is
                then kept in your household's own private folder, so you can look again at what the prices came from:
                only people in your household can open it, and it is removed when you remove the flyer or when your
                Host's retention runs out (not at all, a week, a month or three months). The prices you check and save
                are kept for the same time.
            </p>

            <h2>Who can see it</h2>
            <ul>
                <li>People in your household see the household's things, limited by the roles and permissions the Host sets.</li>
                <li>Private lists and your rewards cards are yours alone unless you share them. Calendar items you keep to yourself are seen by you and by whoever has the Household settings permission.</li>
                <li>
                    Health conditions are private unless you share them with the household. People who manage someone
                    without a login (such as a young child) can see and edit that person's.
                </li>
                <li>
                    Your food journal, goals, workouts and measurements are yours alone. A goal reaches the Host of your
                    household only if you tick that they may see your goals; otherwise the Host sees counts, never a title or a
                    figure. Veldrune's platform admins see totals (how many accounts, households and entries exist), never a
                    name, a food or a goal.
                </li>
                <li>Direct messages are seen only by the people in the conversation.</li>
                <li>
                    These rules are enforced by the database itself, not just hidden in the app, and they're tested
                    automatically.
                </li>
            </ul>

            <h2 id="totals">Totals Veldrune works out</h2>
            <p>
                Veldrune adds up a few things across households, to show how prices move and how stores are used. Every
                total covers at least 10 households. A smaller group is left out automatically, before anyone sees it,
                Veldrune&rsquo;s owner included.
            </p>
            <ul>
                <li>
                    <strong>Prices.</strong> Sale prices from store feeds and flyers, and the prices households enter or
                    read from receipts, are kept as a history, so your household can see when an item really got cheaper.
                    A price that jumps by more than 60% within a month is held until someone checks it. Your household sees
                    its own prices and the stores&rsquo; prices; across households, prices are only ever shown as totals.
                    Each price is kept for 24 months; the totals are kept after that.
                </li>
                <li>
                    <strong>Where households shop.</strong> How many households bought from each store each week, and
                    what kind of item (produce, dairy and so on). Counted once a week, as counts only, never what one
                    household bought.
                </li>
                <li>
                    <strong>Who sees the totals.</strong> Veldrune&rsquo;s owner, in the admin dashboard. The owner can
                    also see store and flyer prices with no household or person attached, but never a household&rsquo;s
                    own records.
                </li>
                <li>
                    <strong>Opting out.</strong> A Host can turn off <em>Count our household in Veldrune&rsquo;s
                    totals</em> in Manage. Price totals leave the household out at once, and store counts from the next
                    weekly count; totals already counted stay as they are, since they can&rsquo;t be traced back to
                    anyone. Your household&rsquo;s own price history keeps working either way.
                </li>
            </ul>

            <h2>What leaves Veldrune</h2>
            <p>Only what each feature needs, and never your name or email:</p>
            <ul>
                <li>Google: sign-in, and your calendar if you connect it.</li>
                <li>Open Food Facts and Open Prices: barcode numbers, to name a product and find recent prices.</li>
                {RECIPE_LIBRARY_ENABLED && (
                    <li>TheMealDB: ingredient names and searches, for the recipe library.</li>
                )}
                <li>USDA FoodData Central: ingredient names, for nutrition.</li>
                <li>
                    GymFit: the short description of the training week you ask for (a goal, your experience, minutes, days and
                    the equipment you have), and the exercises it returns with their instructions. No health detail, food or
                    name goes with it. Exercise data is GymFit&rsquo;s and is credited where the app shows it.
                </li>
                <li>Kroger: a ZIP code or a map location, to list its branches near you. Kroger prices are not fetched (deals, weekly ad or stock) unless Kroger agrees to its terms in writing.</li>
                <li>
                    Zippopotam.us, Photon (komoot) and OpenStreetMap: the ZIP code you save in Manage, or the city or ZIP
                    you type on Our stores, to turn it into a point and list the grocery stores near it, how far away
                    they are and their hours. Zippopotam answers a ZIP or &ldquo;City, ST&rdquo;; Photon and Nominatim
                    answer a place the others don&rsquo;t know. Veldrune asks, not your browser; a place&rsquo;s answer is
                    kept up to 60 days and a ZIP&rsquo;s point and growing zone for a year, so a place is asked about once.
                    No OpenStreetMap map service is asked today: Our stores shows Kroger&rsquo;s branch list and stores you
                    add yourself, and credits any store list kept from an earlier lookup to OpenStreetMap contributors
                    under the ODbL (and to Zippopotam.us, from GeoNames, under the ODbL).
                </li>
                <li>The USDA plant hardiness zone map: your household's ZIP code, and your own if you choose one for your weather. The National Weather Service: the map location of the household, of your own ZIP, or, if you choose "Where I am", of this device (rounded to about a kilometre, asked for by your browser first, and never saved), for frost warnings, houseplant advice and the weather on the overview.</li>
                <li>
                    Flipp: your household's ZIP code, for the stores' sale flyers on the Weekly ad tab, only after a Host
                    turns flyers on. The flyers and their prices are Flipp's and the stores'.
                </li>
                <li>Wikidata: crop names, to find more varieties.</li>
                <li>Your browser's speech recognition, when you use Say it on the shopping list: what you say. Chrome and Edge send the recording to Google or Microsoft to turn it into text; Safari may do it on your device. Veldrune only receives the words.</li>
                <li>iNaturalist and GBIF: plant names you look up or add, and the names of the garden's crops, to find their full classification and photos.</li>
                <li>The U.S. National Library of Medicine (Clinical Tables and MedlinePlus): the words you type when you look up a health condition, and the chosen condition's medical code, for its name and a plain-language summary. Not who you are, and nothing else about you.</li>
                <li>A recipe website, when you ask Veldrune to import a recipe from its link.</li>
                <li>Your phone's push service (Apple, Google or Mozilla), to deliver notifications you turned on. The message is encrypted.</li>
                <li>Resend, the email service: your sign-in address for a confirmation or password-reset email when you sign up or ask for one, and your sign-in address and the words of the reply only when you ask for email copies of Veldrune Support's replies.</li>
            </ul>

            <h2>If you connect Google Calendar</h2>
            <p>
                Veldrune uses Google Calendar for one job: keeping your household's calendar in step. It reads the
                calendar you connect, and adds, changes or removes the events Veldrune created there. The key it keeps
                to do that sits on the server and never reaches your browser.
            </p>
            <p>
                Google's API Services User Data Policy, including its Limited Use requirements, applies to that data.
                Veldrune's use of it is limited to that one job:
            </p>
            <ul>
                <li>Calendar data is not sold, and is never used for advertising or to build a profile of you.</li>
                <li>
                    It is not used to train or improve generalised AI or machine-learning models, and nobody at Veldrune
                    reads it.
                </li>
                <li>
                    It goes to nobody else. The only people who see an event are the people in your own household,
                    whose roles allow it, inside Veldrune itself.
                </li>
                <li>
                    Disconnecting on the calendar deletes the key Veldrune holds; removing Veldrune's access from your
                    Google account's security settings stops it at Google's end as well.
                </li>
            </ul>

            <h2>Where it's kept</h2>
            <p>
                Veldrune's data is stored with Supabase (a database host) and the app is served by Vercel. When
                something breaks in the app, a short error report is kept to fix it, with names, emails, ids and numbers
                removed. A weekly backup copy is kept privately by Veldrune's owner for up to eight weeks, so data can be
                recovered after a mistake.
            </p>
            <p>How long things are kept:</p>
            <ul>
                <li>What you and your household add: until you delete it, or until your account or household is deleted.</li>
                <li>Error reports: 90 days after the error was last seen.</li>
                <li>Your household's active weeks: two years. Screen counts: about 13 months.</li>
                <li>
                    Feature requests, their votes and replies: until the request is no longer needed. If you delete your
                    account they stay, but no longer carry your name or sign-in address. A screenshot you attach: 90
                    days.
                </li>
                <li>
                    Problems you report and their replies: kept as the record of what support did. If you delete your
                    account they stay, but no longer carry your name or sign-in address.
                </li>
                <li>
                    A record of what Veldrune Support did on the service (for example, resending an invitation), with the
                    reason they gave: kept so those actions can be checked later.
                </li>
                <li>Backup copies: up to eight weeks.</li>
            </ul>

            <h2>Children</h2>
            <p>
                Accounts are for people 13 and older. Younger children can be added to a household without a login and
                are managed by the adults in it. Veldrune doesn't knowingly collect anything from a child directly. The
                totals above count households, never a person, so nothing about a child is used in them.
            </p>

            <h2>Your choices</h2>
            <ul>
                <li>Download everything about you as a file: Account, Download my data.</li>
                <li>
                    Delete your account: Account, Delete my account. Your own things are removed at once. What you added to
                    a household that others still use (recipes, list items, messages) stays there, shown as from
                    "Former member". If nobody else in a household has a login, the household is deleted with everything
                    in it.
                </li>
                <li>Turn phone notifications off, or choose which ones buzz, from the bell.</li>
                <li>
                    Leave your household out of Veldrune&rsquo;s totals: a Host turns off <em>Count our household in
                    Veldrune&rsquo;s totals</em> in Manage.
                </li>
                <li>Disconnect Google Calendar on the calendar, or remove Veldrune's access from your Google account's security settings.</li>
            </ul>

            <h2>Changes</h2>
            <p>If this page changes in a way that matters, Veldrune will say so in the app before it takes effect.</p>

            <ContactLine />
            <p>
                See also the <Link className="link" to="/terms">Terms</Link>.
            </p>
            </Page>
        </article>
    );
}
