import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage, requestPasswordReset } from '../../lib/auth';
import { AuthCard } from './AuthCard';

export function ForgotPasswordPage() {
    const [email, setEmail] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [sent, setSent] = useState(false);

    async function handleSubmit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await requestPasswordReset(email.trim());
            setSent(true);
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <AuthCard title="Reset your password" subtitle="We'll email you a link to choose a new one.">
            {sent ? (
                <Alert tone="success">
                    If an account exists for that email, a reset link is on its way.
                </Alert>
            ) : (
                <>
                    {error && <Alert tone="error">{error}</Alert>}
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
                            <Button type="submit" fullWidth loading={busy}>
                                Send reset link
                            </Button>
                        </Stack>
                    </form>
                </>
            )}

            <p className="muted center">
                <Link to="/sign-in" className="link">Back to sign in</Link>
            </p>
        </AuthCard>
    );
}
