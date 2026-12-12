import { Button, Ledger } from '../../../components/ui';
import {
    averageOverLoggedDays,
    dayLabel,
    formatValue,
    totalEntries,
    weekDays,
    type EntryLike,
} from './foodMath';

/**
 * A week at a glance (health_nutrition_journal_phase79).
 *
 * Seven rows of figures and the average over the days that had something
 * logged. It is a table, not a chart: the numbers are the point, and a table is
 * readable by a screen reader and prints for a dietitian's appointment.
 */
export function WeekView({
    start,
    days,
    onOpenDay,
}: {
    start: string;
    days: Map<string, EntryLike[]>;
    onOpenDay: (day: string) => void;
}) {
    const rows = weekDays(start).map((day) => {
        const entries = days.get(day) ?? [];
        return { day, entries, ...totalEntries(entries) };
    });
    const average = averageOverLoggedDays(
        rows.map((row) => ({ totals: row.totals, logged: row.entries.length > 0 })),
    );

    return (
        <div className="food-week">
            <Ledger
                stack
                caption="This week, day by day"
                columns={[
                    { key: 'day', label: 'Day' },
                    { key: 'kcal', label: 'Calories', numeric: true },
                    { key: 'protein', label: 'Protein', numeric: true },
                    { key: 'carbs', label: 'Carbs', numeric: true },
                    { key: 'fat', label: 'Fat', numeric: true },
                    { key: 'open', label: 'Open' },
                ]}
            >
                {rows.map((row) => (
                    <tr key={row.day}>
                        <th scope="row">{dayLabel(row.day)}</th>
                        <td className="ledger__num" data-label="Calories">
                            {row.entries.length ? formatValue('kcal', row.totals.kcal) : '—'}
                        </td>
                        <td className="ledger__num" data-label="Protein">
                            {row.entries.length ? formatValue('protein', row.totals.protein) : '—'}
                        </td>
                        <td className="ledger__num" data-label="Carbs">
                            {row.entries.length ? formatValue('carbs', row.totals.carbs) : '—'}
                        </td>
                        <td className="ledger__num" data-label="Fat">
                            {row.entries.length ? formatValue('fat', row.totals.fat) : '—'}
                        </td>
                        <td>
                            <Button variant="ghost" size="sm" onClick={() => onOpenDay(row.day)}>
                                Open <span className="sr-only">{dayLabel(row.day)}</span>
                            </Button>
                        </td>
                    </tr>
                ))}
                <tr className="food-week__average">
                    <th scope="row">Daily average</th>
                    <td className="ledger__num" data-label="Calories">
                        {formatValue('kcal', average.kcal)}
                    </td>
                    <td className="ledger__num" data-label="Protein">
                        {formatValue('protein', average.protein)}
                    </td>
                    <td className="ledger__num" data-label="Carbs">
                        {formatValue('carbs', average.carbs)}
                    </td>
                    <td className="ledger__num" data-label="Fat">
                        {formatValue('fat', average.fat)}
                    </td>
                    <td />
                </tr>
            </Ledger>
            <p className="muted food-totals__note">
                The average is over the days that had something logged, not over all seven. Days with nothing in them are left out
                rather than counted as zero.
            </p>
        </div>
    );
}
