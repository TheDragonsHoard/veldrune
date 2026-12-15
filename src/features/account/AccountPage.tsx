import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, Button, FormField, Input, Page, Spinner, Stack, Tabs } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAuth } from '../auth';
import { useMyPersonId } from '../../lib/myPerson';
import { EmergencyCardForm } from '../emergency/EmergencyCardForm';
import { useEmergencyCards } from '../emergency/emergencyApi';
import { ProfileForm, Summary } from '../health/DietHealthPanel';
import { saveMyName, useMyProfile } from '../health/healthApi';
import { useHouseholds } from '../households/useHouseholds';
import { PushKinds, PushSetting } from '../notifications/PushSetting';
import { EmailNotices } from '../notifications/EmailNotices';
import { SupportDigestSetting } from '../admin/SupportDigestSetting';
import { useIsPlatformAdmin } from '../admin/platformAdmin';
import { deleteMyAccount, downloadMyData } from './accountApi';
import { AppearanceSettings } from './AppearanceSettings';
import { HouseholdSettings } from './HouseholdSettings';
import { WeatherSettings } from './WeatherSettings';

const CONFIRM_WORD = 'DELETE';

type TabKey =
    | 'you'
    | 'appearance'
    | 'weather'
    | 'health'
    | 'emergency'
    | 'notifications'
    | 'household'
    | 'account';
const TABS: { key: TabKey; label: string }[] = [
    { key: 'you', label: 'You' },
    { key: 'appearance', label: 'Appearance' },
    { key: 'health', label: 'Diet and health' },
    { key: 'emergency', label: 'Emergency' },
    { key: 'weather', label: 'Weather' },
    { key: 'notifications', label: 'Notifications' },
    { key: 'household', label: 'Household' },
    { key: 'account', label: 'Account' },
];

/**
 * Your profile (/account; Dec 4, 2026): everything about you that shapes the
 * rest of Veldrune, in one place. Your name; your diets, allergies and health
 * (which tailor recipes, the meal plan and the garden); your emergency card;
 * where your weather comes from; what buzzes your phone; each household's
 * location (for Hosts); and downloading your data or deleting your account.
 * Tabs live in ?tab=.
 */
export function AccountPage() {
    const { user } = useAuth();
    const [params, setParams] = useSearchParams();
    const raw = params.get('tab');
    const tab: TabKey = TABS.some((t) => t.key === raw) ? (raw as TabKey) : 'you';

    function setTab(key: TabKey) {
        const next = new URLSearchParams(params);
        if (key === 'you') next.delete('tab');
        else next.set('tab', key);
        setParams(next, { replace: true });
    }

    return (
        <Page
            eyebrow="Profile"
            title="Your profile"
            purpose={user?.email ? `Signed in as ${user.email}` : undefined}
        >
            <Tabs label="Profile sections" items={TABS} value={tab} onChange={setTab}>
                {tab === 'you' && <YouSection />}
                {tab === 'appearance' && <AppearanceSettings />}
                {tab === 'health' && <HealthSection />}
                {tab === 'emergency' && <EmergencySection />}
                {tab === 'weather' && (
                    <section className="section">
                        <header className="section-head">
                            <h2 className="section-head__title">Weather</h2>
                        </header>
                        <WeatherSettings />
                    </section>
                )}
                {tab === 'notifications' && <NotificationsSection />}
                {tab === 'household' && <HouseholdSettings />}
                {tab === 'account' && <AccountSection />}
            </Tabs>

            <p className="muted">
                <Link className="link" to="/privacy">
                    Privacy
                </Link>{' '}
                ·{' '}
                <Link className="link" to="/terms">
                    Terms
                </Link>{' '}
                ·{' '}
                <Link className="link" to="/account/reports">
                    Report a problem
                </Link>{' '}
                ·{' '}
                <Link className="link" to="/account/requests?tab=new">
                    Request a feature
                </Link>
            </p>
        </Page>
    );
}

function YouSection() {
    const profile = useMyProfile();
    if (profile.loading && !profile.data) return <Spinner />;
    if (profile.error) return <Alert tone="error">{profile.error}</Alert>;
    return <NameForm key={profile.data!.name} saved={profile.data!.name} />;
}

function NameForm({ saved }: { saved: string }) {
    const [name, setName] = useState(saved);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);

    async function submit(e: FormEvent) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
            await saveMyName(name);
            setNotice('Saved. Your households see the new name.');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="section">
            <header className="section-head">
                <h2 className="section-head__title">Your name</h2>
            </header>
            <p className="muted">How you appear to your households: on chores, messages, the calendar and everything you add.</p>
            <form onSubmit={(e) => void submit(e)}>
                <Stack gap="md">
                    <FormField label="Name" htmlFor="profileName">
                        <Input id="profileName" autoComplete="name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} required />
                    </FormField>
                    {error && <Alert tone="error">{error}</Alert>}
                    {notice && <Alert tone="success">{notice}</Alert>}
                    <div>
                        <Button type="submit" loading={busy} disabled={name.trim() === saved}>
                            Save
                        </Button>
                    </div>
                </Stack>
            </form>
            <p className="muted">
                Also here: your{' '}
                <Link className="link" to="/account?tab=health">
                    diet and health
                </Link>
                , your{' '}
                <Link className="link" to="/account?tab=emergency">
                    emergency card
                </Link>
                ,{' '}
                <Link className="link" to="/account?tab=weather">
                    where your weather comes from
                </Link>
                ,{' '}
                <Link className="link" to="/account?tab=notifications">
                    what buzzes your phone
                </Link>
                , and your{' '}
                <Link className="link" to="/account?tab=appearance">
                    appearance
                </Link>
                .
            </p>
        </section>
    );
}

function HealthSection() {
    const profile = useMyProfile();
    const { households } = useHouseholds();
    const [notice, setNotice] = useState<string | null>(null);
    if (profile.loading && !profile.data) return <Spinner />;
    if (profile.error) return <Alert tone="error">{profile.error}</Alert>;
    const p = profile.data!;
    return (
        <section className="section">
            <header className="section-head">
                <h2 className="section-head__title">Diet and health</h2>
            </header>
            <p className="muted">
                Diets and allergies are shared with your households so whoever cooks can plan. Health conditions stay private unless you share them.
                They tailor recipes, the meal plan, suggestions and the garden for you, in every household.
            </p>
            <Summary profile={p} />
            {households[0] && (
                <p className="muted">
                    Your food journal, goals, workouts and measurements live in{' '}
                    <Link className="link" to={`/h/${households[0].id}/health`}>
                        Health
                    </Link>
                    . They are yours alone: the Host sees a goal only if you tick “Let the Host of this household see my goals”,
                    and counts otherwise.
                </p>
            )}
            {notice && <Alert tone="success">{notice}</Alert>}
            <ProfileForm key={JSON.stringify(p)} profile={p} inline onDone={() => setNotice('Saved.')} />
            <p className="muted diet-disclaimer">
                Veldrune reads ingredient names, so it can miss what only a label shows. For allergies and medical diets, check labels, and follow your
                doctor or dietitian. People without a login (children, say) are set up under Manage in each household.
            </p>
        </section>
    );
}

/**
 * Your own emergency card through the Emergency tab's form, saved to the same
 * row the household reads. Any household works: the card belongs to the person,
 * not the household.
 */
function EmergencySection() {
    const { households, loading: householdsLoading } = useHouseholds();
    const { data: me } = useMyPersonId();
    const householdId = households[0]?.id ?? null;
    const { data, loading, error } = useEmergencyCards(householdId);
    const [notice, setNotice] = useState<string | null>(null);
    const mine = data?.find((p) => p.person_id === me) ?? null;

    return (
        <section className="section">
            <header className="section-head">
                <h2 className="section-head__title">Emergency card</h2>
            </header>
            <p className="muted">
                What someone helping would need to know: allergies, medicines, who to call and where things are kept. It shows in every
                household you're in unless you keep it to yourself, and the Emergency tab prints it for the fridge or a wallet.
            </p>
            {notice && <Alert tone="success">{notice}</Alert>}
            {householdsLoading ? (
                <Spinner />
            ) : !householdId ? (
                <p className="muted">Join a household to keep an emergency card.</p>
            ) : loading ? (
                <Spinner />
            ) : error ? (
                <Alert tone="error">{error}</Alert>
            ) : mine ? (
                <EmergencyCardForm person={mine} inline self onDone={() => setNotice('Saved.')} />
            ) : (
                <p className="muted">Your household details are still loading.</p>
            )}
        </section>
    );
}

function NotificationsSection() {
    const isAdmin = useIsPlatformAdmin();
    return (
        <section className="section">
            <header className="section-head">
                <h2 className="section-head__title">Notifications</h2>
            </header>
            <p className="muted">Everything lands in the bell. Phone notifications reach this device even with Veldrune closed.</p>
            <PushSetting />
            <h3>What buzzes your phone</h3>
            <PushKinds alwaysOpen />
            <EmailNotices />
            {/* Platform admins also choose the daily support summary (support_digest_email_phase19). */}
            {isAdmin.data && <SupportDigestSetting frame="profile" />}
        </section>
    );
}

function AccountSection() {
    const navigate = useNavigate();
    const [downloading, setDownloading] = useState(false);
    const [downloadError, setDownloadError] = useState<string | null>(null);
    const [typed, setTyped] = useState('');
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState<string | null>(null);

    async function handleDownload() {
        setDownloading(true);
        setDownloadError(null);
        try {
            await downloadMyData();
        } catch (err) {
            setDownloadError(getErrorMessage(err));
        } finally {
            setDownloading(false);
        }
    }

    async function handleDelete(event: FormEvent) {
        event.preventDefault();
        if (typed.trim().toUpperCase() !== CONFIRM_WORD) return;
        setDeleting(true);
        setDeleteError(null);
        try {
            await deleteMyAccount();
            navigate('/sign-in', { replace: true, state: { notice: 'Your account was deleted.' } });
        } catch (err) {
            setDeleteError(getErrorMessage(err));
            setDeleting(false);
        }
    }

    return (
        <Stack gap="lg">
            <section className="section">
                <header className="section-head">
                    <h2 className="section-head__title">Download your data</h2>
                </header>
                <p className="muted">
                    A file with everything Veldrune holds about you: your profile, households, diets and health, weather location, rewards cards,
                    messages you sent, and what you added. Google and phone notification keys are left out.
                </p>
                {downloadError && <Alert tone="error">{downloadError}</Alert>}
                <div>
                    <Button variant="secondary" loading={downloading} onClick={handleDownload}>
                        Download my data
                    </Button>
                </div>
            </section>

            <section className="section">
                <header className="section-head">
                    <h2 className="section-head__title">Delete your account</h2>
                </header>
                <p className="muted">This can't be undone. Download your data first if you'd like a copy.</p>
                <ul className="account-list">
                    <li>
                        Your diets, health conditions, food journal, goals, workouts, measurements, weather location, rewards
                        cards, private lists, notifications, devices and Google link are removed.
                    </li>
                    <li>
                        What you added to a household others still use (recipes, list items, messages) stays, shown as
                        from "Former member".
                    </li>
                    <li>A household where nobody else has a login is deleted with everything in it.</li>
                    <li>If you're the only Host of a household where others have logins, make someone else Host first.</li>
                </ul>
                <form onSubmit={handleDelete}>
                    <Stack gap="md">
                        <FormField label={`Type ${CONFIRM_WORD} to confirm`} htmlFor="confirm-delete">
                            <Input
                                id="confirm-delete"
                                autoComplete="off"
                                value={typed}
                                onChange={(event) => setTyped(event.target.value)}
                            />
                        </FormField>
                        {deleteError && <Alert tone="error">{deleteError}</Alert>}
                        <div>
                            <Button
                                type="submit"
                                variant="danger"
                                loading={deleting}
                                disabled={typed.trim().toUpperCase() !== CONFIRM_WORD}
                            >
                                Delete my account
                            </Button>
                        </div>
                    </Stack>
                </form>
            </section>
        </Stack>
    );
}
