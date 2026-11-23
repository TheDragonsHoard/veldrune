import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage, updatePassword } from '../../lib/auth';
import { AuthCard } from './AuthCard';
import { useAuth } from './useAuth';

export function ResetPasswordPage() {
    const { user, loading } = useAuth();
    const navigate = useNavigate();

    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Wait for the session from the reset link before deciding it's expired
    if (loading) return null;

    if (!user) {
        return (
            <AuthCard title="This link has expired" subtitle="Request a new one to continue.">
        <p className="center">
        <Link to="/forgot-password" className="link">Send a new reset link</Link>
        </p>
        </AuthCard>
    );
    }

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

        setBusy(true);
        try {
            await updatePassword(password);
            navigate('/app', { replace: true });
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <AuthCard title="Choose a new password" subtitle="At least 8 characters.">
    {error && <Alert tone="error">{error}</Alert>}
        <form onSubmit={handleSubmit}>
    <Stack gap="md">
    <FormField label="New password" htmlFor="password">
    <Input
        id="password"
    type="password"
    autoComplete="new-password"
    required
    value={password}
    onChange={(e) => setPassword(e.target.value)}
    />
    </FormField>
    <FormField label="Confirm new password" htmlFor="confirm">
    <Input
        id="confirm"
    type="password"
    autoComplete="new-password"
    required
    value={confirm}
    onChange={(e) => setConfirm(e.target.value)}
    />
    </FormField>
    <Button type="submit" fullWidth loading={busy}>
        Update password
    </Button>
    </Stack>
    </form>
    </AuthCard>
);
}
