import { useState } from 'react';
import { Button, Input } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';

interface AdminActionFormProps {
    /** The button that opens the form: "Disable login", "Remove member". */
    label: string;
    /** What pressing the form's own button does. */
    confirmLabel: string;
    /** Writes "Delete" in the danger style and asks twice. */
    danger?: boolean;
    /** One line saying what will happen, shown once the form is open. */
    description?: string;
    /** An extra field the action needs (a role, a new name). */
    extra?: { label: string; value: string; onChange: (value: string) => void; placeholder?: string };
    /** When given, the extra field is a picker instead of a text box. */
    choices?: { value: string; label: string }[];
    onRun: (reason: string) => Promise<void>;
}

/**
 * The confirmation step every admin action has (admin_dashboard_phase9): the
 * button opens a panel with a written reason, and nothing runs until the reason
 * is long enough for the database to accept it. The database enforces the same
 * rule again, so the panel can't be skipped by calling the function directly.
 */
export function AdminActionForm({ label, confirmLabel, danger, description, extra, choices, onRun }: AdminActionFormProps) {
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState(false);

    const longEnough = reason.trim().length >= 10;

    async function run() {
        if (!longEnough) return;
        setBusy(true);
        setError(null);
        try {
            await onRun(reason);
            setDone(true);
            setOpen(false);
            setReason('');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    if (done) return <p className="admin-action__done">Done.</p>;

    if (!open) {
        return (
            <Button
                size="sm"
                variant={danger ? 'danger' : 'secondary'}
                onClick={() => setOpen(true)}
                aria-expanded={false}
            >
                {label}
            </Button>
        );
    }

    return (
        <div className="admin-action">
            {description && <p className="admin-action__note">{description}</p>}
            {extra && (
                <label className="admin-action__field">
                    <span className="admin-action__label">{extra.label}</span>
                    {choices ? (
                        <select
                            className="input"
                            value={extra.value}
                            onChange={(e) => extra.onChange(e.target.value)}
                        >
                            {choices.map((choice) => (
                                <option key={choice.value} value={choice.value}>
                                    {choice.label}
                                </option>
                            ))}
                        </select>
                    ) : (
                        <Input value={extra.value} placeholder={extra.placeholder} onChange={(e) => extra.onChange(e.target.value)} />
                    )}
                </label>
            )}
            <label className="admin-action__field">
                <span className="admin-action__label">Reason (kept in the audit log)</span>
                <Input
                    value={reason}
                    placeholder="At least 10 characters"
                    onChange={(e) => setReason(e.target.value)}
                    autoFocus
                />
            </label>
            {error && <p className="admin-action__error">{error}</p>}
            <div className="admin-action__buttons">
                <Button size="sm" variant={danger ? 'danger' : 'primary'} loading={busy} disabled={!longEnough} onClick={() => void run()}>
                    {confirmLabel}
                </Button>
                <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                        setOpen(false);
                        setError(null);
                        setReason('');
                    }}
                >
                    Cancel
                </Button>
            </div>
        </div>
    );
}
