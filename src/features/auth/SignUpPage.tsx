import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Alert, Button, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage, resendConfirmation, signInWithGoogle, signUpWithEmail } from '../../lib/auth';
import { AuthCard } from './AuthCard';
import { useAuth } from './useAuth';

export function SignUpPage() {
    const { user } = useAuth();

    const [fullName, setFullName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState<'email' | 'google' | 'resend' | null>(null);
    const [sentTo, setSentTo] = useState<string | null>(null);
    const [resent, setResent] = useState(false);

    if (user) return <Navigate to="/app" replace />;

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setError(null);

        if (password.length < 8) {
            setError('Password must be at least 8 characters.');
            return;
        }
        if (password !== confirm) {
            setError('Passwords do not match.');
            return;
        }

        setBusy('email');
        try {
            const data = await signUpWithEmail({
                email: email.trim(),
                password,
                fullName: fullName.trim(),
            });
            // No session means email confirmation is on: show the "check your inbox" state.
            // With confirmation off, the session arrives immediately and the redirect above takes over.
            if (!data.session) setSentTo(email.trim());
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    async function handleResend() {
        if (!sentTo) return;
        setError(null);
        setBusy('resend');
        try {
            await resendConfirmation(sentTo);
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
            await signInWithGoogle();
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(null);
        }
    }

    if (sentTo) {
        return (
            <AuthCard title="Check your email" subtitle={`We sent a confirmation link to ${sentTo}.`}>
                <Alert tone="success">Open the link to finish creating your account.</Alert>
                <p className="muted">
                    The link works once and expires after a day. Until it is opened, the account can't sign
                    in. If nothing arrived, look in the spam folder before sending it again.
                </p>
                {error && <Alert tone="error">{error}</Alert>}
                {resent ? (
                    <Alert tone="success">Another link is on its way to {sentTo}.</Alert>
                ) : (
                    <Button variant="secondary" fullWidth loading={busy === 'resend'} onClick={handleResend}>
                        Send the link again
                    </Button>
                )}
                <p className="muted center">
                    <Link to="/sign-in" className="link">Back to sign in</Link>
                </p>
            </AuthCard>
        );
    }

    return (
        <AuthCard title="Create your account" subtitle="Begin organizing your household.">
            {error && <Alert tone="error">{error}</Alert>}

            <Button variant="secondary" fullWidth onClick={handleGoogle} loading={busy === 'google'}>
                Continue with Google
            </Button>

            <div className="divider">or</div>

            <form onSubmit={handleSubmit}>
                <Stack gap="md">
                    <FormField label="Your name" htmlFor="fullName">
                        <Input
                            id="fullName"
                            autoComplete="name"
                            required
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                        />
                    </FormField>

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

                    <FormField label="Password" htmlFor="password" hint="At least 8 characters.">
                        <Input
                            id="password"
                            type="password"
                            autoComplete="new-password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                        />
                    </FormField>

                    <FormField label="Confirm password" htmlFor="confirm">
                        <Input
                            id="confirm"
                            type="password"
                            autoComplete="new-password"
                            required
                            value={confirm}
                            onChange={(e) => setConfirm(e.target.value)}
                        />
                    </FormField>

                    <Button type="submit" fullWidth loading={busy === 'email'}>
                        Create account
                    </Button>
                </Stack>
            </form>

            <p className="muted center">
                Already have an account? <Link to="/sign-in" className="link">Sign in</Link>
            </p>
            <p className="muted center auth-legal">
                Creating an account means you agree to the <Link to="/terms" className="link">Terms</Link> and have read
                the <Link to="/privacy" className="link">Privacy</Link> page. Accounts are for people 13 and older.
            </p>
        </AuthCard>
    );
}
