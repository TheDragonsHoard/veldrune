import { useState } from 'react';
import { Alert, Button, Input, Select } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { localDay } from '../../lib/dates';
import { fetchAnalystExport } from './adminPricesApi';
import { ANALYST_DOWNLOADS, downloadName, toCsv, type AnalystDownload } from './adminPricesMath';

/**
 * The analyst views as CSV files (analyst_downloads_phase86b, Dec 11, 2026), in
 * place of a database login the owner chose not to give. The rows come from the
 * same views a login would have read, so they carry no household or person,
 * and totals only cover groups of 10 households or more. Each download is
 * confirmed with a written reason and logged before any row leaves the database.
 */
export function AdminDownloads() {
    return (
        <section className="admin-section" aria-labelledby="admin-downloads-title">
            <h2 className="admin-section__title" id="admin-downloads-title">
                Downloads
            </h2>
            <p className="admin-meta">
                The analyst views as CSV files for a spreadsheet. No household or person is in any of them, and each
                download is kept in the audit log with your reason.
            </p>
            <ul className="admin-list">
                {ANALYST_DOWNLOADS.map((download) => (
                    <DownloadCard key={download.dataset} download={download} />
                ))}
            </ul>
        </section>
    );
}

function DownloadCard({ download }: { download: AnalystDownload }) {
    const [days, setDays] = useState(download.choices[1]?.days ?? download.choices[0].days);
    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState('');
    const selectId = `download-${download.dataset}-window`;
    const reasonId = `download-${download.dataset}-reason`;
    const ready = reason.trim().length >= 10;

    async function save() {
        if (!ready) return;
        setBusy(true);
        setError(null);
        setDone('');
        try {
            const { rows, capped } = await fetchAnalystExport(download.dataset, days, reason);
            const blob = new Blob([toCsv(download.columns, rows)], { type: 'text/csv;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = downloadName(download.dataset, localDay());
            document.body.append(link);
            link.click();
            link.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            setDone(
                capped
                    ? `Saved the newest ${rows.length.toLocaleString()} rows. Choose a shorter window for the rest.`
                    : `Saved ${rows.length.toLocaleString()} ${rows.length === 1 ? 'row' : 'rows'}.`,
            );
            setOpen(false);
            setReason('');
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <li className="admin-card">
            <div className="admin-card__head">
                <div>
                    <h3 className="admin-card__title">{download.title}</h3>
                    <p className="admin-card__sub">{download.note}</p>
                </div>
            </div>
            {error && !open && <Alert tone="error">{error}</Alert>}
            <div className="admin-actions">
                <label className="admin-action__field" htmlFor={selectId}>
                    <span className="admin-action__label">How far back</span>
                    <Select id={selectId} value={days} onChange={(e) => setDays(Number(e.target.value))}>
                        {download.choices.map((choice) => (
                            <option key={choice.days} value={choice.days}>
                                {choice.label}
                            </option>
                        ))}
                    </Select>
                </label>
                {!open && (
                    <Button
                        size="sm"
                        variant="secondary"
                        loading={busy}
                        onClick={() => {
                            setOpen(true);
                            setError(null);
                            setDone('');
                        }}
                    >
                        Download {download.title.toLowerCase()}
                    </Button>
                )}
            </div>
            {open && (
                <div className="admin-action">
                    <p className="admin-action__note">
                        This download is kept in the audit log with your reason and can include up to 50,000 rows.
                    </p>
                    <label className="admin-action__field" htmlFor={reasonId}>
                        <span className="admin-action__label">Reason (kept in the audit log)</span>
                        <Input
                            id={reasonId}
                            value={reason}
                            placeholder="At least 10 characters"
                            onChange={(e) => setReason(e.target.value)}
                            autoFocus
                        />
                    </label>
                    {error && <p className="admin-action__error">{error}</p>}
                    <div className="admin-action__buttons">
                        <Button size="sm" variant="secondary" loading={busy} disabled={!ready} onClick={() => void save()}>
                            Download CSV
                        </Button>
                        <Button
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => {
                                setOpen(false);
                                setReason('');
                                setError(null);
                            }}
                        >
                            Cancel
                        </Button>
                    </div>
                </div>
            )}
            <p className="admin-meta" role="status">
                {done}
            </p>
        </li>
    );
}
