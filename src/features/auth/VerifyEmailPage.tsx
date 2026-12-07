import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Wordmark } from '../../components/brand';
import { Alert, Button, Stack } from '../../components/ui';
import { forgetPushOnSignOut } from '../notifications';
import { getErrorMessage, resendConfirmation, signOut } from '../../lib/auth';
import { AuthCard } from './AuthCard';
import { useAuth } from './useAuth';

/**
 * The gate for an account whose email hasn't been confirmed (Dec 7, 2026): the
 * session exists, but nothing of the household opens until the link in the
 * confirmation email has been used. RequireAuth shows this instead of the app,
 * so verification holds whatever the project lets a sign-in do.
 */
export function VerifyEmailPage({ email }: { email: string }) {
    const { refreshUser } = useAuth();
    const navigate = useNavigate();

    const [busy, setBusy] = useState<'resend' | 'check' | 'out' | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [sent, setSent] = useState(false);

    async function handleResend() {
        setError(null);
        setBusy('resend');
        try {
            await resendConfirmation(email);
            setSent(true);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    async function handleCheck() {
        setError(null);
        setBusy('check');
        try {
            // Reads the account from the server, so a link opened in another tab counts
            await refreshUser();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(null);
        }
    }

    async function handleSignOut() {
        setError(null);
        setBusy('out');
        try {
            // This device stops getting a person's notifications
            await forgetPushOnSignOut();
            await signOut();
            navigate('/sign-in', { replace: true });
        } catch (err) {
            setError(getErrorMessage(err));
            setBusy(null);
        }
    }

    // The signed-out shell, since this stands in for the app rather than a page inside it
    return (
        <div className="auth-shell">
            <header className="auth-header">
                <Wordmark to="/" />
            </header>
            <main className="auth-main">
                <AuthCard title="Confirm your email" subtitle="One more step, then your household is open.">
                    <p>
                        We sent a link to <strong>{email}</strong>. Open it in this browser, then come back and
                        check.
                    </p>
                    <p className="muted">
                        The link works once and expires after a day. If nothing arrived, look in the spam folder
                        before sending it again.
                    </p>

                    {sent && (
                        <Alert tone="success">
                            Another link is on its way to {email}. It can take a minute to arrive.
                        </Alert>
                    )}
                    {error && <Alert tone="error">{error}</Alert>}

                    <Stack gap="md">
                        <Button fullWidth loading={busy === 'check'} onClick={handleCheck}>
                            I've confirmed my email
                        </Button>
                        <Button variant="secondary" fullWidth loading={busy === 'resend'} onClick={handleResend}>
                            Send the link again
                        </Button>
                    </Stack>

                    <p className="muted center">
                        Wrong address?{' '}
                        <button type="button" className="text-button" onClick={handleSignOut} disabled={busy === 'out'}>
                            Use a different account
                        </button>
                    </p>
                    <p className="muted center auth-legal">
                        Confirming an email keeps a household's calendar, messages and health notes with the
                        person they belong to. Read the <Link to="/privacy" className="link">Privacy</Link> page.
                    </p>
                </AuthCard>
            </main>
        </div>
    );
}
