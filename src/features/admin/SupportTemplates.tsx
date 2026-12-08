import { useState } from 'react';
import { Alert, Button, FormField, Input, Spinner } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { useAsyncData } from '../../lib/useAsyncData';
import { fetchAdminTemplates, saveAdminTemplate } from './adminApi';

/**
 * The five replies support sends most, kept in the database so they can be
 * edited without a deploy (support_inbox_phase13). Every change needs a reason
 * and lands in the audit log; the reply composer offers them by name.
 */
export function SupportTemplates() {
    const templates = useAsyncData(['admin-templates'], fetchAdminTemplates);
    const [id, setId] = useState<string | null>(null);
    const [name, setName] = useState('');
    const [body, setBody] = useState('');
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [saved, setSaved] = useState<string | null>(null);

    function edit(next: { id: string; name: string; body: string }) {
        setId(next.id);
        setName(next.name);
        setBody(next.body);
        setReason('');
        setSaved(null);
        setError(null);
    }

    const ready = id !== null && name.trim().length > 0 && body.trim().length > 0 && reason.trim().length >= 10;

    async function save() {
        if (!ready) return;
        setBusy(true);
        setError(null);
        try {
            await saveAdminTemplate({ id, name, body, reason });
            await templates.refresh();
            setSaved('Saved.');
            setReason('');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <section className="admin-section">
            <h2 className="admin-section__title">Reply templates</h2>
            <p className="muted">
                The words support starts from. Editing one changes it for every future reply; the replies already
                sent keep the words they were sent with.
            </p>

            {templates.error && <Alert tone="error">{templates.error}</Alert>}
            {templates.loading && !templates.data && <Spinner />}

            <div className="admin-template-list" role="group" aria-label="Templates">
                {(templates.data ?? []).map((template) => (
                    <button
                        key={template.id}
                        type="button"
                        className="admin-chip"
                        aria-pressed={id === template.id}
                        onClick={() => edit(template)}
                    >
                        {template.name}
                    </button>
                ))}
            </div>

            {id ? (
                <div className="admin-action">
                    <FormField label="Template name" htmlFor="template-name">
                        <Input
                            id="template-name"
                            value={name}
                            maxLength={60}
                            onChange={(e) => setName(e.target.value)}
                        />
                    </FormField>
                    <FormField label="The reply" htmlFor="template-body">
                        <textarea
                            id="template-body"
                            className="input admin-action__body"
                            rows={6}
                            maxLength={4000}
                            value={body}
                            onChange={(e) => setBody(e.target.value)}
                        />
                    </FormField>
                    <label className="admin-action__field">
                        <span className="admin-action__label">Reason (kept in the audit log)</span>
                        <Input
                            value={reason}
                            placeholder="At least 10 characters"
                            onChange={(e) => setReason(e.target.value)}
                        />
                    </label>
                    {error && <p className="admin-action__error">{error}</p>}
                    {saved && <p className="admin-action__done">{saved}</p>}
                    <div className="admin-action__buttons">
                        <Button size="sm" loading={busy} disabled={!ready} onClick={() => void save()}>
                            Save template
                        </Button>
                        <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                                setId(null);
                                setSaved(null);
                                setError(null);
                            }}
                        >
                            Done
                        </Button>
                    </div>
                </div>
            ) : (
                <p className="empty-line">Choose a template to edit it.</p>
            )}
        </section>
    );
}
