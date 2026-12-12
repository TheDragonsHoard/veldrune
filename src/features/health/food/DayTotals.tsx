import { Ledger } from '../../../components/ui';
import {
    formatValue,
    JOURNAL_NUTRIENTS,
    NUTRIENT_LABELS,
    percentDV,
    totalEntries,
    type EntryLike,
} from './foodMath';

/**
 * Everything logged, added up (health_nutrition_journal_phase79).
 *
 * A real table, because these are figures that line up. A nutrient no food
 * gave a figure for reads as a dash and the note below says the total is a
 * minimum: a journal that quietly counted a missing value as zero would be
 * worse than no journal.
 */
export function DayTotals({ entries, caption }: { entries: EntryLike[]; caption?: string }) {
    const { totals, partial } = totalEntries(entries);

    return (
        <div className="food-totals">
            <Ledger
                stack
                caption={caption ?? 'Everything logged, added up'}
                columns={[
                    { key: 'nutrient', label: 'Nutrient' },
                    { key: 'amount', label: 'Amount', numeric: true },
                    { key: 'dv', label: '% Daily Value', numeric: true },
                ]}
            >
                {JOURNAL_NUTRIENTS.map((nutrient) => {
                    const share = percentDV(nutrient, totals[nutrient]);
                    return (
                        <tr key={nutrient}>
                            <th scope="row">{NUTRIENT_LABELS[nutrient]}</th>
                            <td className="ledger__num" data-label="Amount">
                                {formatValue(nutrient, totals[nutrient])}
                            </td>
                            <td className="ledger__num" data-label="% Daily Value">
                                {share === null ? '—' : `${share}%`}
                            </td>
                        </tr>
                    );
                })}
            </Ledger>
            {partial.length > 0 && (
                <p className="muted food-totals__note">
                    Some foods didn’t say how much {partial.slice(0, 3).map((key) => NUTRIENT_LABELS[key].toLowerCase()).join(', ')}
                    {partial.length > 3 ? ' and more' : ''} they held, so those totals are the least you ate, not the whole of it.
                </p>
            )}
            <p className="muted food-totals__note">
                Daily Values are the FDA’s, for adults and children 4 and over on a 2,000-calorie reference. A label’s figure, not a
                prescription.
            </p>
        </div>
    );
}
