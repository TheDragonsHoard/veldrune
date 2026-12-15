import { lazy, useEffect, type ComponentType } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { AppShell, AuthLayout, LegalLayout } from './components/layout';
import { RequireAuth } from './features/auth/RequireAuth';
import { AdminShell } from './features/admin/AdminShell';
import { RequirePlatformAdmin } from './features/admin/RequirePlatformAdmin';

/*
  Each page is its own download, fetched the first time it's opened, so a phone
  doesn't load the whole app before showing anything. Once the first page is up,
  the rest download quietly in the background, so moving between sections stays
  instant. AnimatedOutlet shows a spinner while a page is still arriving.
*/

type PageModule = Record<string, ComponentType>;

const pageLoaders = {
    SignInPage: () => import('./features/auth/SignInPage'),
    SignUpPage: () => import('./features/auth/SignUpPage'),
    ForgotPasswordPage: () => import('./features/auth/ForgotPasswordPage'),
    ResetPasswordPage: () => import('./features/auth/ResetPasswordPage'),
    DashboardPage: () => import('./features/dashboard/DashboardPage'),
    HouseholdPage: () => import('./features/households/HouseholdPage'),
    CalendarPage: () => import('./features/calendar/CalendarPage'),
    ForecastPage: () => import('./features/weather/ForecastPage'),
    NewHouseholdPage: () => import('./features/households/NewHouseholdPage'),
    ShoppingPage: () => import('./features/shopping/ShoppingPage'),
    KitchenPage: () => import('./features/kitchen/KitchenPage'),
    FindRecipesPage: () => import('./features/kitchen/FindRecipesPage'),
    CookNowPage: () => import('./features/suggest/CookNowPage'),
    RecipeReaderPage: () => import('./features/kitchen/RecipeReaderPage'),
    SaveRecipeRedirect: () => import('./features/kitchen/SaveRecipeRedirect'),
    ChoresPage: () => import('./features/chores/ChoresPage'),
    PetsPage: () => import('./features/pets/PetsPage'),
    MessagesPage: () => import('./features/messages/MessagesPage'),
    BudgetPage: () => import('./features/budget/BudgetPage'),
    ManagePage: () => import('./features/households/ManagePage'),
    HealthPage: () => import('./features/health/HealthPage'),

    GardenPage: () => import('./features/garden/GardenPage'),
    GardenCropPage: () => import('./features/garden/GardenCropPage'),
    HouseplantsPage: () => import('./features/houseplants/HouseplantsPage'),
    HouseplantPage: () => import('./features/houseplants/HouseplantPage'),
    SpeciesPage: () => import('./features/houseplants/SpeciesPage'),
    AccountPage: () => import('./features/account/AccountPage'),
    ReportProblemPage: () => import('./features/account/ReportProblemPage'),
    FeatureRequestsPage: () => import('./features/requests/FeatureRequestsPage'),
    AdminOverviewPage: () => import('./features/admin/AdminOverviewPage'),
    AdminUsersPage: () => import('./features/admin/AdminUsersPage'),
    AdminHouseholdsPage: () => import('./features/admin/AdminHouseholdsPage'),
    AdminIssuesPage: () => import('./features/admin/AdminIssuesPage'),
    AdminIntegrationsPage: () => import('./features/admin/AdminIntegrationsPage'),
    AdminPricesPage: () => import('./features/admin/AdminPricesPage'),
    AdminSourcesPage: () => import('./features/admin/AdminSourcesPage'),
    AdminAuditPage: () => import('./features/admin/AdminAuditPage'),
    AdminUsagePage: () => import('./features/admin/AdminUsagePage'),
    AdminErrorsPage: () => import('./features/admin/AdminErrorsPage'),
    PrivacyPage: () => import('./features/legal/PrivacyPage'),
    TermsPage: () => import('./features/legal/TermsPage'),
    ContactPage: () => import('./features/legal/ContactPage'),
    WelcomePage: () => import('./features/legal/WelcomePage'),
} satisfies Record<string, () => Promise<unknown>>;

type PageName = keyof typeof pageLoaders;

/** A page that downloads the first time it's shown. Pages are named exports. */
function page(name: PageName) {
    return lazy(async () => {
        const module = (await pageLoaders[name]()) as PageModule;
        return { default: module[name] };
    });
}

const SignInPage = page('SignInPage');
const SignUpPage = page('SignUpPage');
const ForgotPasswordPage = page('ForgotPasswordPage');
const ResetPasswordPage = page('ResetPasswordPage');
const DashboardPage = page('DashboardPage');
const HouseholdPage = page('HouseholdPage');
const CalendarPage = page('CalendarPage');
const ForecastPage = page('ForecastPage');
const NewHouseholdPage = page('NewHouseholdPage');
const ShoppingPage = page('ShoppingPage');
const KitchenPage = page('KitchenPage');
const FindRecipesPage = page('FindRecipesPage');
const CookNowPage = page('CookNowPage');
const RecipeReaderPage = page('RecipeReaderPage');
const SaveRecipeRedirect = page('SaveRecipeRedirect');
const ChoresPage = page('ChoresPage');
const PetsPage = page('PetsPage');
const MessagesPage = page('MessagesPage');
const BudgetPage = page('BudgetPage');
const ManagePage = page('ManagePage');

const GardenPage = page('GardenPage');
const GardenCropPage = page('GardenCropPage');
const HouseplantsPage = page('HouseplantsPage');

/**
 * Houseplants lived under Garden for a day (garden/houseplants/:id, garden/species/:taxon);
 * notifications and bookmarks from then land on the Houseplants tab's pages.
 */
function OldHouseplantLink({ to }: { to: 'plant' | 'library' }) {
    const { householdId = '', plantId = '', taxon = '' } = useParams();
    const path = to === 'plant' ? `/h/${householdId}/plants/${plantId}` : `/h/${householdId}/plants/library/${encodeURIComponent(taxon)}`;
    return <Navigate to={path} replace />;
}
/**
 * Lists and Trends moved into the Shopping and Budget tabs (Dec 4, 2026). Old
 * bookmarks, shared links and notifications still land on the right section.
 */
function MovedLists() {
    const { householdId = '' } = useParams();
    const list = new URLSearchParams(useLocation().search).get('list');
    return <Navigate to={`/h/${householdId}/shopping?tab=lists${list ? `&list=${encodeURIComponent(list)}` : ''}`} replace />;
}

/**
 * Meals and the pantry moved into the Kitchen tab (Dec 4, 2026), so old links
 * and notifications still land on the right section.
 */
function MovedMeals() {
    const { householdId = '' } = useParams();
    const week = new URLSearchParams(useLocation().search).get('week');
    return <Navigate to={`/h/${householdId}/kitchen?tab=meals${week ? `&week=${encodeURIComponent(week)}` : ''}`} replace />;
}

function MovedPantry() {
    const { householdId = '' } = useParams();
    return <Navigate to={`/h/${householdId}/kitchen?tab=pantry`} replace />;
}

/**
 * Medicines and emergency cards moved into the Health tab (Dec 4, 2026). Old
 * links, bookmarks and notifications still land on the right section.
 */
function MovedMeds() {
    const { householdId = '' } = useParams();
    const view = new URLSearchParams(useLocation().search).get('tab');
    const meds = view === 'list' || view === 'care' ? `&meds=${view}` : '';
    return <Navigate to={`/h/${householdId}/health?tab=meds${meds}`} replace />;
}

function MovedEmergency() {
    const { householdId = '' } = useParams();
    return <Navigate to={`/h/${householdId}/health?tab=emergency`} replace />;
}

const TREND_SECTIONS = ['spending', 'stores', 'items', 'kitchen'];

function MovedTrends() {
    const { householdId = '' } = useParams();
    const section = new URLSearchParams(useLocation().search).get('tab');
    const trend = section && TREND_SECTIONS.includes(section) ? `&trend=${section}` : '';
    return <Navigate to={`/h/${householdId}/budget?tab=trends${trend}`} replace />;
}

const HouseplantPage = page('HouseplantPage');
const SpeciesPage = page('SpeciesPage');
const HealthPage = page('HealthPage');
const AccountPage = page('AccountPage');
const ReportProblemPage = page('ReportProblemPage');
const FeatureRequestsPage = page('FeatureRequestsPage');
const AdminOverviewPage = page('AdminOverviewPage');
const AdminUsersPage = page('AdminUsersPage');
const AdminHouseholdsPage = page('AdminHouseholdsPage');
const AdminIssuesPage = page('AdminIssuesPage');
const AdminIntegrationsPage = page('AdminIntegrationsPage');
const AdminPricesPage = page('AdminPricesPage');
const AdminSourcesPage = page('AdminSourcesPage');
const AdminAuditPage = page('AdminAuditPage');
const AdminUsagePage = page('AdminUsagePage');
const AdminErrorsPage = page('AdminErrorsPage');
const PrivacyPage = page('PrivacyPage');
const TermsPage = page('TermsPage');
const ContactPage = page('ContactPage');
const WelcomePage = page('WelcomePage');

/**
 * After the first page is up, fetches the others in the background. It waits a few
 * seconds first: while the first page waits on its data the browser looks idle, and
 * starting then would compete with that page on a slow phone connection.
 */
const PRELOAD_AFTER_MS = 4000;

function usePreloadPages() {
    useEffect(() => {
        const preload = () => {
            for (const load of Object.values(pageLoaders)) void load().catch(() => undefined);
        };
        let idleId: number | undefined;
        const timer = setTimeout(() => {
            // Safari has no requestIdleCallback; there the delay alone does the job
            if ('requestIdleCallback' in window) idleId = window.requestIdleCallback(preload, { timeout: 4000 });
            else preload();
        }, PRELOAD_AFTER_MS);
        return () => {
            clearTimeout(timer);
            if (idleId !== undefined) window.cancelIdleCallback(idleId);
        };
    }, []);
}

export default function App() {
    usePreloadPages();

    return (
        <Routes>
            {/* Public: sign-in, sign-up, and password recovery */}
            <Route element={<AuthLayout />}>
                <Route path="/sign-in" element={<SignInPage />} />
                <Route path="/sign-up" element={<SignUpPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
            </Route>

            {/* Public: welcome, privacy, terms and contact, readable without signing in */}
            <Route element={<LegalLayout />}>
                <Route path="/welcome" element={<WelcomePage />} />
                <Route path="/privacy" element={<PrivacyPage />} />
                <Route path="/terms" element={<TermsPage />} />
                <Route path="/contact" element={<ContactPage />} />
            </Route>

            {/* Protected: requires a signed-in user */}
            <Route element={<RequireAuth />}>
                <Route element={<AppShell />}>
                    <Route path="/app" element={<DashboardPage />} />
                    <Route path="/messages" element={<MessagesPage />} />
                    <Route path="/messages/:conversationId" element={<MessagesPage />} />
                    <Route path="/h/:householdId" element={<HouseholdPage />} />
                    <Route path="/h/:householdId/calendar" element={<CalendarPage />} />
                    <Route path="/h/:householdId/calendar/forecast" element={<ForecastPage />} />
                    <Route path="/h/:householdId/shopping" element={<ShoppingPage />} />
                    <Route path="/h/:householdId/lists" element={<MovedLists />} />
                    <Route path="/h/:householdId/kitchen" element={<KitchenPage />} />
                    <Route path="/h/:householdId/kitchen/find" element={<FindRecipesPage />} />
                    <Route path="/h/:householdId/kitchen/now" element={<CookNowPage />} />
                    <Route path="/h/:householdId/kitchen/:recipeId" element={<RecipeReaderPage />} />
                    <Route path="/h/:householdId/pantry" element={<MovedPantry />} />
                    <Route path="/h/:householdId/chores" element={<ChoresPage />} />
                    <Route path="/h/:householdId/pets" element={<PetsPage />} />
                    <Route path="/h/:householdId/budget" element={<BudgetPage />} />
                    <Route path="/h/:householdId/trends" element={<MovedTrends />} />
                    <Route path="/h/:householdId/manage" element={<ManagePage />} />
                    <Route path="/h/:householdId/health" element={<HealthPage />} />
                    <Route path="/h/:householdId/emergency" element={<MovedEmergency />} />
                    <Route path="/h/:householdId/meals" element={<MovedMeals />} />
                    <Route path="/h/:householdId/garden" element={<GardenPage />} />
                    <Route path="/h/:householdId/plants" element={<HouseplantsPage />} />
                    <Route path="/h/:householdId/plants/library/:taxon" element={<SpeciesPage />} />
                    <Route path="/h/:householdId/plants/:plantId" element={<HouseplantPage />} />
                    <Route path="/h/:householdId/garden/houseplants/:plantId" element={<OldHouseplantLink to="plant" />} />
                    <Route path="/h/:householdId/garden/species/:taxon" element={<OldHouseplantLink to="library" />} />
                    <Route path="/h/:householdId/garden/:cropKey" element={<GardenCropPage />} />
                    <Route path="/h/:householdId/meds" element={<MovedMeds />} />
                    <Route path="/new-household" element={<NewHouseholdPage />} />
                    <Route path="/account" element={<AccountPage />} />
                <Route path="/account/reports" element={<ReportProblemPage />} />
                <Route path="/account/requests" element={<FeatureRequestsPage />} />
                    {/* Where the "Save to Veldrune" bookmark button lands */}
                    <Route path="/save-recipe" element={<SaveRecipeRedirect />} />
                </Route>
            </Route>

            {/* The platform admin dashboard: its own frame, gated by the database */}
            <Route element={<RequireAuth />}>
                <Route
                    path="/admin"
                    element={
                        <RequirePlatformAdmin>
                            <AdminShell />
                        </RequirePlatformAdmin>
                    }
                >
                    <Route index element={<AdminOverviewPage />} />
                    <Route path="usage" element={<AdminUsagePage />} />
                    <Route path="users" element={<AdminUsersPage />} />
                    <Route path="households" element={<AdminHouseholdsPage />} />
                    <Route path="issues" element={<AdminIssuesPage />} />
                    <Route path="errors" element={<AdminErrorsPage />} />
                    <Route path="integrations" element={<AdminIntegrationsPage />} />
                    <Route path="prices" element={<AdminPricesPage />} />
                    <Route path="sources" element={<AdminSourcesPage />} />
                    <Route path="audit" element={<AdminAuditPage />} />
                </Route>
            </Route>

            <Route path="/" element={<Navigate to="/app" replace />} />
            <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
    );
}
