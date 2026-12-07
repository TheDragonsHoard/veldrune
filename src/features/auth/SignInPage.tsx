import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage, resendConfirmation, signInWithEmail, signInWithGoogle } from '../../lib/auth';
import { AuthCard } from './AuthCard';
import { useAuth } from './useAuth';

export function SignInPage() {
    const { user } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const state = location.state as { from?: string; notice?: string } | null;
    const from = state?.from ?? '/app';

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<'email' | 'google' | 'resend' | null>(null);
    // The address to offer a new confirmation link to, when that is what stopped the sign-in
    const [notConfirmed, setNotConfirmed] = useState<string | null>(null);
    const [resent, setResent] = useState(false);

    if (user) return <Navigate to={from} replace />;

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError(null);
        setNotConfirmed(null);
        setResent(false);
        setBusy('email');
        try {
            await signInWithEmail(email.trim(), password);
            navigate(from, { replace: true });
        } catch (err) {
            const message = getErrorMessage(err);
            setError(message);
            // Supabase's answer for an account whose email was never confirmed
            if (/not confirmed/i.test(message)) setNotConfirmed(email.trim());
        } finally {
            setBusy(null);
        }
    }

    async function handleResend() {
        if (!notConfirmed) return;
        setError(null);
        setBusy('resend');
        try {
            await resendConfirmation(notConfirmed);
            setResent(true);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    async function handleGoogle() {
        setError(null);
        setBusy('google');
        try {
            await signInWithGoogle(); // the browser leaves for Google, then returns
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(null);
        }
    }

    return (
        <AuthCard title="Welcome back" subtitle="Sign in to your household.">
            {state?.notice && <Alert tone="success">{state.notice}</Alert>}
            {error && <Alert tone="error">{error}</Alert>}
            {notConfirmed && !resent && (
                <Button variant="secondary" fullWidth loading={busy === 'resend'} onClick={handleResend}>
                    Send the confirmation link again
                </Button>
            )}
            {notConfirmed && resent && (
                <Alert tone="success">
                    A new link is on its way to {notConfirmed}. Open it, then sign in.
                </Alert>
            )}

            <Button variant="secondary" fullWidth onClick={handleGoogle} loading={busy === 'google'}>
                Continue with Google
            </Button>

            <div className="divider">or</div>

            <form onSubmit={handleSubmit}>
                <Stack gap="md">
                    <FormField label="Email" htmlFor="email">
                        <Input
                            id="email"
                            type="email"
                            autoComplete="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                        />
                    </FormField>

                    <FormField label="Password" htmlFor="password">
                        <Input
                            id="password"
                            type="password"
                            autoComplete="current-password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                        />
                    </FormField>

                    <div className="row row-between">
                        <Link to="/forgot-password" className="link">
                            Forgot password?
                        </Link>
                    </div>

                    <Button type="submit" fullWidth loading={busy === 'email'}>
                        Sign in
                    </Button>
                </Stack>
            </form>

            <p className="muted center">
                New here? <Link to="/sign-up" className="link">Create an account</Link>
            </p>
            <p className="muted center auth-legal">
                <Link to="/welcome" className="link">What is Veldrune?</Link> ·{' '}
                <Link to="/privacy" className="link">Privacy</Link> · <Link to="/terms" className="link">Terms</Link>
            </p>
        </AuthCard>
    );
}
