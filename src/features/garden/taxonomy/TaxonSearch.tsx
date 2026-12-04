import { useEffect, useState, type ReactNode } from 'react';
import { Alert, FormField, Input, Spinner } from '../../../components/ui';
import { botanicalName, italicRank, rankLabel, type Taxon } from './plantTaxa';
import { useTaxonSearch } from './plantTaxaApi';

interface Props {
    id: string;
    label: string;
    hint?: string;
    /** What each result offers: a button to pick it, or a link. */
    action: (t: Taxon) => ReactNode;
    initial?: string;
}

/**
 * Search every plant iNaturalist knows, by botanical or common name, down to
 * subspecies, varieties and forms. Results show the rank so "Cattleya
 * dowiana" and "Cattleya dowiana var. aurea" are told apart.
 */
export function TaxonSearch({ id, label, hint, action, initial = '' }: Props) {
    const [text, setText] = useState(initial);
    const [query, setQuery] = useState(initial);
    // Ask after a pause in typing
    useEffect(() => {
        const t = setTimeout(() => setQuery(text), 350);
        return () => clearTimeout(t);
    }, [text]);
    const { results, loading, error } = useTaxonSearch(query);

    return (
        <div className="taxon-search">
            <FormField label={label} htmlFor={id} hint={hint ?? 'A botanical or common name: "Cattleya dowiana", "moth orchid", "Monstera"'}>
                <Input id={id} type="search" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" />
            </FormField>
            {loading && <Spinner />}
            {error && <Alert tone="error">{error}</Alert>}
            {!loading && query.trim().length >= 2 && results.length === 0 && !error && <p className="muted">No plants by that name. Try the genus, or a common name.</p>}
            {results.length > 0 && (
                <ul className="list-reset taxon-results" aria-live="polite">
                    {results.map((t) => (
                        <li key={t.inatId} className="taxon-result">
                            {t.photo ? <img src={t.photo.url} alt="" className="taxon-result__photo" loading="lazy" /> : <span className="taxon-result__photo taxon-result__photo--empty" aria-hidden="true" />}
                            <span className="taxon-result__text">
                                <span className="taxon-result__name">{italicRank(t.rank) ? <i>{botanicalName(t.name, t.rank)}</i> : t.name}</span>
                                <span className="taxon-result__meta">
                                    {rankLabel(t.rank)}
                                    {t.commonName ? ` · ${t.commonName}` : ''}
                                </span>
                            </span>
                            <span className="taxon-result__action">{action(t)}</span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
