import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Card, FormField, Input, Stack } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAuth } from '../auth';
import { deleteMyAccount, downloadMyData } from './accountApi';

const CONFIRM_WORD = 'DELETE';

/** Your account: download your data, delete your account, and the privacy and terms pages. */
export function AccountPage() {
    const { user } = useAuth();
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
        <Stack gap="xl">
            <header className="page-heading">
                <p className="eyebrow">Account</p>
                <h1>Your account</h1>
                {user?.email && <p className="muted">Signed in as {user.email}</p>}
            </header>

            <Card className="account-card">
                <h2>Download your data</h2>
                <p className="muted">
                    A file with everything Veldrune holds about you: your profile, households, diets and health, rewards
                    cards, messages you sent, and what you added. Google and phone notification keys are left out.
                </p>
                {downloadError && <Alert tone="error">{downloadError}</Alert>}
                <div>
                    <Button variant="secondary" loading={downloading} onClick={handleDownload}>
                        Download my data
                    </Button>
                </div>
            </Card>

            <Card className="account-card">
                <h2>Delete your account</h2>
                <p className="muted">This can't be undone. Download your data first if you'd like a copy.</p>
                <ul className="account-list">
                    <li>Your diets, health, rewards cards, private lists, notifications, devices and Google link are removed.</li>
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
            </Card>

            <p className="muted">
                <Link className="link" to="/privacy">
                    Privacy
                </Link>{' '}
                ·{' '}
                <Link className="link" to="/terms">
                    Terms
                </Link>
            </p>
        </Stack>
    );
}
