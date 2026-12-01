import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell, AuthLayout } from './components/layout';
import {
    ForgotPasswordPage,
    RequireAuth,
    ResetPasswordPage,
    SignInPage,
    SignUpPage,
} from './features/auth';
import { DashboardPage } from './features/dashboard/DashboardPage';
import { ChoresPage } from './features/chores';
import { HouseholdPage, NewHouseholdPage } from './features/households';
import {
    FindRecipesPage,
    KitchenPage,
    PantryPage,
    RecipeReaderPage,
    SaveRecipeRedirect,
} from './features/kitchen';
import { ListsPage } from './features/lists';
import { MessagesPage } from './features/messages';
import { PetsPage } from './features/pets';
import { ShoppingPage } from './features/shopping';

export default function App() {
    return (
        <Routes>
            {/* Public: sign-in, sign-up, and password recovery */}
            <Route element={<AuthLayout />}>
                <Route path="/sign-in" element={<SignInPage />} />
                <Route path="/sign-up" element={<SignUpPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
            </Route>

            {/* Protected: requires a signed-in user */}
            <Route element={<RequireAuth />}>
                <Route element={<AppShell />}>
                    <Route path="/app" element={<DashboardPage />} />
                    <Route path="/messages" element={<MessagesPage />} />
                    <Route path="/messages/:conversationId" element={<MessagesPage />} />
                    <Route path="/h/:householdId" element={<HouseholdPage />} />
                    <Route path="/h/:householdId/shopping" element={<ShoppingPage />} />
                    <Route path="/h/:householdId/lists" element={<ListsPage />} />
                    <Route path="/h/:householdId/kitchen" element={<KitchenPage />} />
                    <Route path="/h/:householdId/kitchen/find" element={<FindRecipesPage />} />
                    <Route path="/h/:householdId/kitchen/:recipeId" element={<RecipeReaderPage />} />
                    <Route path="/h/:householdId/pantry" element={<PantryPage />} />
                    <Route path="/h/:householdId/chores" element={<ChoresPage />} />
                    <Route path="/h/:householdId/pets" element={<PetsPage />} />
                    <Route path="/new-household" element={<NewHouseholdPage />} />
                    {/* Where the "Save to Veldrune" bookmark button lands */}
                    <Route path="/save-recipe" element={<SaveRecipeRedirect />} />
                </Route>
            </Route>

            <Route path="/" element={<Navigate to="/app" replace />} />
            <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
    );
}
