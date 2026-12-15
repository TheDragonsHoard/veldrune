import { useEffect, useState } from 'react';
import { ExternalLinkIcon } from '../../components/icons';
import { Alert, Button, FormField, Input, Select, Spinner } from '../../components/ui';
import { builtInFor, type FoundCondition } from './conditionLookup';
import { useConditionSearch, useHealthTopics } from './conditionLookupApi';
import { CHOOSABLE_TAGS, CONDITION_OPTIONS, tagLabel, type CustomCondition, type Tag } from './rules';

type Severity = CustomCondition['rules'][number]['severity'];
const SEVERITIES: { key: Severity; label: string }[] = [
    { key: 'avoid', label: 'Avoid' },
    { key: 'limit', label: 'Limit' },
    { key: 'watch', label: 'Watch' },
];

const conditionLabel = (key: string) => CONDITION_OPTIONS.find((o) => o.key === key)?.label ?? key;

interface Props {
    personId: string;
    custom: CustomCondition[];
    /** Ticks built-in conditions that a looked-up one falls under. */
    onTick: (keys: string[]) => void;
    onCustom: (next: CustomCondition[]) => void;
}

/**
 * Any health condition, looked up at the National Library of Medicine
 * (conditionLookup.ts). One Veldrune knows ticks its built-in condition;
 * anything else is kept by name, with the foods the person chooses to avoid,
 * limit or watch, and MedlinePlus's plain-language page about it.
 */
export function ConditionSearch({ personId, custom, onTick, onCustom }: Props) {
    const [typed, setTyped] = useState('');
    const [terms, setTerms] = useState('');
    const [notice, setNotice] = useState<string | null>(null);
    const { results, loading, error } = useConditionSearch(terms);
    const inputId = `conditionLookup-${personId}`;

    // Ask after a pause in typing
    useEffect(() => {
        const timer = setTimeout(() => setTerms(typed), 350);
        return () => clearTimeout(timer);
    }, [typed]);

    function choose(found: FoundCondition) {
        const code = found.codes[0] ?? null;
        const keys = builtInFor(code);
        if (keys.length) {
            onTick(keys);
            setNotice(`${found.name} is covered by Veldrune's rules for ${keys.map(conditionLabel).join(' and ')}, now ticked above.`);
        } else if (custom.some((c) => (code && c.code === code) || c.name.toLowerCase() === found.name.toLowerCase())) {
            setNotice(`${found.name} is already listed below.`);
        } else {
            onCustom([...custom, { name: found.name.slice(0, 160), code, rules: [] }]);
            setNotice(`Added ${found.name}. Choose any foods it means avoiding or limiting, below.`);
        }
        setTyped('');
        setTerms('');
    }

    function addAsTyped() {
        const name = typed.trim().slice(0, 160);
        if (!name) return;
        if (!custom.some((c) => c.name.toLowerCase() === name.toLowerCase())) onCustom([...custom, { name, code: null, rules: [] }]);
        setNotice(`Added ${name}. Choose any foods it means avoiding or limiting, below.`);
        setTyped('');
        setTerms('');
    }

    function update(index: number, next: CustomCondition | null) {
        onCustom(next ? custom.map((c, i) => (i === index ? next : c)) : custom.filter((_, i) => i !== index));
    }

    return (
        <section className="condition-lookup" aria-label="Look up another condition">
            <FormField
                label="Don't see it? Look up any condition"
                htmlFor={inputId}
                hint="From the U.S. National Library of Medicine. Only the words you type are sent."
            >
                <Input id={inputId} type="search" autoComplete="off" value={typed} placeholder="Celiac, Crohn's, hemochromatosis..." onChange={(e) => setTyped(e.target.value)} />
            </FormField>
            {loading && <Spinner />}
            {error && <Alert tone="error">{error}</Alert>}
            {terms.trim().length >= 2 && !loading && (
                <ul className="list-reset condition-results" aria-label="Conditions found">
                    {results.map((r) => {
                        const covered = builtInFor(r.codes[0]);
                        return (
                            <li key={`${r.name}-${r.codes[0] ?? ''}`} className="condition-result">
                                <span className="condition-result__text">
                                    <strong>{r.name}</strong>
                                    <span className="muted">
                                        {[r.medicalName, r.codes[0] ? `ICD-10 ${r.codes[0]}` : null, covered.length ? `Veldrune has rules for this` : null]
                                            .filter(Boolean)
                                            .join(' · ')}
                                    </span>
                                </span>
                                <Button size="sm" variant="secondary" onClick={() => choose(r)} aria-label={`Add ${r.name}`}>
                                    Add
                                </Button>
                            </li>
                        );
                    })}
                    <li className="condition-result">
                        <span className="condition-result__text">
                            <strong>{results.length ? 'Not listed?' : 'Nothing found.'}</strong>
                            <span className="muted">Add it in your own words.</span>
                        </span>
                        <Button size="sm" variant="ghost" onClick={addAsTyped}>
                            Add “{typed.trim().slice(0, 40)}”
                        </Button>
                    </li>
                </ul>
            )}
            {notice && (
                <p className="muted condition-lookup__notice" role="status">
                    {notice}
                </p>
            )}

            {custom.length > 0 && (
                <ul className="list-reset custom-conditions" aria-label="Other conditions">
                    {custom.map((c, i) => (
                        <CustomConditionEditor key={`${c.name}-${i}`} condition={c} onChange={(next) => update(i, next)} />
                    ))}
                </ul>
            )}
        </section>
    );
}

function CustomConditionEditor({ condition, onChange }: { condition: CustomCondition; onChange: (next: CustomCondition | null) => void }) {
    const [adding, setAdding] = useState<Tag | ''>('');
    const [severity, setSeverity] = useState<Severity>('avoid');
    const [about, setAbout] = useState(false);
    const used = new Set(condition.rules.map((r) => r.tag));
    const id = `${condition.name}-${condition.code ?? ''}`.replace(/[^a-z0-9]+/gi, '-');

    function add() {
        if (!adding) return;
        onChange({ ...condition, rules: [...condition.rules, { tag: adding, severity }] });
        setAdding('');
    }

    return (
        <li className="custom-condition">
            <div className="custom-condition__head">
                <span>
                    <strong>{condition.name}</strong>
                    {condition.code && <span className="muted"> · ICD-10 {condition.code}</span>}
                </span>
                <Button size="sm" variant="ghost" onClick={() => onChange(null)} aria-label={`Remove ${condition.name}`}>
                    Remove
                </Button>
            </div>

            {condition.rules.length === 0 ? (
                <p className="muted">No foods chosen: it's recorded, but recipes aren't changed for it.</p>
            ) : (
                <ul className="list-reset custom-condition__rules">
                    {condition.rules.map((r) => (
                        <li key={r.tag} className="crop-chip custom-condition__rule">
                            {SEVERITIES.find((s) => s.key === r.severity)?.label} {tagLabel(r.tag)}
                            <button
                                type="button"
                                className="custom-condition__remove"
                                aria-label={`Remove ${tagLabel(r.tag)} from ${condition.name}`}
                                onClick={() => onChange({ ...condition, rules: condition.rules.filter((x) => x.tag !== r.tag) })}
                            >
                                Remove
                            </button>
                        </li>
                    ))}
                </ul>
            )}

            <div className="custom-condition__add">
                <label className="book-filters__select">
                    <span>How</span>
                    <Select className="input--compact" value={severity} onChange={(e) => setSeverity(e.target.value as Severity)} aria-label={`How, for ${condition.name}`}>
                        {SEVERITIES.map((s) => (
                            <option key={s.key} value={s.key}>
                                {s.label}
                            </option>
                        ))}
                    </Select>
                </label>
                <label className="book-filters__select">
                    <span>Food</span>
                    <Select className="input--compact" value={adding} onChange={(e) => setAdding(e.target.value as Tag | '')} aria-label={`Food to flag, for ${condition.name}`}>
                        <option value="">Choose a food…</option>
                        {CHOOSABLE_TAGS.filter((t) => !used.has(t)).map((t) => (
                            <option key={t} value={t}>
                                {tagLabel(t)}
                            </option>
                        ))}
                    </Select>
                </label>
                <Button size="sm" variant="secondary" disabled={!adding} onClick={add}>
                    Add
                </Button>
            </div>

            {condition.code && (
                <details className="custom-condition__about" onToggle={(e) => setAbout((e.target as HTMLDetailsElement).open)}>
                    <summary>About {condition.name}, from MedlinePlus (U.S. National Library of Medicine)</summary>
                    {about && <AboutCondition code={condition.code} id={id} />}
                </details>
            )}
        </li>
    );
}

function AboutCondition({ code, id }: { code: string; id: string }) {
    const { topics, loading, error } = useHealthTopics(code);
    if (loading) return <Spinner />;
    if (error) return <p className="muted">{error}</p>;
    if (!topics.length) return <p className="muted">MedlinePlus has no page for this code.</p>;
    const [topic] = topics;
    return (
        <div className="custom-condition__topic" id={`about-${id}`}>
            <p className="custom-condition__summary">{topic.summary.split('\n').slice(0, 6).join(' ')}</p>
            <p>
                <a className="link" href={topic.url} target="_blank" rel="noreferrer">
                    Read more about {topic.title} on MedlinePlus <ExternalLinkIcon />
                </a>
            </p>
            <p className="muted">General health information, not medical advice. Ask your doctor or dietitian what it means for what you eat.</p>
        </div>
    );
}
