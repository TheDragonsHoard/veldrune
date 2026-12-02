import { Link } from 'react-router-dom';
import { Card, Stack } from '../../components/ui';
import { formatCents } from '../shopping/money';
import { monthKeyOf, monthSummary, myBalances } from './budgetMath';
import { useBudgetBalances, useBudgetMonth, useBudgetPeople } from './useBudget';

/** How many balances the tile names before summarizing the rest. */
const TILE_LIMIT = 2;

/**
 * The overview's Budget card: your share this month, what you owe or are owed,
 * and anything past due. Same cached data as the Budget page, and only what the
 * viewer is allowed to see (private households show only their own).
 */
export function BudgetTile({ householdId }: { householdId: string }) {
    const month = useBudgetMonth(householdId, monthKeyOf(new Date()));
    const balances = useBudgetBalances(householdId);
    const people = useBudgetPeople(householdId);

    const loading = month.loading || balances.loading || people.loading;
    const failed = month.error || balances.error;
    const charges = month.data ?? [];
    const summary = monthSummary(charges, people.me);
    const mine = myBalances(balances.data?.owes ?? [], people.me);
    const shown = mine.slice(0, TILE_LIMIT);
    const more = mine.length - shown.length;

    return (
        <Card elevated>
            <Stack gap="sm">
                <p className="eyebrow">Money</p>
                <h3>Budget</h3>

                {failed ? (
                    <p className="muted">The budget couldn't be loaded.</p>
                ) : loading ? (
                    <p className="muted">Loading…</p>
                ) : charges.length === 0 && mine.length === 0 ? (
                    <p className="muted">No bills this month. Bills the Host adds show up here.</p>
                ) : (
                    <>
                        {charges.length > 0 && (
                            <p className="muted">
                                Your share this month {formatCents(summary.myShare)} · you've paid {formatCents(summary.myPaid)}
                            </p>
                        )}
                        {mine.length === 0 ? (
                            <p className="budget-tile__even">You're even with everyone.</p>
                        ) : (
                            <ul className="list-reset budget-tile__owes">
                                {shown.map((b) => (
                                    <li key={`${b.direction}-${b.other}`} className={b.direction === 'owe' ? 'budget-net--down' : 'budget-net--up'}>
                                        {b.direction === 'owe'
                                            ? `You owe ${people.nameOf(b.other)} ${formatCents(b.amount)}`
                                            : `${people.nameOf(b.other)} owes you ${formatCents(b.amount)}`}
                                    </li>
                                ))}
                                {more > 0 && <li className="muted">and {more} more</li>}
                            </ul>
                        )}
                        {summary.overdue > 0 && (
                            <p className="budget-summary__overdue">
                                {summary.overdue} {summary.overdue === 1 ? 'bill is' : 'bills are'} past due.
                            </p>
                        )}
                    </>
                )}

                <Link to={`/h/${householdId}/budget`} className="link">
                    Open budget →
                </Link>
            </Stack>
        </Card>
    );
}
