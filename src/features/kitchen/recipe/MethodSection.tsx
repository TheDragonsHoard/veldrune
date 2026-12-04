import { Link } from 'react-router-dom';
import { cn } from '../../../lib/cn';
import type { Recipe } from '../kitchenApi';

/** The numbered steps; the first swapStepCount are the previewed swaps' extra steps. */
export function MethodSection({ steps, swapStepCount }: { steps: string[]; swapStepCount: number }) {
    return (
        <section className="folio__method" aria-label="Method">
            <h3 className="section-title">Method</h3>
            {steps.length === 0 ? (
                <p className="muted">No steps written yet.</p>
            ) : (
                <ol className="list-reset folio__steps">
                    {steps.map((step, index) => (
                        <li key={index} className={cn(index < swapStepCount && 'folio__step--swap')}>
                            <span className="folio__step-number" aria-hidden="true">
                                {index + 1}
                            </span>
                            <p>{step}</p>
                        </li>
                    ))}
                </ol>
            )}
        </section>
    );
}

/** Recipes made from this one with Make a variation or Save as a version. */
export function VariationsSection({ variations, bookLink, names }: { variations: Recipe[]; bookLink: string; names: Map<string, string> }) {
    if (variations.length === 0) return null;
    return (
        <section className="folio__variations" aria-label="Variations">
            <h3 className="section-title">Variations</h3>
            <ul className="list-reset folio__variation-list">
                {variations.map((v) => (
                    <li key={v.id}>
                        <Link to={`${bookLink}/${v.id}`} className="folio__variation">
                            <span className="folio__variation-title">{v.title}</span>
                            <span className="muted">{v.created_by && names.get(v.created_by) ? `by ${names.get(v.created_by)}` : ''}</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
}
