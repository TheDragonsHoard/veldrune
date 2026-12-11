import { useState } from 'react';
import { Alert, Button } from '../../components/ui';
import { getErrorMessage } from '../../lib/auth';
import { localDay } from '../../lib/dates';
import { fetchAnalystExport } from './adminPricesApi';
import { ANALYST_DOWNLOADS, downloadName, toCsv, type AnalystDownload } from './adminPricesMath';

/**
 * The analyst views as CSV files (analyst_downloads_phase86b, Dec 11, 2026), in
 * place of a database login the owner chose not to give. The rows come from the
 * same views a login would have read, so they carry no household or person,
 * and totals only cover groups of 10 households or more. Each download is
 * written to the audit log before any row leaves the database.
 */
export function AdminDownloads() {
    return (
        <section className="admin-section" aria-labelledby="admin-downloads-title">
            <h2 className="admin-section__title" id="admin-downloads-title">
                Downloads
            </h2>
            <p className="admin-meta">
                The analyst views as CSV files for a spreadsheet. No household or person is in any of them, and each
                download is kept in the audit log.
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
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [done, setDone] = useState('');
    const selectId = `download-${download.dataset}-window`;

    async function save() {
        setBusy(true);
        setError(null);
        setDone('');
        try {
            const { rows, capped } = await fetchAnalystExport(download.dataset, days);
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
            {error && <Alert tone="error">{error}</Alert>}
            <div className="admin-actions">
                <label className="admin-action__field" htmlFor={selectId}>
                    <span className="admin-action__label">How far back</span>
                    <select id={selectId} className="input" value={days} onChange={(e) => setDays(Number(e.target.value))}>
                        {download.choices.map((choice) => (
                            <option key={choice.days} value={choice.days}>
                                {choice.label}
                            </option>
                        ))}
                    </select>
                </label>
                <Button size="sm" variant="secondary" loading={busy} onClick={() => void save()}>
                    Download {download.title.toLowerCase()}
                </Button>
            </div>
            <p className="admin-meta" role="status">
                {done}
            </p>
        </li>
    );
}
