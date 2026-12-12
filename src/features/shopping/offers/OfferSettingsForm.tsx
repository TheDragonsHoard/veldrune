import { useState, type FormEvent } from 'react';
import { Alert, Button, FormField, Select } from '../../../components/ui';
import { getErrorMessage } from '../../../lib/auth';
import { refreshOffers, RETENTION_CHOICES, saveOfferSettings, type OfferSettings } from './offersApi';

const TREND_CHOICES = [30, 60, 90, 180, 365];

/** The Host's choices: the trend window and how long typed deals and flyers are kept. */
export function OfferSettingsForm({
    householdId,
    settings,
    onSaved,
}: {
    householdId: string;
    settings: OfferSettings;
    onSaved: () => void;
}) {
    const [trendDays, setTrendDays] = useState(settings.trend_days);
    const [retention, setRetention] = useState(settings.flyer_retention_days);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function handleSubmit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
            await saveOfferSettings(householdId, { trend_days: trendDays, flyer_retention_days: retention });
            await refreshOffers(householdId);
            onSaved();
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setBusy(false);
        }
    }

    return (
        <details className="offers-settings">
            <summary>Offer settings</summary>
            <form className="stack" onSubmit={handleSubmit}>
                {error && <Alert tone="error">{error}</Alert>}
                <FormField
                    label="Look back for trends"
                    htmlFor="offerTrendDays"
                    hint="How far back Prices that moved and Usually bought about now look."
                >
                    <Select
                        id="offerTrendDays"
                        value={trendDays}
                        onChange={(e) => setTrendDays(Number(e.target.value))}
                    >
                        {TREND_CHOICES.map((d) => (
                            <option key={d} value={d}>
                                {d === 365 ? 'A year' : `${d} days`}
                            </option>
                        ))}
                    </Select>
                </FormField>
                <FormField
                    label="Keep typed deals and flyers"
                    htmlFor="offerRetention"
                    hint="How long after a deal ends it stays. Its price stays in the history either way."
                >
                    <Select
                        id="offerRetention"
                        value={retention}
                        onChange={(e) => setRetention(Number(e.target.value))}
                    >
                        {RETENTION_CHOICES.map((d) => (
                            <option key={d} value={d}>
                                {d === 0 ? 'Remove when they end' : `${d} days after they end`}
                            </option>
                        ))}
                    </Select>
                </FormField>
                <Button type="submit" size="sm" loading={busy}>
                    Save settings
                </Button>
            </form>
        </details>
    );
}
