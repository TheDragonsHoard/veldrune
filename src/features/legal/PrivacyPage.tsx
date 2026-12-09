import { Link } from 'react-router-dom';
import { Page } from '../../components/ui';
import { ContactLine, Updated } from './contact';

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
                <li>No ads, no selling or renting your information, no tracking across other sites, no analytics.</li>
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
                <li>Rewards card numbers you add, and the devices you turn phone notifications on for.</li>
                <li>
                    If you connect Google Calendar, a key that lets Veldrune read and add events on that calendar. It's
                    kept on the server only and never shown to the app.
                </li>
            </ul>
            <p>
                Receipt photos are read on your own phone and aren't uploaded or kept. Barcode scans use your camera on
                your device; only the number is used.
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

            <h2>What leaves Veldrune</h2>
            <p>Only what each feature needs, and never your name or email:</p>
            <ul>
                <li>Google: sign-in, and your calendar if you connect it.</li>
                <li>Open Food Facts and Open Prices: barcode numbers, to name a product and find recent prices.</li>
                <li>TheMealDB: ingredient names and searches, for the recipe library.</li>
                <li>USDA FoodData Central: ingredient names, for nutrition.</li>
                <li>
                    GymFit: the short description of the training week you ask for (a goal, your experience, minutes, days and
                    the equipment you have), and the exercises it returns with their instructions. No health detail, food or
                    name goes with it. Exercise data is GymFit&rsquo;s and is credited where the app shows it.
                </li>
                <li>Kroger: item names and the numbers of the Kroger branches your household chose, for deals and the weekly ad; and a ZIP code or a map location, to list its branches.</li>
                <li>
                    Zippopotam.us, Photon (komoot) and OpenStreetMap: the ZIP code you save in Manage, or the city or ZIP
                    you type on Our stores, to turn it into a point and find the grocery stores near it, how far away
                    they are and their hours. Zippopotam answers a ZIP or &ldquo;City, ST&rdquo;; Photon and Nominatim
                    answer a place the others don&rsquo;t know; Overpass lists the stores from OpenStreetMap. Veldrune
                    asks, not your browser, keeps a place&rsquo;s answer for a month and a ZIP&rsquo;s point and growing
                    zone for a year, so a place is asked about once. The store map data is OpenStreetMap&rsquo;s, under
                    the ODbL.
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
                <li>Resend, the email service, when you ask for email copies of Veldrune Support's replies: your sign-in address and the words of the reply. Only then, and only those.</li>
            </ul>

            <h2>Where it's kept</h2>
            <p>
                Veldrune's data is stored with Supabase (a database host) and the app is served by Vercel. When
                something breaks in the app, a short error report is kept to fix it, with names, emails, ids and numbers
                removed. A weekly backup copy is kept privately by Veldrune's owner for up to eight weeks, so data can be
                recovered after a mistake.
            </p>

            <h2>Children</h2>
            <p>
                Accounts are for people 13 and older. Younger children can be added to a household without a login and
                are managed by the adults in it. Veldrune doesn't knowingly collect anything from a child directly.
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
